const IPV4_RE = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const HOSTNAME_RE = /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
const WG_KEY_RE = /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/;

export function isValidWireGuardKey(key: string): boolean {
  const trimmed = key.trim();
  if (!WG_KEY_RE.test(trimmed)) return false;
  return Buffer.from(trimmed, 'base64').length === 32;
}

export function isValidPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

export function isValidEndpointHost(host: string): boolean {
  const trimmed = host.trim();
  if (!trimmed || trimmed.length > 253) return false;
  if (trimmed === 'YOUR_VULTR_IP') return true;
  if (IPV4_RE.test(trimmed)) return true;
  if (trimmed.includes(':') && /^[0-9a-fA-F:]+$/.test(trimmed)) return true;
  return HOSTNAME_RE.test(trimmed);
}

export function isValidCidr(cidr: string): boolean {
  const trimmed = cidr.trim();
  const slash = trimmed.indexOf('/');
  if (slash <= 0) return false;
  const ip = trimmed.slice(0, slash);
  const prefixStr = trimmed.slice(slash + 1);
  if (!/^\d+$/.test(prefixStr)) return false;
  const prefix = Number(prefixStr);

  if (IPV4_RE.test(ip)) return prefix >= 0 && prefix <= 32;
  if (ip.includes(':') && /^[0-9a-fA-F:]+$/.test(ip)) return prefix >= 0 && prefix <= 128;
  return false;
}

export function validateCidrList(raw: string[]): { valid: string[]; invalid: string[] } {
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const item of raw) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (isValidCidr(trimmed)) valid.push(trimmed);
    else invalid.push(trimmed);
  }
  return { valid, invalid };
}
