import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface WgPeerTelemetry {
  iface: string;
  publicKey: string;
  endpoint: string;
  allowedIps: string;
  latestHandshakeEpoch: number;
  rxBytes: number;
  txBytes: number;
}

/** Parse tab-separated output from `wg show all dump`. */
export function parseWgDump(raw: string): WgPeerTelemetry[] {
  const peers: WgPeerTelemetry[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cols = line.split('\t');
    // Interface lines have 5 columns; peer lines have 9 columns.
    if (cols.length < 9) continue;
    peers.push({
      iface: cols[0],
      publicKey: cols[1],
      endpoint: cols[3],
      allowedIps: cols[4],
      latestHandshakeEpoch: Number(cols[5]) || 0,
      rxBytes: Number(cols[6]) || 0,
      txBytes: Number(cols[7]) || 0,
    });
  }
  return peers;
}

/** Safely probe local WireGuard CLI if installed on the host. */
export async function probeWireGuardHost(): Promise<{ installed: boolean; peers: WgPeerTelemetry[] }> {
  try {
    const { stdout } = await execFileAsync('wg', ['show', 'all', 'dump'], { timeout: 2500 });
    return { installed: true, peers: parseWgDump(stdout) };
  } catch {
    return { installed: false, peers: [] };
  }
}
