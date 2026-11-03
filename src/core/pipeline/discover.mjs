import fs from 'node:fs';
import path from 'node:path';
import { inspectBytes } from '../../encoding.mjs';
import { sha256Hex } from '../../checksum.mjs';
import { assertSafeRelativePath, projectRelative, toPosix } from '../../paths.mjs';
import { MigrationErrorCode } from '../errors/index.mjs';
import { PipelineError } from './types.mjs';

/**
 * Stage 1: discover root-level Markdown source files and inspect their bytes
 * without modifying anything. Records encoding, BOM, line endings, byte size
 * and SHA-256 for each file, and rejects duplicate target paths.
 */
