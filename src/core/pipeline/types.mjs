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
