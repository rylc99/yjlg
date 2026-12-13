import fs from 'node:fs';
import { writeJsonAtomic } from '../../migration.mjs';
import { assertSafeRelativePath } from '../../paths.mjs';
import { ParseError, ReportErrorCode } from '../errors/index.mjs';
import { sortIssueList, sortReportByFile, stableStringify } from '../sorting/index.mjs';

export const REPORT_SCHEMA_VERSION = 1;
export const DEFAULT_REPORT_FILE = 'content/run-report.json';

function reportError(code, message, details = {}) {
  return new ParseError(code, message, { filePath: DEFAULT_REPORT_FILE, details });
}

export function summarizeIndexPayload(payload) {
  if (!payload) return null;
  return {
    sourceDirectory: payload.sourceDirectory ?? null,
    totalFiles: payload.totalFiles ?? 0,
    indexedCount: payload.indexedCount ?? 0,
    errorCount: payload.errorCount ?? 0,
    validationOk: payload.validation?.ok ?? true,
    validationErrorCount: payload.validation?.errorCount ?? 0,
    validationCounts: payload.validation?.counts ?? {},
    generatedAt: payload.generatedAt ?? null,
  };
}

