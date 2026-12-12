import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkNetworkProfile } from './bench/netcheck.js';
import { buildClientConfig, buildServerConfig, type PeerSpec, type TunnelMode } from './core/config.js';
import { generateWireGuardKeyPair } from './core/keys.js';
import { renderQrSvg } from './core/qr.js';
import { loadState, nextPeerAddress, saveState } from './core/store.js';
import {
  isValidEndpointHost,
  isValidPort,
  isValidWireGuardKey,
  validateCidrList,
} from './core/validate.js';
import { probeWireGuardHost } from './core/wgstatus.js';
import { deployUbuntuWireGuardInstance, ensureWireGuardFirewall, getInstance, listRegions } from './vultr/client.js';

const ROOT_DIR = join(fileURLToPath(import.meta.url), '..', '..');
const PUBLIC_DIR = join(ROOT_DIR, 'public');
const PORT = Number(process.env.VELOWIRE_PORT || 3840);

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(body));
}

async function readBody<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 64 * 1024) throw new Error('Payload too large');
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  return (text ? JSON.parse(text) : {}) as T;
}

export function startWebServer(port = PORT): void {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      const path = url.pathname;
      const method = req.method ?? 'GET';

      if (method === 'GET' && path === '/api/state') {
        const state = loadState();
        const peers = state.peers.map(p => ({
          ...p,
          config: buildClientConfig(p, state.server),
          qrSvg: renderQrSvg(buildClientConfig(p, state.server)),
        }));
        sendJson(res, 200, {
          ...state,
          peers,
          vultrEnvConfigured: Boolean(process.env.VULTR_API_KEY),
          serverConfigPreview: buildServerConfig(state.server, '<SERVER_PRIVATE_KEY_ON_HOST>', state.peers),
        });
        return;
      }

      if (method === 'POST' && path === '/api/server/keygen') {
        const state = loadState();
        const keys = generateWireGuardKeyPair();
        state.server.publicKey = keys.publicKey;
        saveState(state);
        sendJson(res, 200, {
          publicKey: keys.publicKey,
          privateKey: keys.privateKey,
          serverConfig: buildServerConfig(state.server, keys.privateKey, state.peers),
        });
        return;
      }

      if (method === 'POST' && path === '/api/server') {
        const body = await readBody<{
          endpointIp?: string;
          listenPort?: number;
          publicKey?: string;
          wanInterface?: string;
        }>(req);
        const state = loadState();
        if (body.endpointIp !== undefined) {
          const ip = body.endpointIp.trim();
          if (!isValidEndpointHost(ip)) {
            sendJson(res, 400, { error: 'Invalid Server IP or hostname' });
            return;
          }
          state.server.endpointIp = ip;
        }
        if (body.listenPort !== undefined) {
          const portNum = Number(body.listenPort);
          if (!isValidPort(portNum)) {
            sendJson(res, 400, { error: 'UDP port must be an integer between 1 and 65535' });
            return;
          }
          state.server.listenPort = portNum;
        }
        if (body.publicKey !== undefined) {
          const pub = body.publicKey.trim();
          if (!isValidWireGuardKey(pub)) {
            sendJson(res, 400, { error: 'Invalid WireGuard public key (expected 44-char Base64 Curve25519 key)' });
            return;
          }
          state.server.publicKey = pub;
        }
        if (body.wanInterface) state.server.wanInterface = body.wanInterface.trim();
        saveState(state);
        sendJson(res, 200, { server: state.server });
        return;
      }

      if (method === 'POST' && path === '/api/peers') {
        const body = await readBody<{
          name?: string;
          tunnelMode?: TunnelMode;
          splitCidrs?: string[];
          dns?: string;
        }>(req);
        const state = loadState();
        let splitCidrs = ['1.1.1.1/32', '8.8.8.8/32'];
        if (Array.isArray(body.splitCidrs)) {
          const checked = validateCidrList(body.splitCidrs);
          if (checked.invalid.length > 0) {
            sendJson(res, 400, { error: `Invalid CIDR(s): ${checked.invalid.join(', ')}` });
            return;
          }
          if (checked.valid.length > 0) splitCidrs = checked.valid;
        }
        const keys = generateWireGuardKeyPair();
        const peer: PeerSpec = {
          id: randomUUID().slice(0, 8),
          name: (body.name ?? `Device ${state.peers.length + 1}`).trim().slice(0, 40),
          address: nextPeerAddress(state.peers),
          publicKey: keys.publicKey,
          privateKey: keys.privateKey,
          tunnelMode: body.tunnelMode === 'split' ? 'split' : 'full',
          splitCidrs,
          dns: (body.dns ?? '1.1.1.1, 9.9.9.9').trim(),
          createdAt: new Date().toISOString(),
        };
        state.peers.push(peer);
        saveState(state);
        const config = buildClientConfig(peer, state.server);
        sendJson(res, 201, { peer: { ...peer, config, qrSvg: renderQrSvg(config) } });
        return;
      }

      if (method === 'POST' && path.startsWith('/api/peers/') && path.endsWith('/rotate')) {
        const id = path.slice('/api/peers/'.length, -'/rotate'.length);
        const state = loadState();
        const peer = state.peers.find(p => p.id === id);
        if (!peer) {
          sendJson(res, 404, { error: 'Peer not found' });
          return;
        }
        const keys = generateWireGuardKeyPair();
        peer.publicKey = keys.publicKey;
        peer.privateKey = keys.privateKey;
        saveState(state);
        const config = buildClientConfig(peer, state.server);
        sendJson(res, 200, { peer: { ...peer, config, qrSvg: renderQrSvg(config) } });
        return;
      }

      if (method === 'PATCH' && path.startsWith('/api/peers/')) {
        const id = path.slice('/api/peers/'.length);
        const body = await readBody<{ tunnelMode?: TunnelMode; splitCidrs?: string[]; name?: string }>(req);
        const state = loadState();
        const peer = state.peers.find(p => p.id === id);
        if (!peer) {
          sendJson(res, 404, { error: 'Peer not found' });
          return;
        }
        if (body.tunnelMode) peer.tunnelMode = body.tunnelMode === 'split' ? 'split' : 'full';
        if (Array.isArray(body.splitCidrs)) {
          const checked = validateCidrList(body.splitCidrs);
          if (checked.invalid.length > 0) {
            sendJson(res, 400, { error: `Invalid CIDR(s): ${checked.invalid.join(', ')}` });
            return;
          }
          peer.splitCidrs = checked.valid;
        }
        if (body.name) peer.name = body.name.trim().slice(0, 40);
        saveState(state);
        const config = buildClientConfig(peer, state.server);
        sendJson(res, 200, { peer: { ...peer, config, qrSvg: renderQrSvg(config) } });
        return;
      }

      if (method === 'DELETE' && path.startsWith('/api/peers/')) {
        const id = path.slice('/api/peers/'.length);
        const state = loadState();
        state.peers = state.peers.filter(p => p.id !== id);
        saveState(state);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (method === 'GET' && path === '/api/netcheck') {
        const tag = url.searchParams.get('tag');
        const result = await checkNetworkProfile();
        const state = loadState();
        if (tag === 'before') state.checks.before = result;
        if (tag === 'after') state.checks.after = result;
        saveState(state);
        sendJson(res, 200, { result, checks: state.checks });
        return;
      }

      if (method === 'DELETE' && path === '/api/netcheck') {
        const state = loadState();
        state.checks = {};
        saveState(state);
        sendJson(res, 200, { ok: true, checks: state.checks });
        return;
      }

      if (method === 'GET' && path === '/api/wg-status') {
        const status = await probeWireGuardHost();
        sendJson(res, 200, status);
        return;
      }

      if (method === 'GET' && path === '/api/vultr/regions') {
        const apiKey = (req.headers['x-vultr-key'] as string) || process.env.VULTR_API_KEY || '';
        if (!apiKey) {
          sendJson(res, 400, { error: 'Set VULTR_API_KEY in .env or X-Vultr-Key header' });
          return;
        }
        const regions = await listRegions(apiKey);
        sendJson(res, 200, { regions });
        return;
      }

      if (method === 'POST' && path === '/api/vultr/deploy') {
        const body = await readBody<{ region?: string; apiKey?: string }>(req);
        const apiKey = body.apiKey?.trim() || process.env.VULTR_API_KEY || '';
        if (!apiKey) {
          sendJson(res, 400, { error: 'VULTR_API_KEY is required to deploy on Vultr' });
          return;
        }
        const region = (body.region || process.env.VELOWIRE_REGION || 'ewr').trim();
        const fwId = await ensureWireGuardFirewall(apiKey, 'velowire-wg-51820', 51820);
        const cloudInit = readFileSync(join(ROOT_DIR, 'scripts', 'cloud-init.yaml'), 'utf8');
        const instance = await deployUbuntuWireGuardInstance({
          apiKey,
          region,
          firewallGroupId: fwId,
          userDataBase64: Buffer.from(cloudInit, 'utf8').toString('base64'),
        });
        const state = loadState();
        state.vultrInstanceId = instance.id;
        state.vultrRegion = instance.region;
        if (instance.main_ip && instance.main_ip !== '0.0.0.0') {
          state.server.endpointIp = instance.main_ip;
        }
        saveState(state);
        sendJson(res, 201, { instance, firewallGroupId: fwId });
        return;
      }

      if (method === 'GET' && path.startsWith('/api/vultr/instance/')) {
        const id = path.slice('/api/vultr/instance/'.length);
        const apiKey = (req.headers['x-vultr-key'] as string) || process.env.VULTR_API_KEY || '';
        if (!apiKey) {
          sendJson(res, 400, { error: 'Missing VULTR_API_KEY' });
          return;
        }
        const instance = await getInstance(apiKey, id);
        if (instance.main_ip && instance.main_ip !== '0.0.0.0') {
          const state = loadState();
          state.server.endpointIp = instance.main_ip;
          saveState(state);
        }
        sendJson(res, 200, { instance });
        return;
      }

      // Static Web Studio files
      const safeRel = normalize(path === '/' ? '/index.html' : path).replace(/^(\.\.[/\\])+/, '');
      const filePath = join(PUBLIC_DIR, safeRel);
      const data = readFileSync(filePath);
      const ext = extname(filePath);
      res.writeHead(200, {
        'Content-Type': MIME[ext] ?? 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Internal error';
      sendJson(res, msg.includes('ENOENT') ? 404 : 500, { error: msg });
    }
  });

  server.listen(port, '127.0.0.1', () => {
    console.log(`VeloWire Studio running at http://127.0.0.1:${port}`);
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  startWebServer();
}
