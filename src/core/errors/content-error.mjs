/**
 * Base error shared by parsing, migration and validation subsystems.
 * Carries machine-readable code and file context so failures can be
 * serialized into a per-file issue list without aborting a whole run.
 */
export class ContentError extends Error {
  constructor(code, message, context = {}) {
    super(message);
    this.name = 'ContentError';
    this.code = typeof code === 'string' && code.length > 0 ? code : 'UNKNOWN_ERROR';
    this.filePath = context.filePath ?? null;
    this.line = Number.isInteger(context.line) && context.line > 0 ? context.line : null;
    this.details = context.details && typeof context.details === 'object' ? { ...context.details } : {};
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      filePath: this.filePath,
      line: this.line,
      details: this.details,
    };
  }
}

export function normalizeContentError(error, filePath = '') {
  if (error instanceof ContentError) {
    const json = error.toJSON();
    return json.filePath ? json : { ...json, filePath: filePath || null };
  }
  return new ContentError(
    'FILE_READ_ERROR',
    error?.message || String(error),
    { filePath: filePath || null },
  ).toJSON();
}
