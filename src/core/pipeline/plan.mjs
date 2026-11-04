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
