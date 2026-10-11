import assert from 'node:assert/strict';
import test from 'node:test';
import { sha256Hex, verifyChecksum } from '../src/checksum.mjs';

test('sha256Hex produces known digest for empty and text inputs', () => {
  assert.equal(sha256Hex(Buffer.alloc(0)), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256Hex(new Uint8Array([97, 98, 99])), sha256Hex('abc'));
});

test('sha256Hex rejects unsupported input types', () => {
  assert.throws(() => sha256Hex(123), TypeError);
  assert.throws(() => sha256Hex(null), TypeError);
});
