import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { sha256Hex } from '../src/checksum.mjs';
import {
  buildMigrationMap,
  loadConfig,
  migrate,
  migrationStatus,
  readMigrationMap,
  rollbackMigration,
  verifyMigration,
} from '../src/migration.mjs';

const TEMPLATE = Buffer.concat([
  Buffer.from([0xef, 0xbb, 0xbf]),
  Buffer.from('示例内容：快3\r\n第二行\r\n'),
]);

function makeFixture(options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yjlg-migration-'));
  fs.mkdirSync(path.join(root, 'config'), { recursive: true });
  const config = {
    version: 1,
    sourceDirectory: '.',
    articlesDirectory: 'content/articles',
    mapFile: 'content/migration-map.json',
    extension: '.md',
    hashAlgorithm: 'sha256',
    conflictPolicy: 'error',
    encodingCandidates: ['utf-8', 'gb18030', 'utf-16le', 'utf-16be'],
    ...options.config,
  };
  fs.writeFileSync(path.join(root, 'config/migration.config.json'), `${JSON.stringify(config, null, 2)}\n`);
  if (options.files !== false) {
    fs.writeFileSync(path.join(root, '文章一.md'), TEMPLATE);
    fs.writeFileSync(path.join(root, '文章二.md'), Buffer.from('plain text\r\n'));
    fs.writeFileSync(path.join(root, 'README-ignore.txt'), 'keep me');
  }
  return root;
}
