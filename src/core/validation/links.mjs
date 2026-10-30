import { ValidationErrorCode } from '../errors/index.mjs';
import { DEFAULT_VALIDATION_RULES } from './rules.mjs';

const FENCE_PATTERN = /^ {0,3}(`{3,}|~{3,})/;
const LINK_PATTERN = /(!?)\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g;
const BARE_URL_PATTERN = /\b(?:https?|ftp|file):\/\/[^\s<>()"']+/gi;

function issue(code, message, filePath, line, details = {}) {
  return {
    code,
    message,
    filePath,
    line,
    details,
  };
}

