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

function isRelativeLink(raw) {
  if (!raw) return true;
  const value = raw.trim();
  if (value.startsWith('#') || value.startsWith('//')) return true;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) return false;
  return true;
}

function classifyLink(raw, rules) {
  const value = String(raw ?? '').trim();
  if (isRelativeLink(value)) {
    return rules.allowRelativeLinks
      ? { kind: 'relative-allowed' }
      : { code: ValidationErrorCode.RELATIVE_LINK, reason: 'relative link target' };
  }
  const protocol = value.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/)[1].toLowerCase();
  if (!rules.allowedLinkProtocols.includes(protocol)) {
    return {
      code: ValidationErrorCode.INVALID_LINK,
      reason: `disallowed protocol "${protocol}"`,
      details: { protocol },
    };
  }
  return { kind: 'absolute', protocol };
}
