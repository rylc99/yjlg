import { TextDecoder } from 'node:util';

const BOMS = [
  { label: 'UTF-8 with BOM', encoding: 'utf-8', bytes: [0xef, 0xbb, 0xbf] },
  { label: 'UTF-16LE with BOM', encoding: 'utf-16le', bytes: [0xff, 0xfe] },
  { label: 'UTF-16BE with BOM', encoding: 'utf-16be', bytes: [0xfe, 0xff] },
];

export function startsWithBytes(buffer, bytes) {
  if (buffer.length < bytes.length) return false;
  for (let i = 0; i < bytes.length; i += 1) {
    if (buffer[i] !== bytes[i]) return false;
  }
  return true;
}

export function detectBom(buffer) {
  const match = BOMS.find((bom) => startsWithBytes(buffer, bom.bytes));
  return match ? match.label : null;
}

export function detectLineEndings(buffer) {
  if (!Buffer.isBuffer(buffer)) {
    throw new TypeError('detectLineEndings expects a Buffer');
  }
  let crlf = 0;
  let loneLf = 0;
  let loneCr = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    const byte = buffer[i];
    if (byte === 0x0d) {
      if (buffer[i + 1] === 0x0a) {
        crlf += 1;
        i += 1;
      } else {
        loneCr += 1;
      }
    } else if (byte === 0x0a) {
      loneLf += 1;
    }
  }
  const kinds = [crlf > 0, loneLf > 0, loneCr > 0].filter(Boolean).length;
  if (kinds === 0) return 'NONE';
  if (kinds > 1) return 'MIXED (CRLF/LF/CR)';
  if (crlf > 0) return 'CRLF';
  return loneLf > 0 ? 'LF' : 'CR';
}

/**
 * Detects a text encoding without mutating the original bytes.
 * BOM takes priority; otherwise strict decoders are tried in order.
 */
export function detectEncoding(buffer, candidates = ['utf-8', 'gb18030', 'utf-16le', 'utf-16be']) {
  if (!Buffer.isBuffer(buffer)) {
    throw new TypeError('detectEncoding expects a Buffer');
  }
  const bom = BOMS.find((entry) => startsWithBytes(buffer, entry.bytes));
  if (bom) return bom.label;

  for (const encoding of candidates) {
    try {
      new TextDecoder(encoding, { fatal: true }).decode(buffer);
      return encoding.toUpperCase();
    } catch {
      // Try the next candidate.
    }
  }
  return 'UNKNOWN';
}

export function inspectBytes(buffer, candidates) {
  return {
    encoding: detectEncoding(buffer, candidates),
    bom: detectBom(buffer),
    lineEndings: detectLineEndings(buffer),
    byteSize: buffer.length,
  };
}
