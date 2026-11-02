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
