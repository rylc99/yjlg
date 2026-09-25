import { createHash } from 'node:crypto';

export function sha256Hex(input) {
  if (!Buffer.isBuffer(input) && typeof input !== 'string' && !(input instanceof Uint8Array)) {
    throw new TypeError('sha256Hex expects a Buffer, Uint8Array, or string');
  }
  return createHash('sha256').update(input).digest('hex');
}

export function verifyChecksum(input, expected, algorithm = 'sha256') {
  if (algorithm !== 'sha256') {
    throw new Error(`Unsupported hash algorithm: ${algorithm}`);
  }
  if (typeof expected !== 'string' || !/^[a-f0-9]{64}$/i.test(expected)) {
    throw new Error('Expected checksum must be a 64-character hex SHA-256 digest');
  }
  return sha256Hex(input).toLowerCase() === expected.toLowerCase();
}
