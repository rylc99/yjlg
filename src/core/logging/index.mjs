import { stableStringify } from '../sorting/index.mjs';

export const LOG_LEVELS = Object.freeze({
  DEBUG: 'debug',
  INFO: 'info',
  WARN: 'warn',
  ERROR: 'error',
});

export const LOG_LEVEL_PRIORITY = Object.freeze({
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
});

export const DEFAULT_REDACTED_FIELDS = Object.freeze([
  'password',
  'passwd',
  'secret',
  'token',
  'apiKey',
  'authorization',
  'cookie',
]);

const MAX_DEPTH = 6;

export function normalizeLevel(level = 'info') {
  const normalized = String(level).toLowerCase();
  if (!(normalized in LOG_LEVEL_PRIORITY)) {
    throw new RangeError(`Unknown log level: ${level}; expected one of ${Object.keys(LOG_LEVEL_PRIORITY).join(', ')}`);
  }
  return normalized;
}

export function createMemorySink() {
  const lines = [];
  return {
    lines,
    write(line) {
      lines.push(String(line));
    },
  };
}

export function createStreamSink(stream = process.stderr) {
  return {
    write(line) {
      stream.write(line.endsWith('\n') ? line : `${line}\n`);
    },
  };
}

