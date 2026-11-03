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
export function discoverSources(root, options = {}) {
  const stage = 'discover';
  const config = options.config || {};
  const extension = typeof config.extension === 'string' && config.extension.startsWith('.')
    ? config.extension
    : '.md';
  const articlesDirectory = toPosix(config.articlesDirectory || 'content/articles').replace(/\/+$/, '');
  const encodingCandidates = Array.isArray(config.encodingCandidates) && config.encodingCandidates.length > 0
    ? config.encodingCandidates
    : ['utf-8', 'gb18030', 'utf-16le', 'utf-16be'];
  const sourceRelative = toPosix(config.sourceDirectory || '.').replace(/\/+$/, '') || '.';
  let sourceDir;
  try {
    sourceDir = assertSafeRelativePath(sourceRelative, root, { allowRoot: true });
  } catch (error) {
    throw new PipelineError(MigrationErrorCode.CONFIG_INVALID, error.message, { stage });
  }

  let dirents;
  try {
    dirents = fs.readdirSync(sourceDir, { withFileTypes: true });
  } catch (error) {
    throw new PipelineError(
      MigrationErrorCode.MIGRATION_ERROR,
      `Cannot read source directory ${sourceRelative}: ${error.message}`,
      { stage },
    );
  }

  const names = dirents
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(extension))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en'));

  const seenTargets = new Set();
  const files = names.map((name) => {
    const sourceAbsolute = path.join(sourceDir, name);
    const targetRelative = `${articlesDirectory}/${name}`;
    let targetAbsolute;
    let sourcePath;
    try {
      targetAbsolute = assertSafeRelativePath(targetRelative, root);
      sourcePath = projectRelative(root, sourceAbsolute);
    } catch (error) {
      throw new PipelineError(MigrationErrorCode.UNSAFE_PATH, error.message, { stage, filePath: name });
    }
    if (seenTargets.has(targetRelative)) {
      throw new PipelineError(
        MigrationErrorCode.TARGET_COLLISION,
        `Duplicate target path: ${targetRelative}`,
        { stage, filePath: name },
      );
    }
    seenTargets.add(targetRelative);

    let buffer;
    try {
      buffer = fs.readFileSync(sourceAbsolute);
    } catch (error) {
      throw new PipelineError(
        MigrationErrorCode.MIGRATION_ERROR,
        `Cannot read source file ${sourcePath}: ${error.message}`,
        { stage, filePath: sourcePath },
      );
    }
    const info = inspectBytes(buffer, encodingCandidates);
    return {
      sourcePath,
      targetPath: targetRelative,
      originalFilename: name,
      encoding: info.encoding,
      bom: info.bom,
      lineEndings: info.lineEndings,
      byteSize: buffer.length,
      sha256: sha256Hex(buffer),
      sourceAbsolute,
      targetAbsolute,
    };
  });

  return {
    stage,
    sourceDirectory: sourceRelative,
    articlesDirectory,
    totalFiles: files.length,
    files,
  };
}
