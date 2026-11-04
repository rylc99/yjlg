import fs from 'node:fs';
import path from 'node:path';
import { sha256Hex } from '../../checksum.mjs';
import { assertSafeRelativePath, toPosix } from '../../paths.mjs';
import { MigrationErrorCode } from '../errors/index.mjs';
import { assertFileChecksum, PipelineError } from './types.mjs';

/**
 * Extracts metadata updates from a Markdown document's frontmatter and
 * filename. Pure function: no filesystem access, deterministic output.
 */
export function buildMetadataUpdates(entry, document = {}) {
  const frontmatter = document.frontmatter && typeof document.frontmatter === 'object' ? document.frontmatter : {};
  const updates = [
    { field: 'sourcePath', from: entry.sourcePath, to: entry.targetPath },
    { field: 'originalFilename', from: entry.originalFilename, to: entry.originalFilename },
    { field: 'encoding', from: entry.encoding, to: entry.encoding },
    { field: 'bom', from: entry.bom, to: entry.bom },
    { field: 'lineEndings', from: entry.lineEndings, to: entry.lineEndings },
    { field: 'byteSize', from: entry.byteSize, to: entry.byteSize },
    { field: 'sha256', from: entry.sha256, to: entry.sha256 },
  ];
  if (typeof document.title === 'string' && document.title.length > 0) {
    updates.push({ field: 'title', from: frontmatter.title ?? null, to: document.title });
  }
  if (typeof document.slug === 'string' && document.slug.length > 0) {
    updates.push({ field: 'slug', from: frontmatter.slug ?? null, to: document.slug });
  }
  if (Array.isArray(document.tagClues) && document.tagClues.length > 0) {
    updates.push({ field: 'tagClues', from: frontmatter.tags ?? null, to: [...document.tagClues] });
  }
  return updates;
}

/**
 * Stage 2: turn discovery results into a rename + metadata update plan.
 *
 * Dry-run planning is strictly read-only: it validates source SHA-256 and
 * target conflicts but never creates directories or writes files.
 */
export function buildChangePlan(root, options = {}) {
  const stage = 'plan';
  const discovery = options.discovery;
  if (!discovery || !Array.isArray(discovery.files)) {
    throw new PipelineError(MigrationErrorCode.MIGRATION_ERROR, 'Change plan requires discovery results', { stage });
  }
  const config = options.config || {};
  const conflictPolicy = config.conflictPolicy || 'error';
  const documents = options.documents instanceof Map ? options.documents : new Map();
  const seenTargets = new Set();
  const operations = [];

  for (const entry of discovery.files) {
    const sourceAbsolute = assertSafeRelativePath(entry.sourcePath, root);
    const targetAbsolute = assertSafeRelativePath(entry.targetPath, root);
    const sourceHash = assertFileChecksum(sourceAbsolute, entry.sha256, { stage, fsModule: options.fsModule });

    if (seenTargets.has(entry.targetPath)) {
      throw new PipelineError(
        MigrationErrorCode.TARGET_COLLISION,
        `Duplicate target path: ${entry.targetPath}`,
        { stage, filePath: entry.targetPath },
      );
    }
    seenTargets.add(entry.targetPath);

    let targetExists = false;
    let targetSha256 = null;
    let targetIdentical = false;
    if (options.fsModule && typeof options.fsModule.existsSync === 'function') {
      targetExists = options.fsModule.existsSync(targetAbsolute);
      if (targetExists) targetSha256 = sha256Hex(options.fsModule.readFileSync(targetAbsolute));
    } else {
      targetExists = fs.existsSync(targetAbsolute);
      if (targetExists) targetSha256 = sha256Hex(fs.readFileSync(targetAbsolute));
    }
    targetIdentical = targetExists && targetSha256 === entry.sha256;

    if (targetExists && !targetIdentical && conflictPolicy === 'error') {
      throw new PipelineError(
        MigrationErrorCode.TARGET_CONFLICT,
        `Target already exists with different content: ${entry.targetPath}`,
        { stage, filePath: entry.targetPath, details: { expected: entry.sha256, actual: targetSha256 } },
      );
    }

    const document = typeof documents.get === 'function' ? documents.get(entry.sourcePath) : undefined;
    operations.push({
      kind: 'rename',
      status: 'pending',
      sourcePath: entry.sourcePath,
      targetPath: entry.targetPath,
      sha256: sourceHash ? sha256Hex(sourceHash) : entry.sha256,
      byteSize: entry.byteSize,
      sourceExists: true,
      targetExists,
      targetSha256,
      targetIdentical,
      metadataUpdates: buildMetadataUpdates(entry, document || {}),
    });
  }

  return {
    stage,
    mode: options.mode || 'dry-run',
    generatedAt: options.generatedAt || new Date().toISOString(),
    hashAlgorithm: 'sha256',
    conflictPolicy,
    totalOperations: operations.length,
    operations,
  };
}

/**
 * Formats a change plan as a human-readable dry-run manifest covering both
 * renames and metadata updates. Used by the CLI default path.
 */
export function formatChangePlan(plan) {
  const lines = [
    `Dry-run migration plan (${plan.totalOperations} operation(s), no files written)`,
    `Hash algorithm: ${plan.hashAlgorithm}`,
    `Conflict policy: ${plan.conflictPolicy}`,
  ];
  for (const op of plan.operations) {
    lines.push(`  RENAME ${op.sourcePath} -> ${op.targetPath} [sha256:${op.sha256}]`);
    if (op.targetExists) {
      lines.push(op.targetIdentical
        ? '    target already exists with identical content'
        : `    target exists with different content (policy: ${plan.conflictPolicy})`);
    }
    for (const update of op.metadataUpdates) {
      lines.push(`    META ${update.field}: ${JSON.stringify(update.from)} -> ${JSON.stringify(update.to)}`);
    }
  }
  return lines.join('\n');
}

/**
 * Converts a change plan into the migration map payload written by apply.
 */
export function planToMigrationMap(plan, hashAlgorithm = 'sha256') {
  return {
    schemaVersion: 1,
    generatedAt: plan.generatedAt,
    hashAlgorithm,
    totalFiles: plan.operations.length,
    entries: plan.operations.map((op) => ({
      sourcePath: op.sourcePath,
      targetPath: op.targetPath,
      originalFilename: toPosix(op.sourcePath).split('/').pop(),
      sha256: op.sha256,
      byteSize: op.byteSize,
      metadataUpdates: op.metadataUpdates,
    })),
  };
}

export function resolveTargetAbsolute(root, relativePath) {
  return path.resolve(assertSafeRelativePath(relativePath, root));
}
