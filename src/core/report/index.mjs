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

export function summarizeMigrationResult(result, verification = null) {
  if (!result) return null;
  return {
    status: result.status ?? null,
    migratedCount: result.migratedCount ?? result.restoredCount ?? 0,
    totalFiles: result.totalFiles ?? 0,
    verificationOk: verification ? verification.ok : null,
    verificationErrors: verification ? [...verification.errors].sort() : [],
  };
}

/**
 * Builds a deterministic, machine-readable run report tying together config,
 * migration, validation and index results for a single CLI invocation.
 */
export function createRunReport({
  command = 'unknown',
  status = 'ok',
  generatedAt = new Date().toISOString(),
  configVersion = null,
  migration = null,
  verification = null,
  index = null,
  logging = null,
  errors = [],
  warnings = [],
  summary = {},
} = {}) {
  const normalizedStatus = ['ok', 'partial', 'failed'].includes(status) ? status : 'failed';
  const sortedErrors = sortIssueList(errors);
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    generatedAt,
    command,
    status: normalizedStatus,
    configVersion,
    counts: {
      errors: sortedErrors.length,
      warnings: warnings.length,
    },
    migration: summarizeMigrationResult(migration, verification),
    index: summarizeIndexPayload(index),
    logging,
    warnings: [...warnings].sort(),
    errors: sortedErrors,
    summary,
  };
}

export function validateRunReport(report) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    return ['Run report must be an object'];
  }
  const errors = [];
  if (report.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(`Unsupported report schemaVersion: ${report.schemaVersion}`);
  }
  if (typeof report.command !== 'string' || report.command.length === 0) {
    errors.push('Report command must be a non-empty string');
  }
  if (!['ok', 'partial', 'failed'].includes(report.status)) {
    errors.push(`Invalid report status: ${report.status}`);
  }
  if (!report.counts || report.counts.errors !== (Array.isArray(report.errors) ? report.errors.length : 0)) {
    errors.push('Report counts.errors does not match errors length');
  }
  if (!Array.isArray(report.errors) || !Array.isArray(report.warnings)) {
    errors.push('Report errors and warnings must be arrays');
  }
  return errors;
}

export function formatRunReport(report) {
  const lines = [
    `Report [${report.command}] status=${report.status} (schema v${report.schemaVersion})`,
  ];
  if (report.configVersion !== null) lines.push(`  configVersion: ${report.configVersion}`);
  if (report.migration) {
    lines.push(`  migration: ${report.migration.status ?? 'n/a'} (${report.migration.migratedCount}/${report.migration.totalFiles})`);
    if (report.migration.verificationOk === false) {
      lines.push(`  verificationErrors: ${report.migration.verificationErrors.length}`);
    }
  }
  if (report.index) {
    lines.push(`  index: ${report.index.indexedCount}/${report.index.totalFiles} indexed, ${report.index.errorCount} error(s)`);
  }
  lines.push(`  errors: ${report.counts.errors}, warnings: ${report.counts.warnings}`);
  for (const issue of report.errors) {
    lines.push(`    - [${issue.code}] ${issue.filePath || '(unknown)'}: ${issue.message}`);
  }
  return lines.join('\n');
}

export function writeRunReport(root, relativePath = DEFAULT_REPORT_FILE, report = {}) {
  const errors = validateRunReport(report);
  if (errors.length > 0) {
    throw reportError(ReportErrorCode.REPORT_INVALID, `Invalid run report: ${errors.join('; ')}`, { errors });
  }
  const absolutePath = assertSafeRelativePath(relativePath, root);
  try {
    writeJsonAtomic(absolutePath, report);
  } catch (error) {
    throw reportError(ReportErrorCode.REPORT_WRITE_ERROR, `Failed to write run report: ${error.message}`);
  }
  return { filePath: relativePath, report };
}

export function readRunReport(root, relativePath = DEFAULT_REPORT_FILE) {
  const absolutePath = assertSafeRelativePath(relativePath, root);
  if (!fs.existsSync(absolutePath)) return null;
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(absolutePath, 'utf8'));
  } catch (error) {
    throw reportError(ReportErrorCode.REPORT_INVALID, `Invalid run report JSON: ${error.message}`);
  }
  const errors = validateRunReport(parsed);
  if (errors.length > 0) {
    throw reportError(ReportErrorCode.REPORT_INVALID, `Invalid run report schema: ${errors.join('; ')}`, { errors });
  }
  return parsed;
}

export { stableStringify, sortReportByFile };
