import fs from 'node:fs';
import { MigrationErrorCode } from '../errors/index.mjs';
import { sha256Hex, verifyChecksum } from '../../checksum.mjs';

export const PIPELINE_SCHEMA_VERSION = 1;
export const ROLLBACK_SCHEMA_VERSION = 1;

export const PIPELINE_MODE = Object.freeze({
  DRY_RUN: 'dry-run',
  APPLY: 'apply',
  ROLLBACK: 'rollback',
});

export const RENAME_STATUS = Object.freeze({
  PENDING: 'pending',
  APPLIED: 'applied',
  ROLLED_BACK: 'rolled-back',
});

/**
 * Structured error used by every pipeline stage. Carries a machine-readable
 * code and stage name so callers can distinguish validation, checksum and
 * filesystem failures without matching on message strings.
 */
export class PipelineError extends Error {
  constructor(code, message, context = {}) {
    super(message);
    this.name = 'PipelineError';
    this.code = code;
    this.stage = context.stage ?? 'pipeline';
    this.filePath = context.filePath ?? null;
    this.details = context.details && typeof context.details === 'object' ? { ...context.details } : {};
  }

  toJSON() {
    return {
      code: this.code,
      stage: this.stage,
      message: this.message,
      filePath: this.filePath,
      details: this.details,
    };
  }
}

export function normalizePipelineError(error, stage = 'pipeline') {
  if (error instanceof PipelineError) return error;
  if (error && typeof error === 'object' && typeof error.code === 'string' && typeof error.message === 'string') {
    return new PipelineError(error.code, error.message, { stage, filePath: error.filePath ?? null, details: error.details });
  }
  return new PipelineError(
    MigrationErrorCode.MIGRATION_ERROR,
    error?.message || String(error),
    { stage },
  );
}
