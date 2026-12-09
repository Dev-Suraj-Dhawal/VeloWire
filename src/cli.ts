#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkNetworkProfile } from './bench/netcheck.js';
import { buildClientConfig, type PeerSpec } from './core/config.js';
import { generateWireGuardKeyPair } from './core/keys.js';
import { renderQrTerminal } from './core/qr.js';
import { loadState, nextPeerAddress, saveState } from './core/store.js';
import { startWebServer } from './server.js';
import { deployUbuntuWireGuardInstance, ensureWireGuardFirewall } from './vultr/client.js';

const ROOT_DIR = join(fileURLToPath(import.meta.url), '..', '..');
const [, , cmd = 'serve', ...args] = process.argv;

async function main() {
  if (cmd === 'serve') {
    startWebServer();
    return;
  }

  if (cmd === 'check') {
    const tag = args[0] === 'before' || args[0] === 'after' ? args[0] : undefined;
    const res = await checkNetworkProfile();
    const state = loadState();
    if (tag) {
      state.checks[tag] = res;
      saveState(state);
    }
    console.log(`IP: ${res.ip} | Location: ${res.city}, ${res.country} | ISP: ${res.isp} | Latency: ${res.latencyMs}ms`);
    return;
  }

  if (cmd === 'peer' && args[0] === 'add') {
    const name = args[1] || 'Phone';
    const splitIdx = args.indexOf('--split');
    const splitCidrs = splitIdx >= 0 && args[splitIdx + 1] ? args[splitIdx + 1].split(',').map(s => s.trim()) : [];
    const state = loadState();
    const keys = generateWireGuardKeyPair();
    const peer: PeerSpec = {
      id: randomUUID().slice(0, 8),
      name,
      address: nextPeerAddress(state.peers),
      publicKey: keys.publicKey,
      privateKey: keys.privateKey,
      tunnelMode: splitCidrs.length > 0 ? 'split' : 'full',
      splitCidrs,
      dns: '1.1.1.1, 9.9.9.9',
      createdAt: new Date().toISOString(),
    };
    state.peers.push(peer);
    saveState(state);
    const conf = buildClientConfig(peer, state.server);
    console.log(`\nCreated peer "${peer.name}" (${peer.address}) [${peer.tunnelMode.toUpperCase()}]:\n`);
    console.log(conf);
    console.log('Scan QR in WireGuard mobile app:');
    console.log(renderQrTerminal(conf));
    return;
  }

  if (cmd === 'deploy') {
    const apiKey = process.env.VULTR_API_KEY;
    if (!apiKey) {
      console.error('Error: Set VULTR_API_KEY in your environment first.');
      process.exit(1);
    }
    const regionIdx = args.indexOf('--region');
    const region = regionIdx >= 0 && args[regionIdx + 1] ? args[regionIdx + 1] : 'ewr';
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
    saveState(state);
    console.log(`Deployed Vultr Ubuntu 24.04 instance ${instance.id} in ${instance.region} (Firewall: ${fwId})`);
    return;
  }

  console.log('Usage: velowire <serve | check [before|after] | peer add <name> [--split cidr1,cidr2] | deploy --region ewr>');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
