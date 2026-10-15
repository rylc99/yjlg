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

test('projectRelative returns POSIX relative path and rejects escapes', () => {
  assert.equal(projectRelative('/tmp/p', '/tmp/p/content/a.md'), 'content/a.md');
  assert.throws(() => projectRelative('/tmp/p', '/tmp/other/a.md'), /outside project root/);
});

test('rootLevelMarkdownFiles lists only .md files in root sorted by name', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yjlg-paths-'));
  try {
    fs.writeFileSync(path.join(dir, 'b.md'), 'b');
    fs.writeFileSync(path.join(dir, 'a.md'), 'a');
    fs.writeFileSync(path.join(dir, 'c.MD'), 'c');
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'n');
    fs.mkdirSync(path.join(dir, 'sub.md'));
    assert.deepEqual(rootLevelMarkdownFiles(dir), ['a.md', 'b.md', 'c.MD']);
    assert.deepEqual(rootLevelMarkdownFiles(dir, '.txt'), ['notes.txt']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
