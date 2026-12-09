# VeloWire — Private WireGuard VPN & Vultr Provisioner

Zero-bloat, self-hosted **WireGuard VPN Control Plane** and **Vultr Cloud Provisioner** built with **Node.js 22+ & strict TypeScript** with **zero runtime npm dependencies** (`< 25 MB` RAM).

## Why VeloWire?
- **No subscriptions, no third-party VPN, no logs.** Traffic leaves directly from your own Ubuntu 24.04 Vultr instance.
- **Zero-Dependency Native Core:** Uses Node.js 22 built-in `crypto` (X25519 Curve25519 keygen), native `fetch` (Vultr API v2), native `node:http`, and a pure-TypeScript ISO 18004 QR code encoder.
- **One-Click Vultr Provisioning:** Automatically creates a Vultr Firewall Group opening **UDP `51820`** (+ TCP `22`), deploys **Ubuntu 24.04 LTS**, and injects `cloud-init` to install WireGuard, enable IPv4/IPv6 forwarding, and configure NAT masquerading.
- **Multi-Peer & Split Tunnelling:** Add phones, laptops, or tablets (`10.66.66.2/32`, `.3/32`, …), switch between **Full Tunnel** (`0.0.0.0/0, ::/0`) and **Split Tunnel** (custom CIDRs), and scan instant QR codes.
- **Before / After IP & Latency Comparator:** Measure public IP, geo region, ISP, and round-trip latency before and after connecting.

## Quick Start

```bash
npm install
npm run build
npm start
# Open http://127.0.0.1:3840
```

### CLI Commands

```bash
# Start Web Studio
node dist/cli.js serve

# Deploy Ubuntu 24.04 + UDP 51820 Firewall on Vultr
VULTR_API_KEY=your_token node dist/cli.js deploy --region ewr

# Add a peer (Full Tunnel or Split Tunnel) and print terminal QR
node dist/cli.js peer add iPhone
node dist/cli.js peer add Laptop --split 1.1.1.1/32,8.8.8.8/32

# Compare Public IP & Latency before and after connecting
node dist/cli.js check before
node dist/cli.js check after
```

### Manual Ubuntu 24.04 Bootstrap
Run `scripts/setup-server.sh` directly on any fresh Ubuntu 24.04 instance:

```bash
curl -fsSL https://raw.githubusercontent.com/Dev-Suraj-Dhawal/VeloWire/main/scripts/setup-server.sh | sudo bash
```

## Security
- `.gitignore` excludes `*.key`, `*.pub`, `*.conf`, `.env`, `data/`, `keys/`, and `secrets/`.
- Private keys are generated locally/on-server and **never committed to Git**.
