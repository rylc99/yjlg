import { createHash } from 'node:crypto';

const EXTENSION_PATTERN = /\.(md|markdown)$/i;

/**
 * Produces a stable, lowercase, URL-safe slug from a filename or title.
 * Unicode letters (including CJK) are preserved; punctuation and whitespace
 * become single hyphens. Inputs with no usable characters get a short hash
 * suffix derived from the original value to remain deterministic.
 */
