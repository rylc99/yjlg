import assert from 'node:assert/strict';
import test from 'node:test';
import { detectBom, detectEncoding, detectLineEndings, inspectBytes, startsWithBytes } from '../src/encoding.mjs';

test('startsWithBytes handles short and matching buffers', () => {
  assert.equal(startsWithBytes(Buffer.from([0xef, 0xbb, 0xbf, 0x61]), [0xef, 0xbb, 0xbf]), true);
  assert.equal(startsWithBytes(Buffer.from([0xef, 0xbb]), [0xef, 0xbb, 0xbf]), false);
});

test('detectBom identifies UTF-8 and UTF-16 BOMs', () => {
  assert.equal(detectBom(Buffer.from([0xef, 0xbb, 0xbf, 0x61])), 'UTF-8 with BOM');
  assert.equal(detectBom(Buffer.from([0xff, 0xfe, 0x61, 0x00])), 'UTF-16LE with BOM');
  assert.equal(detectBom(Buffer.from([0xfe, 0xff, 0x00, 0x61])), 'UTF-16BE with BOM');
  assert.equal(detectBom(Buffer.from('hello')), null);
});
