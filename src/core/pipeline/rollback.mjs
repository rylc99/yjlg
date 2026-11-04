import fs from 'node:fs';
import path from 'node:path';
import { sha256Hex } from '../../checksum.mjs';
import { assertSafeRelativePath, toPosix } from '../../paths.mjs';
import { MigrationErrorCode } from '../errors/index.mjs';
import { writeJsonAtomic } from '../../migration.mjs';
import { assertFileChecksum, PipelineError, ROLLBACK_SCHEMA_VERSION } from './types.mjs';
import { DEFAULT_ROLLBACK_DIRECTORY, DEFAULT_ROLLBACK_MANIFEST } from './apply.mjs';

export function readRollbackManifest(root, options = {}) {
  const stage = 'rollback';
  const manifestRelative = toPosix(
    options.rollbackManifest || options.config?.rollbackManifest || DEFAULT_ROLLBACK_MANIFEST,
  );
  let manifestPath;
  try {
    manifestPath = assertSafeRelativePath(manifestRelative, root);
  } catch (error) {
    throw new PipelineError(MigrationErrorCode.MANIFEST_INVALID, error.message, { stage });
  }
  if (!fs.existsSync(manifestPath)) return null;
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    throw new PipelineError(
      MigrationErrorCode.MANIFEST_INVALID,
      `Invalid rollback manifest JSON: ${error.message}`,
      { stage, filePath: manifestRelative },
    );
  }
  if (!parsed || parsed.schemaVersion !== ROLLBACK_SCHEMA_VERSION || !Array.isArray(parsed.entries)) {
    throw new PipelineError(
      MigrationErrorCode.MANIFEST_INVALID,
      'Rollback manifest has an unsupported schema',
      { stage, filePath: manifestRelative },
    );
  }
  return { manifest: parsed, manifestPath, manifestRelative };
}

/**
 * Stage 4: verify and reverse an applied migration using the rollback manifest.
 *
 * Fails closed unless every target file matches its recorded SHA-256 and no
 * unexpected Markdown file remains in the articles directory. Restores each
 * source, checks its digest, then removes target files and the migration map.
 */
