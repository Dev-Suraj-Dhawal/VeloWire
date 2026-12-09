#!/usr/bin/env bash
# VeloWire — Ubuntu 24.04 WireGuard Server Bootstrap
# Installs WireGuard, generates server keys (kept strictly local), enables IP forwarding + NAT,
# and creates an initial client config + QR code.

set -euo pipefail

WG_DIR="/etc/wireguard"
WG_IF="wg0"
WG_PORT="${WG_PORT:-51820}"
VPN_NET="10.66.66"
WAN_IF="$(ip -4 route show default | awk '{print $5; exit}')"

if [ -z "${WAN_IF}" ]; then
  echo "Error: Could not detect default WAN interface." >&2
  exit 1
fi

echo "[1/5] Installing WireGuard and qrencode..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq wireguard qrencode ufw

echo "[2/5] Generating server key pair (private key stays on server only)..."
mkdir -p "${WG_DIR}"
chmod 700 "${WG_DIR}"
cd "${WG_DIR}"

if [ ! -f server.key ]; then
  umask 077
  wg genkey | tee server.key | wg pubkey > server.pub
fi
SERVER_PRIV="$(cat server.key)"
SERVER_PUB="$(cat server.pub)"

echo "[3/5] Enabling IPv4 & IPv6 forwarding..."
cat >/etc/sysctl.d/99-velowire.conf <<EOF
net.ipv4.ip_forward = 1
net.ipv6.conf.all.forwarding = 1
EOF
sysctl -p /etc/sysctl.d/99-velowire.conf >/dev/null

echo "[4/5] Writing ${WG_DIR}/${WG_IF}.conf with NAT masquerade on ${WAN_IF}..."
if [ ! -f client1.key ]; then
  umask 077
  wg genkey | tee client1.key | wg pubkey > client1.pub
fi
CLIENT1_PRIV="$(cat client1.key)"
CLIENT1_PUB="$(cat client1.pub)"

cat >"${WG_DIR}/${WG_IF}.conf" <<EOF
[Interface]
Address = ${VPN_NET}.1/24
ListenPort = ${WG_PORT}
PrivateKey = ${SERVER_PRIV}
PostUp = iptables -A FORWARD -i %i -j ACCEPT; iptables -t nat -A POSTROUTING -o ${WAN_IF} -j MASQUERADE
PostDown = iptables -D FORWARD -i %i -j ACCEPT; iptables -t nat -D POSTROUTING -o ${WAN_IF} -j MASQUERADE

# Peer 1 (Phone)
[Peer]
PublicKey = ${CLIENT1_PUB}
AllowedIPs = ${VPN_NET}.2/32
EOF
chmod 600 "${WG_DIR}/${WG_IF}.conf"

echo "[5/5] Opening UDP ${WG_PORT} in UFW and starting WireGuard..."
ufw allow "${WG_PORT}/udp" >/dev/null 2>&1 || true
ufw allow 22/tcp >/dev/null 2>&1 || true
systemctl enable --now "wg-quick@${WG_IF}"

PUBLIC_IP="$(curl -fsS https://api.ipify.org || hostname -I | awk '{print $1}')"
cat >"${WG_DIR}/client1.conf" <<EOF
[Interface]
PrivateKey = ${CLIENT1_PRIV}
Address = ${VPN_NET}.2/32
DNS = 1.1.1.1, 9.9.9.9

[Peer]
PublicKey = ${SERVER_PUB}
Endpoint = ${PUBLIC_IP}:${WG_PORT}
AllowedIPs = 0.0.0.0/0, ::/0
PersistentKeepalive = 25
EOF
chmod 600 "${WG_DIR}/client1.conf"

echo ""
echo "=================================================="
echo " VeloWire WireGuard Server Ready!"
echo " Public IP  : ${PUBLIC_IP}"
echo " Server Pub : ${SERVER_PUB}"
echo " Listen UDP : ${WG_PORT}"
echo "=================================================="
echo "Scan this QR code in the WireGuard mobile app:"
qrencode -t ansiutf8 < "${WG_DIR}/client1.conf"
