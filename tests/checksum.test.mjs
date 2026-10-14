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

test('verifyChecksum validates matching digests case-insensitively', () => {
  const digest = sha256Hex('content');
  assert.equal(verifyChecksum('content', digest), true);
  assert.equal(verifyChecksum('content', digest.toUpperCase()), true);
  assert.equal(verifyChecksum('other', digest), false);
});

test('verifyChecksum rejects invalid algorithm or malformed digest', () => {
  assert.throws(() => verifyChecksum('a', sha256Hex('a'), 'md5'), /Unsupported hash algorithm/);
  assert.throws(() => verifyChecksum('a', 'short'), /64-character hex/);
  assert.throws(() => verifyChecksum('a', 'z'.repeat(64)), /64-character hex/);
});
