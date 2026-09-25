import { createHash } from 'node:crypto';

export function sha256Hex(input) {
  if (!Buffer.isBuffer(input) && typeof input !== 'string' && !(input instanceof Uint8Array)) {
    throw new TypeError('sha256Hex expects a Buffer, Uint8Array, or string');
  }
  return createHash('sha256').update(input).digest('hex');
}

