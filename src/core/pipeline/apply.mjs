import fs from 'node:fs';
import path from 'node:path';
import { sha256Hex } from '../../checksum.mjs';
import { assertSafeRelativePath, toPosix } from '../../paths.mjs';
import { MigrationErrorCode } from '../errors/index.mjs';
import { writeJsonAtomic } from '../../migration.mjs';
import { assertFileChecksum, PipelineError, ROLLBACK_SCHEMA_VERSION } from './types.mjs';

export const DEFAULT_ROLLBACK_DIRECTORY = 'content/rollback';
export const DEFAULT_ROLLBACK_MANIFEST = 'content/rollback/manifest.json';

/**
 * Builds the rollback manifest describing exactly how to reverse an apply.
 * Includes SHA-256 digests for both source and target sides so rollback can
 * verify integrity before touching any file.
 */
export function buildRollbackManifest(root, plan, options = {}) {
  const stage = 'apply';
  const rollbackDirectory = toPosix(options.rollbackDirectory || DEFAULT_ROLLBACK_DIRECTORY).replace(/\/+$/, '');
  const manifestRelative = toPosix(options.rollbackManifest || `${rollbackDirectory}/manifest.json`);
  assertSafeRelativePath(rollbackDirectory, root);
  assertSafeRelativePath(manifestRelative, root);

  const entries = plan.operations.map((op) => {
    const sourceAbsolute = assertSafeRelativePath(op.sourcePath, root);
    const targetAbsolute = assertSafeRelativePath(op.targetPath, root);
    const sourceBuffer = assertFileChecksum(sourceAbsolute, op.sha256, { stage });
    let targetSha256 = null;
    if (fs.existsSync(targetAbsolute)) {
      targetSha256 = sha256Hex(fs.readFileSync(targetAbsolute));
    }
    return {
      sourcePath: op.sourcePath,
      targetPath: op.targetPath,
      originalFilename: path.basename(op.sourcePath),
      sha256: sha256Hex(sourceBuffer),
      byteSize: sourceBuffer.length,
      sourceExisted: true,
      targetExistedBefore: op.targetExists,
      targetSha256Before: targetSha256,
      status: 'pending',
    };
  });

  return {
    schemaVersion: ROLLBACK_SCHEMA_VERSION,
    generatedAt: plan.generatedAt || new Date().toISOString(),
    hashAlgorithm: 'sha256',
    planMode: plan.mode,
    rollbackDirectory,
    totalFiles: entries.length,
    entries,
  };
}

/**
 * Stage 3: execute a verified change plan.
 *
 * Every source is checked against its SHA-256 before any write; the rollback
 * manifest is written to `content/rollback/` before any mutation, so an
 * interrupted apply can still be reversed. The migration map is written last.
 */
