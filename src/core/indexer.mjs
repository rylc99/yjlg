import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, readMigrationMap, writeJsonAtomic } from '../migration.mjs';
import { assertSafeRelativePath, projectRelative, rootLevelMarkdownFiles, toPosix } from '../paths.mjs';
import {
  ParseErrorCode,
  allocateSlug,
  createDocument,
  createIndexPayload,
  normalizeParseError,
  validateIndexPayload,
} from './models/index.mjs';
import { safeParseMarkdownBuffer } from './parser/index.mjs';

export const DEFAULT_INDEX_FILE = 'content/index.json';

/**
 * Resolves which directory holds the Markdown corpus. If a migration map
 * exists, articles live in `config.articlesDirectory`; otherwise the root
 * source directory is used so the indexer works before and after migration.
 */
export function resolveCorpusDirectory(root, config, map = readMigrationMap(root, config)) {
  const relativeDir = map ? config.articlesDirectory : config.sourceDirectory;
  return {
    relativeDirectory: toPosix(relativeDir).replace(/\/+$/, '') || '.',
    absoluteDirectory: assertSafeRelativePath(relativeDir, root, { allowRoot: true }),
    map,
  };
}
