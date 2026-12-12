import assert from 'node:assert/strict';
import test from 'node:test';
import { buildClientConfig, buildServerConfig, type PeerSpec, type ServerSpec } from '../core/config.js';
import { generateWireGuardKeyPair } from '../core/keys.js';
import { renderQrSvg } from '../core/qr.js';
import { nextPeerAddress } from '../core/store.js';
import {
  isValidCidr,
  isValidEndpointHost,
  isValidPort,
  isValidWireGuardKey,
  validateCidrList,
} from '../core/validate.js';
import { parseWgDump } from '../core/wgstatus.js';

const SAMPLE_SERVER: ServerSpec = {
  endpointIp: '203.0.113.42',
  listenPort: 51820,
  vpnCidr: '10.66.66.1/24',
  publicKey: generateWireGuardKeyPair().publicKey,
  wanInterface: 'enp1s0',
};

test('generateWireGuardKeyPair produces valid 32-byte Base64 Curve25519 keys', () => {
  const kp1 = generateWireGuardKeyPair();
  const kp2 = generateWireGuardKeyPair();
  assert.equal(isValidWireGuardKey(kp1.publicKey), true);
  assert.equal(isValidWireGuardKey(kp1.privateKey), true);
  assert.notEqual(kp1.publicKey, kp2.publicKey);
  assert.notEqual(kp1.privateKey, kp2.privateKey);
});

test('buildClientConfig handles full tunnel and split tunnel modes', () => {
  const kp = generateWireGuardKeyPair();
  const fullPeer: PeerSpec = {
    id: 'p1',
    name: 'Phone',
    address: '10.66.66.2/32',
    publicKey: kp.publicKey,
    privateKey: kp.privateKey,
    tunnelMode: 'full',
    splitCidrs: ['1.1.1.1/32'],
    dns: '1.1.1.1, 9.9.9.9',
    createdAt: new Date().toISOString(),
  };

  const fullConf = buildClientConfig(fullPeer, SAMPLE_SERVER);
  assert.match(fullConf, /AllowedIPs = 0\.0\.0\.0\/0, ::\/0/);
  assert.match(fullConf, /Endpoint = 203\.0\.113\.42:51820/);

  const splitConf = buildClientConfig({ ...fullPeer, tunnelMode: 'split', splitCidrs: ['1.1.1.1/32', '8.8.8.8/32'] }, SAMPLE_SERVER);
  assert.match(splitConf, /AllowedIPs = 1\.1\.1\.1\/32, 8\.8\.8\.8\/32/);
});

test('buildServerConfig includes NAT rules and all peers', () => {
  const srvKeys = generateWireGuardKeyPair();
  const peerKeys = generateWireGuardKeyPair();
  const conf = buildServerConfig(SAMPLE_SERVER, srvKeys.privateKey, [
    {
      id: 'p1',
      name: 'Laptop',
      address: '10.66.66.2/32',
      publicKey: peerKeys.publicKey,
      tunnelMode: 'full',
      splitCidrs: [],
      dns: '1.1.1.1',
      createdAt: new Date().toISOString(),
    },
  ]);

  assert.match(conf, /ListenPort = 51820/);
  assert.match(conf, /MASQUERADE/);
  assert.match(conf, /# Laptop/);
  assert.match(conf, new RegExp(peerKeys.publicKey.replace(/[+/=]/g, '\\$&')));
});

test('renderQrSvg returns valid SVG markup', () => {
  const svg = renderQrSvg('https://github.com/Dev-Suraj-Dhawal/VeloWire');
  assert.match(svg, /^<svg /);
  assert.match(svg, /<\/svg>$/);
  assert.match(svg, /<rect /);
});

test('nextPeerAddress assigns sequential /32 hosts', () => {
  assert.equal(nextPeerAddress([]), '10.66.66.2/32');
  assert.equal(
    nextPeerAddress([
      {
        id: '1',
        name: 'A',
        address: '10.66.66.2/32',
        publicKey: 'x',
        tunnelMode: 'full',
        splitCidrs: [],
        dns: '1.1.1.1',
        createdAt: '',
      },
    ]),
    '10.66.66.3/32',
  );
});

test('validators reject malformed keys, ports, hosts, and CIDRs', () => {
  assert.equal(isValidWireGuardKey('not-a-key'), false);
  assert.equal(isValidPort(51820), true);
  assert.equal(isValidPort(0), false);
  assert.equal(isValidPort(70000), false);
  assert.equal(isValidEndpointHost('203.0.113.10'), true);
  assert.equal(isValidEndpointHost('vpn.example.com'), true);
  assert.equal(isValidEndpointHost('bad host!'), false);
  assert.equal(isValidCidr('1.1.1.1/32'), true);
  assert.equal(isValidCidr('999.0.0.1/32'), false);
  assert.deepEqual(validateCidrList(['1.1.1.1/32', 'bad-cidr']), {
    valid: ['1.1.1.1/32'],
    invalid: ['bad-cidr'],
  });
});

test('parseWgDump parses peer telemetry from wg show all dump output', () => {
  const sample = [
    'wg0\tprivkey\tpubkey\t51820\toff',
    'wg0\tpeerPubA\t(none)\t203.0.113.5:51234\t10.66.66.2/32\t1700000100\t1024\t2048\t25',
  ].join('\n');
  const peers = parseWgDump(sample);
  assert.equal(peers.length, 1);
  assert.equal(peers[0]?.iface, 'wg0');
  assert.equal(peers[0]?.publicKey, 'peerPubA');
  assert.equal(peers[0]?.rxBytes, 1024);
  assert.equal(peers[0]?.txBytes, 2048);
});
