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

export function serializeError(error) {
  if (!error) return null;
  if (typeof error !== 'object') return { message: String(error) };
  const result = {
    name: error.name || 'Error',
    message: error.message || String(error),
  };
  if (typeof error.code === 'string') result.code = error.code;
  if (typeof error.stage === 'string') result.stage = error.stage;
  if (error.filePath !== undefined && error.filePath !== null) result.filePath = error.filePath;
  if (error.details && typeof error.details === 'object') result.details = error.details;
  return result;
}

function redactValue(value, fields, depth = 0) {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (depth >= MAX_DEPTH) return '[Truncated]';
  if (value instanceof Error) return serializeError(value);
  if (Array.isArray(value)) return value.map((item) => redactValue(item, fields, depth + 1));
  const output = {};
  for (const [key, item] of Object.entries(value)) {
    output[key] = fields.includes(key.toLowerCase()) ? '[REDACTED]' : redactValue(item, fields, depth + 1);
  }
  return output;
}

export function redactSensitive(value, fields = DEFAULT_REDACTED_FIELDS) {
  const lowered = fields.map((field) => String(field).toLowerCase());
  return redactValue(value, lowered, 0);
}

export function formatLogLine(record, format = 'json') {
  if (format === 'text') {
    const context = Object.entries(record)
      .filter(([key]) => !['timestamp', 'level', 'message'].includes(key))
      .map(([key, value]) => `${key}=${typeof value === 'string' ? value : stableStringify(value)}`);
    return [record.timestamp, `[${String(record.level).toUpperCase()}]`, record.message, ...context]
      .filter(Boolean)
      .join(' ');
  }
  if (format !== 'json') throw new RangeError(`Unknown log format: ${format}`);
  return stableStringify(record);
}

/**
 * Creates a JSON-lines structured logger with level filtering, deterministic
 * key ordering, error normalization and sensitive-field redaction.
 * Log output never goes to stdout so CLI JSON results remain machine-readable.
 */
export function createLogger(options = {}) {
  const level = normalizeLevel(options.level ?? 'info');
  const format = options.format === 'text' ? 'text' : 'json';
  const sink = options.sink ?? createStreamSink(options.stream ?? process.stderr);
  const clock = options.clock ?? (() => new Date().toISOString());
  const component = options.component ?? null;
  const redactedFields = options.redactedFields ?? DEFAULT_REDACTED_FIELDS;
  const entries = options.entries ?? [];

  const emit = (levelName, message, context = {}) => {
    if (LOG_LEVEL_PRIORITY[levelName] < LOG_LEVEL_PRIORITY[level]) return null;
    const record = redactSensitive({
      timestamp: clock(),
      level: levelName,
      message: String(message),
      ...(component ? { component } : {}),
      ...(context && typeof context === 'object' ? context : { context }),
    }, redactedFields);
    entries.push(record);
    sink(formatLogLine(record, format));
    return record;
  };

  const logger = {
    level,
    format,
    entries,
    debug: (message, context) => emit('debug', message, context),
    info: (message, context) => emit('info', message, context),
    warn: (message, context) => emit('warn', message, context),
    error: (message, context) => emit('error', message, context),
    child(childComponent) {
      return createLogger({
        level,
        format,
        sink,
        clock,
        redactedFields,
        entries,
        component: component ? `${component}/${childComponent}` : String(childComponent),
      });
    },
  };
  return logger;
}
