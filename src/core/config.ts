export type TunnelMode = 'full' | 'split';

export interface PeerSpec {
  id: string;
  name: string;
  address: string; // e.g. "10.66.66.2/32"
  publicKey: string;
  privateKey?: string; // Stored only locally on creator device; never committed
  tunnelMode: TunnelMode;
  splitCidrs: string[]; // Used when tunnelMode === 'split'
  dns: string;
  createdAt: string;
}

export interface ServerSpec {
  endpointIp: string;
  listenPort: number;
  vpnCidr: string; // e.g. "10.66.66.1/24"
  publicKey: string;
  wanInterface: string;
}

/** Build the server's /etc/wireguard/wg0.conf (privateKey injected on server only). */
export function buildServerConfig(
  server: ServerSpec,
  serverPrivateKey: string,
  peers: PeerSpec[],
): string {
  const lines: string[] = [
    '[Interface]',
    `Address = ${server.vpnCidr}`,
    `ListenPort = ${server.listenPort}`,
    `PrivateKey = ${serverPrivateKey}`,
    `PostUp = iptables -A FORWARD -i %i -j ACCEPT; iptables -t nat -A POSTROUTING -o ${server.wanInterface} -j MASQUERADE`,
    `PostDown = iptables -D FORWARD -i %i -j ACCEPT; iptables -t nat -D POSTROUTING -o ${server.wanInterface} -j MASQUERADE`,
    '',
  ];

  for (const peer of peers) {
    lines.push(
      `# ${peer.name}`,
      '[Peer]',
      `PublicKey = ${peer.publicKey}`,
      `AllowedIPs = ${peer.address}`,
      '',
    );
  }

  return lines.join('\n');
}

/** Build a client WireGuard .conf for phone/laptop (Full Tunnel or Split Tunnel). */
export function buildClientConfig(peer: PeerSpec, server: ServerSpec): string {
  const allowedIps =
    peer.tunnelMode === 'split' && peer.splitCidrs.length > 0
      ? peer.splitCidrs.join(', ')
      : '0.0.0.0/0, ::/0';

  const lines: string[] = [
    '[Interface]',
    `PrivateKey = ${peer.privateKey ?? '<INSERT_CLIENT_PRIVATE_KEY>'}`,
    `Address = ${peer.address}`,
    `DNS = ${peer.dns || '1.1.1.1, 9.9.9.9'}`,
    '',
    '[Peer]',
    `PublicKey = ${server.publicKey}`,
    `Endpoint = ${server.endpointIp}:${server.listenPort}`,
    `AllowedIPs = ${allowedIps}`,
    'PersistentKeepalive = 25',
    '',
  ];

  return lines.join('\n');
}
