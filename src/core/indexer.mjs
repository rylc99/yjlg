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

export function collectMarkdownPaths(root, config) {
  const corpus = resolveCorpusDirectory(root, config);
  const dir = corpus.absoluteDirectory;
  if (!fs.existsSync(dir)) return { ...corpus, files: [] };
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(config.extension))
    .map((entry) => ({
      filename: entry.name,
      absolutePath: path.join(dir, entry.name),
      relativePath: projectRelative(root, path.join(dir, entry.name)),
    }))
    .sort((a, b) => a.filename.localeCompare(b.filename, 'en'));
  return { ...corpus, files };
}

/**
 * Builds `content/index.json` from all Markdown files in the corpus.
 * Per-file failures (encoding, empty body, invalid frontmatter, missing title)
 * are collected in `errors` and never abort processing of remaining files.
 */
