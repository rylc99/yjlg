import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertSafeRelativePath, projectRelative, rootLevelMarkdownFiles, toPosix } from '../src/paths.mjs';

test('toPosix normalizes Windows separators', () => {
  assert.equal(toPosix('content\\articles\\a.md'), 'content/articles/a.md');
});
