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

test('detectEncoding prioritizes BOM over content guesses', () => {
  assert.equal(detectEncoding(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('你好')])), 'UTF-8 with BOM');
  assert.equal(detectEncoding(Buffer.from('你好世界', 'utf8')), 'UTF-8');
  assert.equal(detectEncoding(Buffer.from('D6D0CEC4C4DABDBD', 'hex'), ['utf-8', 'gb18030']), 'GB18030');
  assert.equal(detectEncoding(Buffer.from([0xff, 0xfe])), 'UTF-16LE with BOM');
});
