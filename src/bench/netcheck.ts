export interface NetworkCheckResult {
  ip: string;
  city: string;
  region: string;
  country: string;
  isp: string;
  latencyMs: number;
  checkedAt: string;
}

async function timedJson<T>(url: string, timeoutMs = 6000): Promise<{ data: T; latencyMs: number }> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const t0 = performance.now();
  try {
    const res = await fetch(url, { signal: ac.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as T;
    return { data, latencyMs: Math.round(performance.now() - t0) };
  } finally {
    clearTimeout(timer);
  }
}

/** Measure current public IP, geo region, and round-trip latency (before/after VPN). */
export async function checkNetworkProfile(): Promise<NetworkCheckResult> {
  try {
    const { data, latencyMs } = await timedJson<{
      ip: string;
      city?: string;
      region?: string;
      country?: string;
      connection?: { isp?: string };
    }>('https://ipwho.is/');

    if (!data.ip) throw new Error('Missing IP');
    return {
      ip: data.ip,
      city: data.city ?? 'Unknown',
      region: data.region ?? 'Unknown',
      country: data.country ?? 'Unknown',
      isp: data.connection?.isp ?? 'Unknown',
      latencyMs,
      checkedAt: new Date().toISOString(),
    };
  } catch {
    const { data, latencyMs } = await timedJson<{ ip: string }>('https://api.ipify.org?format=json');
    return {
      ip: data.ip,
      city: 'Unknown',
      region: 'Unknown',
      country: 'Unknown',
      isp: 'Unknown',
      latencyMs,
      checkedAt: new Date().toISOString(),
    };
  }
}
