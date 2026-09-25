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

