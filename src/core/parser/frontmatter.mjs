import { ParseError, ParseErrorCode } from '../models/errors.mjs';

const KEY_PATTERN = /^([A-Za-z0-9_\-\p{L}]+)\s*:\s*(.*)$/u;
const LIST_ITEM_PATTERN = /^\s{0,4}-\s+(.*)$/;

function parseScalar(raw, filePath, lineNumber) {
  const value = raw.trim();
  if (value.length === 0) return '';
  if (value.startsWith('"') || value.startsWith("'")) {
    const quote = value[0];
    if (value.length < 2 || !value.endsWith(quote)) {
      throw new ParseError(
        ParseErrorCode.FRONTMATTER_INVALID,
        `Unterminated quoted frontmatter value on line ${lineNumber}`,
        { filePath, line: lineNumber },
      );
    }
    const inner = value.slice(1, -1);
    if (quote === '"') {
      try {
        return JSON.parse(`"${inner.replace(/"/g, '\\"')}"`);
      } catch {
        return inner;
      }
    }
    return inner.replace(/''/g, "'");
  }
  if (value.startsWith('[') && value.endsWith(']')) {
    const inner = value.slice(1, -1).trim();
    if (inner.length === 0) return [];
    return splitInlineArray(inner, filePath, lineNumber).map((part) => parseScalar(part, filePath, lineNumber));
  }
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null' || value === '~') return null;
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  return value;
}

function splitInlineArray(input, filePath, lineNumber) {
  const parts = [];
  let current = '';
  let quote = null;
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quote) {
      if (char === quote) quote = null;
      current += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      current += char;
    } else if (char === ',') {
      parts.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  if (quote) {
    throw new ParseError(
      ParseErrorCode.FRONTMATTER_INVALID,
      `Unterminated quote in inline frontmatter list on line ${lineNumber}`,
      { filePath, line: lineNumber },
    );
  }
  parts.push(current.trim());
  if (parts.some((part) => part.length === 0)) {
    throw new ParseError(
      ParseErrorCode.FRONTMATTER_INVALID,
      `Empty item in inline frontmatter list on line ${lineNumber}`,
      { filePath, line: lineNumber },
    );
  }
  return parts;
}

/**
 * Extracts and validates a strict YAML-subset frontmatter block.
 * Returns `{ frontmatter, body, bodyStartLine }` or `null` if no block exists.
 * Structured ParseError is thrown for malformed delimiters, keys or values.
 */
