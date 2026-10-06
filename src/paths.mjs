import fs from 'node:fs';
import path from 'node:path';

export function toPosix(value) {
  return value.replace(/\\/g, '/');
}

/**
 * Validates that a recorded relative path stays inside `root` and contains no
 * traversal segments, absolute prefixes, or drive letters.
 */
