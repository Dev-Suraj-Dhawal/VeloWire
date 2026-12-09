import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { NetworkCheckResult } from '../bench/netcheck.js';
import type { PeerSpec, ServerSpec } from './config.js';
import { generateWireGuardKeyPair } from './keys.js';

export interface VeloWireState {
  server: ServerSpec;
  vultrInstanceId?: string;
  vultrRegion?: string;
  peers: PeerSpec[];
  checks: {
    before?: NetworkCheckResult;
    after?: NetworkCheckResult;
  };
}

const DEFAULT_PATH = join(process.cwd(), 'data', 'velowire.json');

export function loadState(filePath = DEFAULT_PATH): VeloWireState {
  if (existsSync(filePath)) {
    try {
      const raw = JSON.parse(readFileSync(filePath, 'utf8')) as VeloWireState;
      if (raw && raw.server && Array.isArray(raw.peers)) return raw;
    } catch {
      // Fall through to fresh state
    }
  }
  const initialServerKeys = generateWireGuardKeyPair();
  const state: VeloWireState = {
    server: {
      endpointIp: 'YOUR_VULTR_IP',
      listenPort: Number(process.env.VELOWIRE_WG_PORT || 51820),
      vpnCidr: '10.66.66.1/24',
      publicKey: initialServerKeys.publicKey,
      wanInterface: 'enp1s0',
    },
    peers: [],
    checks: {},
  };
  saveState(state, filePath);
  return state;
}

export function saveState(state: VeloWireState, filePath = DEFAULT_PATH): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(state, null, 2), { mode: 0o600 });
}

export function nextPeerAddress(peers: PeerSpec[]): string {
  const used = new Set(
    peers.map(p => Number(p.address.split('/')[0].split('.')[3])).filter(n => Number.isFinite(n)),
  );
  for (let host = 2; host <= 254; host++) {
    if (!used.has(host)) return `10.66.66.${host}/32`;
  }
  throw new Error('VPN subnet 10.66.66.0/24 is full');
}
