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

test('loadConfig merges defaults and validates required fields', () => {
  const root = makeFixture();
  try {
    const config = loadConfig(root);
    assert.equal(config.articlesDirectory, 'content/articles');
    assert.equal(config.hashAlgorithm, 'sha256');
    fs.writeFileSync(path.join(root, 'config/migration.config.json'), '{bad json');
    assert.throws(() => loadConfig(root), /Invalid config JSON/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('buildMigrationMap records original path, encoding and SHA-256 without altering files', () => {
  const root = makeFixture();
  try {
    const map = buildMigrationMap(root, loadConfig(root));
    assert.equal(map.totalFiles, 2);
    assert.equal(map.schemaVersion, 1);
    const first = map.entries.find((entry) => entry.originalFilename === '文章一.md');
    assert.equal(first.sourcePath, '文章一.md');
    assert.equal(first.targetPath, 'content/articles/文章一.md');
    assert.equal(first.encoding, 'UTF-8 with BOM');
    assert.equal(first.bom, 'UTF-8 with BOM');
    assert.equal(first.lineEndings, 'CRLF');
    assert.equal(first.byteSize, TEMPLATE.length);
    assert.equal(first.sha256, sha256Hex(TEMPLATE));
    assert.equal(fs.readFileSync(path.join(root, '文章一.md')).equals(TEMPLATE), true);
    assert.equal(readMigrationMap(root, loadConfig(root)), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('migrate, verify, status and rollback are lossless and reversible', () => {
  const root = makeFixture();
  try {
    const result = migrate(root);
    assert.equal(result.status, 'migrated');
    assert.equal(result.migratedCount, 2);
    assert.equal(fs.existsSync(path.join(root, '文章一.md')), false);
    assert.equal(fs.readFileSync(path.join(root, 'content/articles/文章一.md')).equals(TEMPLATE), true);

    const verification = verifyMigration(root);
    assert.equal(verification.ok, true);
    assert.deepEqual(verification.errors, []);

    const status = migrationStatus(root);
    assert.equal(status.mapExists, true);
    assert.equal(status.mappedCount, 2);
    assert.equal(status.rootMarkdownCount, 0);
    assert.equal(status.articleMarkdownCount, 2);

    assert.equal(migrate(root).status, 'already-migrated');

    const rolled = rollbackMigration(root);
    assert.equal(rolled.restoredCount, 2);
    assert.equal(fs.readFileSync(path.join(root, '文章一.md')).equals(TEMPLATE), true);
    assert.equal(fs.existsSync(path.join(root, 'content/articles')), false);
    assert.equal(fs.existsSync(path.join(root, 'content/migration-map.json')), false);
    assert.equal(readMigrationMap(root, loadConfig(root)), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('verifyMigration detects corruption, missing files, and unexpected extras', () => {
  const root = makeFixture();
  try {
    migrate(root);
    const target = path.join(root, 'content/articles/文章一.md');
    fs.writeFileSync(target, 'corrupted');
    const broken = verifyMigration(root);
    assert.equal(broken.ok, false);
    assert.ok(broken.errors.some((message) => message.includes('Checksum mismatch')));

    fs.writeFileSync(target, TEMPLATE);
    fs.writeFileSync(path.join(root, 'content/articles/extra.md'), 'extra');
    const extra = verifyMigration(root);
    assert.equal(extra.ok, false);
    assert.ok(extra.errors.some((message) => message.includes('Unexpected file')));

    fs.unlinkSync(path.join(root, 'content/articles/extra.md'));
    fs.unlinkSync(target);
    const missing = verifyMigration(root);
    assert.equal(missing.ok, false);
    assert.ok(missing.errors.some((message) => message.includes('Missing migrated file')));

    assert.throws(() => rollbackMigration(root), /not intact/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('migrate refuses partial migration state and missing sources', () => {
  const root = makeFixture();
  try {
    assert.throws(() => verifyMigration(root), /Migration map not found/);
    assert.throws(() => rollbackMigration(root), /Migration map not found/);
    migrate(root);
    fs.writeFileSync(path.join(root, 'new.md'), 'new');
    assert.throws(() => migrate(root), /Root Markdown files coexist/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('migrate refuses to overwrite a conflicting target file', () => {
  const root = makeFixture({ files: false });
  try {
    fs.mkdirSync(path.join(root, 'content/articles'), { recursive: true });
    fs.writeFileSync(path.join(root, 'a.md'), 'original');
    fs.writeFileSync(path.join(root, 'content/articles/a.md'), 'different');
    assert.throws(() => migrate(root), /Target already exists with different content/);
    assert.equal(fs.readFileSync(path.join(root, 'a.md'), 'utf8'), 'original');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('readMigrationMap rejects invalid schema', () => {
  const root = makeFixture({ files: false });
  try {
    fs.mkdirSync(path.join(root, 'content'), { recursive: true });
    fs.writeFileSync(path.join(root, 'content/migration-map.json'), '{"schemaVersion":99,"entries":[]}');
    assert.throws(() => readMigrationMap(root, loadConfig(root)), /unsupported schema/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
