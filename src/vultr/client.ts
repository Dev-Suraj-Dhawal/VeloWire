const VULTR_API = 'https://api.vultr.com/v2';
const UBUNTU_24_04_OS_ID = 2284; // Ubuntu 24.04 LTS x64 on Vultr

export interface VultrRegion {
  id: string;
  city: string;
  country: string;
  continent: string;
}

export interface VultrInstance {
  id: string;
  label: string;
  region: string;
  main_ip: string;
  status: string;
  power_status: string;
  firewall_group_id: string;
}

async function vultrFetch<T>(apiKey: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${VULTR_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Vultr API ${res.status}: ${body || res.statusText}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export async function listRegions(apiKey: string): Promise<VultrRegion[]> {
  const data = await vultrFetch<{ regions: VultrRegion[] }>(apiKey, '/regions');
  return data.regions;
}

/** Create or reuse a Vultr Firewall Group with UDP 51820 (WireGuard) + TCP 22 (SSH) allowed. */
export async function ensureWireGuardFirewall(
  apiKey: string,
  description = 'velowire-wg-51820',
  wgPort = 51820,
): Promise<string> {
  const existing = await vultrFetch<{ firewall_groups: Array<{ id: string; description: string }> }>(
    apiKey,
    '/firewalls',
  );
  const found = existing.firewall_groups.find(g => g.description === description);
  if (found) return found.id;

  const created = await vultrFetch<{ firewall_group: { id: string } }>(apiKey, '/firewalls', {
    method: 'POST',
    body: JSON.stringify({ description }),
  });
  const groupId = created.firewall_group.id;

  // Open UDP 51820 for WireGuard
  await vultrFetch(apiKey, `/firewalls/${groupId}/rules`, {
    method: 'POST',
    body: JSON.stringify({
      ip_type: 'v4',
      protocol: 'udp',
      subnet: '0.0.0.0',
      subnet_size: 0,
      port: String(wgPort),
      notes: 'WireGuard VPN tunnel',
    }),
  });

  // Open TCP 22 for SSH administration
  await vultrFetch(apiKey, `/firewalls/${groupId}/rules`, {
    method: 'POST',
    body: JSON.stringify({
      ip_type: 'v4',
      protocol: 'tcp',
      subnet: '0.0.0.0',
      subnet_size: 0,
      port: '22',
      notes: 'SSH management',
    }),
  });

  return groupId;
}

export async function deployUbuntuWireGuardInstance(params: {
  apiKey: string;
  region: string;
  label?: string;
  plan?: string;
  firewallGroupId: string;
  userDataBase64: string;
}): Promise<VultrInstance> {
  const data = await vultrFetch<{ instance: VultrInstance }>(params.apiKey, '/instances', {
    method: 'POST',
    body: JSON.stringify({
      region: params.region,
      plan: params.plan ?? 'vc2-1c-1gb',
      os_id: UBUNTU_24_04_OS_ID,
      label: params.label ?? `velowire-${params.region}`,
      hostname: `velowire-${params.region}`,
      firewall_group_id: params.firewallGroupId,
      user_data: params.userDataBase64,
      enable_ipv6: true,
    }),
  });
  return data.instance;
}

export async function getInstance(apiKey: string, instanceId: string): Promise<VultrInstance> {
  const data = await vultrFetch<{ instance: VultrInstance }>(apiKey, `/instances/${instanceId}`);
  return data.instance;
}
