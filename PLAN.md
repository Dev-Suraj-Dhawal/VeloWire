# VeloWire — Master Architecture & Product Plan

## Vision
Build a lightweight, zero-bloat, global-ready private VPN control plane (**VeloWire**) that lets anyone anywhere in the world spin up their own private WireGuard VPN on Vultr in ~60 seconds with full transparency, zero logs, and low resource usage (`< 25 MB` RAM).

## Tech Stack (Chosen for Longevity, Scalability & Low Resource Usage)
- **Runtime:** Node.js `>= 22` LTS + strict TypeScript (`ES2023`, `NodeNext`)
- **Zero Runtime Dependencies:** Built-in `node:crypto` (X25519), `node:http`, `fetch`, and pure-TS QR encoder (`src/core/qr.ts`)
- **Cloud Provider:** Vultr API v2 (`src/vultr/client.ts`) + Ubuntu 24.04 LTS + `cloud-init` (`scripts/cloud-init.yaml`)
- **UI:** Embedded zero-bundle HTML/CSS/JS Web Studio (`public/`)

## Challenge Checklist (+60 Points + Stretch Goals)
- [x] Deploy Ubuntu 24.04 Cloud Compute instance on Vultr (`src/vultr/client.ts`)
- [x] Install WireGuard + generate Curve25519 key pair (`scripts/setup-server.sh`, `src/core/keys.ts`)
- [x] Enable IP forwarding (`net.ipv4.ip_forward=1`) and `iptables` NAT masquerading (`scripts/setup-server.sh`)
- [x] Open UDP `51820` in Vultr Firewall Group (`ensureWireGuardFirewall`)
- [x] Create client config & scan QR code on phone (`src/core/qr.ts`, `public/app.js`)
- [x] Check public IP & latency before and after connecting (`src/bench/netcheck.ts`)
- [x] Stretch: Multi-peer support (`nextPeerAddress`)
- [x] Stretch: Split tunnelling (`tunnelMode: 'split'`, custom CIDRs)
- [x] Stretch: Latency & region comparator (`before` vs `after`)
- [x] Security: Private keys strictly gitignored and never committed
