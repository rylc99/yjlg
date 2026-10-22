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
export function parseFrontmatter(lines, filePath = '') {
  if (lines.length === 0 || lines[0].trim() !== '---') return null;

  let closingIndex = -1;
  for (let i = 1; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed === '---' || trimmed === '...') {
      closingIndex = i;
      break;
    }
  }
  if (closingIndex === -1) {
    throw new ParseError(
      ParseErrorCode.FRONTMATTER_INVALID,
      'Frontmatter opening delimiter has no matching closing delimiter',
      { filePath, line: 1 },
    );
  }

  const frontmatter = {};
  let currentKey = null;
  for (let i = 1; i < closingIndex; i += 1) {
    const raw = lines[i];
    const lineNumber = i + 1;
    if (raw.trim().length === 0 || raw.trim().startsWith('#')) continue;

    const listMatch = LIST_ITEM_PATTERN.exec(raw);
    if (listMatch) {
      if (!currentKey) {
        throw new ParseError(
          ParseErrorCode.FRONTMATTER_INVALID,
          `Frontmatter list item without a key on line ${lineNumber}`,
          { filePath, line: lineNumber },
        );
      }
      if (!Array.isArray(frontmatter[currentKey])) {
        throw new ParseError(
          ParseErrorCode.FRONTMATTER_INVALID,
          `Frontmatter list item follows a scalar value on line ${lineNumber}`,
          { filePath, line: lineNumber },
        );
      }
      frontmatter[currentKey].push(parseScalar(listMatch[1], filePath, lineNumber));
      continue;
    }

    if (/^\s/.test(raw)) {
      throw new ParseError(
        ParseErrorCode.FRONTMATTER_INVALID,
        `Unsupported indented frontmatter syntax on line ${lineNumber}`,
        { filePath, line: lineNumber },
      );
    }

    const match = KEY_PATTERN.exec(raw);
    if (!match) {
      throw new ParseError(
        ParseErrorCode.FRONTMATTER_INVALID,
        `Malformed frontmatter line ${lineNumber}`,
        { filePath, line: lineNumber },
      );
    }
    const key = match[1];
    if (Object.prototype.hasOwnProperty.call(frontmatter, key)) {
      throw new ParseError(
        ParseErrorCode.FRONTMATTER_INVALID,
        `Duplicate frontmatter key "${key}" on line ${lineNumber}`,
        { filePath, line: lineNumber },
      );
    }
    const valueText = match[2];
    if (valueText.trim().length === 0) {
      frontmatter[key] = [];
      currentKey = key;
    } else {
      const parsed = parseScalar(valueText, filePath, lineNumber);
      frontmatter[key] = parsed;
      currentKey = Array.isArray(parsed) ? key : null;
    }
  }

  return {
    frontmatter,
    lines: lines.slice(closingIndex + 1),
    bodyStartLine: closingIndex + 2,
  };
}

export function normalizeMetadataList(value) {
  if (Array.isArray(value)) return value.map((item) => String(item));
  if (typeof value === 'string') {
    return value.split(/[,，;；]/).map((item) => item.trim()).filter(Boolean);
  }
  return [];
}
