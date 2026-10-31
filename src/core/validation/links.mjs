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

/**
 * Scans Markdown link/image targets and bare URLs outside fenced code blocks
 * (and inline code spans). Reports relative targets and disallowed protocols.
 */
export function validateLinks(text, filePath = '', rules = DEFAULT_VALIDATION_RULES, options = {}) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const errors = [];
  let fence = null;
  const ignoreCodeBlocks = options.ignoreCodeBlocks ?? rules.ignoreCodeBlocksForLinks;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const lineNumber = options.baseLine ? options.baseLine + index : index + 1;
    const fenceMatch = FENCE_PATTERN.exec(line);
    if (fenceMatch) {
      if (!fence) {
        fence = [fenceMatch[1][0], fenceMatch[1].length];
        continue;
      }
      if (new RegExp(`^ {0,3}${fence[0]}{${fence[1]},}\\s*$`).test(line)) fence = null;
      continue;
    }
    if (fence && ignoreCodeBlocks) continue;

    const withoutInlineCode = line.replace(/`[^`]*`/g, '');
    LINK_PATTERN.lastIndex = 0;
    let match;
    while ((match = LINK_PATTERN.exec(withoutInlineCode)) !== null) {
      const target = match[3];
      const result = classifyLink(target, rules);
      if (result.code) {
        errors.push(issue(
          result.code,
          `Link has ${result.reason}: ${target}`,
          filePath,
          lineNumber,
          { target, ...(result.details || {}) },
        ));
      }
    }

    if (!rules.allowRelativeLinks) {
      BARE_URL_PATTERN.lastIndex = 0;
      while ((match = BARE_URL_PATTERN.exec(withoutInlineCode)) !== null) {
        const protocol = match[0].match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/)[1].toLowerCase();
        if (!rules.allowedLinkProtocols.includes(protocol)) {
          errors.push(issue(
            ValidationErrorCode.INVALID_LINK,
            `Bare URL uses disallowed protocol "${protocol}": ${match[0]}`,
            filePath,
            lineNumber,
            { target: match[0], protocol },
          ));
        }
      }
    }
  }
  return errors;
}
