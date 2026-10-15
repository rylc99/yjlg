import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertSafeRelativePath, projectRelative, rootLevelMarkdownFiles, toPosix } from '../src/paths.mjs';

test('toPosix normalizes Windows separators', () => {
  assert.equal(toPosix('content\\articles\\a.md'), 'content/articles/a.md');
});

test('assertSafeRelativePath accepts nested safe paths', () => {
  const resolved = assertSafeRelativePath('content/articles/a.md', '/tmp/project');
  assert.equal(resolved, path.resolve('/tmp/project', 'content/articles/a.md'));
});

test('assertSafeRelativePath blocks traversal, absolute paths and empty values', () => {
  const root = '/tmp/project';
  for (const bad of ['../outside.md', 'content/../outside.md', '/etc/passwd', 'C:/Windows/a.md', '', '.', 'a//b', null]) {
    assert.throws(() => assertSafeRelativePath(bad, root), `should reject: ${bad}`);
  }
});
