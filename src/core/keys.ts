import { generateKeyPairSync } from 'node:crypto';

export interface WireGuardKeyPair {
  privateKey: string;
  publicKey: string;
}

/**
 * Generate a Curve25519 (X25519) WireGuard key pair using Node.js native crypto.
 * Private keys are 32 raw bytes encoded as 44-char base64, identical to `wg genkey`.
 */
export function generateWireGuardKeyPair(): WireGuardKeyPair {
  const { publicKey, privateKey } = generateKeyPairSync('x25519');

  // PKCS8 DER for X25519 ends with the 32-byte raw private key
  const privDer = privateKey.export({ format: 'der', type: 'pkcs8' });
  const rawPriv = privDer.subarray(privDer.length - 32);

  // SPKI DER for X25519 ends with the 32-byte raw public key
  const pubDer = publicKey.export({ format: 'der', type: 'spki' });
  const rawPub = pubDer.subarray(pubDer.length - 32);

  return {
    privateKey: rawPriv.toString('base64'),
    publicKey: rawPub.toString('base64'),
  };
}
