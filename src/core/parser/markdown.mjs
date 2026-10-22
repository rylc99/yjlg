import { TextDecoder } from 'node:util';
import { createHash } from 'node:crypto';
import { detectBom, detectLineEndings } from '../../encoding.mjs';
import { normalizeParseError, ParseError, ParseErrorCode } from '../models/errors.mjs';
import { normalizeSlug } from '../models/slug.mjs';
import { parseFrontmatter, normalizeMetadataList } from './frontmatter.mjs';

const HEADING_PATTERN = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const FENCE_PATTERN = /^ {0,3}(`{3,}|~{3,})/;
const SETEXT_PATTERN = /^ {0,3}(=+|-+)\s*$/;
const TOKEN_PATTERN = /[\p{L}\p{N}]+/gu;

const CLUE_RULES = [
  { tag: '快3', pattern: /快\s*3|幸运快\s*3|一分快\s*3|1分快\s*3/i },
  { tag: '大小单双', pattern: /大小单双|大小.*单双|单双.*大小/ },
  { tag: '计划', pattern: /计划|走势|预测|技巧|口诀|公式/ },
  { tag: '导师', pattern: /导师|带赚|带单|包赔|回本/ },
  { tag: '平台', pattern: /平台|官网|开户|注册|充值|存款|返利/ },
  { tag: '抖音电商', pattern: /抖音电商|抖音|电商/ },
  { tag: '资讯', pattern: /简报|速报|要闻|播报|资讯|盘点|榜单|攻略|指南/ },
];

export const DEFAULT_ENCODING_CANDIDATES = ['utf-8', 'gb18030', 'utf-16le', 'utf-16be'];

/**
 * Decodes raw bytes strictly as UTF-8 after removing BOM.
 * Any invalid byte sequence produces a structured ENCODING_INVALID error.
 */
export function decodeUtf8(buffer, filePath = '') {
  if (!Buffer.isBuffer(buffer)) {
    throw new ParseError(ParseErrorCode.FILE_READ_ERROR, 'Expected a Buffer for decoding', { filePath });
  }
  const bom = detectBom(buffer);
  let offset = buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf
    ? 3
    : (buffer.length >= 2 && ((buffer[0] === 0xff && buffer[1] === 0xfe) || (buffer[0] === 0xfe && buffer[1] === 0xff)) ? 2 : 0);

  if (bom && bom !== 'UTF-8 with BOM') {
    throw new ParseError(
      ParseErrorCode.ENCODING_INVALID,
      `Unsupported non-UTF-8 BOM: ${bom}`,
      { filePath, details: { bom } },
    );
  }

  const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(offset));
  return { text, bom, lineEndings: detectLineEndings(buffer) };
}

export function splitLines(text) {
  return text.replace(/\r\n?/g, '\n').split('\n');
}

export function stripInlineMarkdown(line) {
  return line
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[`*_~]/g, '');
}

/**
 * Extracts a plain-text title candidate from a heading line or leading paragraph.
 */
export function cleanHeading(raw) {
  return stripInlineMarkdown(raw).replace(/\s+/g, ' ').trim();
}

/**
 * Extracts sections and headings while ignoring fenced code blocks and
 * HTML comment blocks. Titles and body lengths are computed on plain text.
 */
export function extractSections(lines, baseLine = 1) {
  const sections = [];
  let current = null;
  let fence = null;
  let inHtmlComment = false;
  let pendingSetext = false;

  const flush = (endLine) => {
    if (current) {
      current.bodyText = current.bodyLines.join('\n').trim();
      current.bodyLength = countTextCharacters(current.bodyText);
      current.endLine = endLine;
      sections.push(current);
      current = null;
    }
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const lineNumber = baseLine + index;
    const trimmed = line.trim();

    if (fence) {
      const close = new RegExp(`^ {0,3}${fence[0]}{${fence[1]},}\\s*$`);
      if (close.test(line)) {
        fence = null;
      } else if (current) {
        current.bodyLines.push('');
      }
      continue;
    }
    if (/^\s*<!--/.test(line) && !/-->\s*$/.test(line)) inHtmlComment = true;
    if (inHtmlComment) {
      if (/-->\s*$/.test(line)) inHtmlComment = false;
      continue;
    }

    const fenceMatch = FENCE_PATTERN.exec(line);
    if (fenceMatch) {
      fence = [fenceMatch[1][0], fenceMatch[1].length];
      continue;
    }
    if (trimmed.startsWith('<!--') && trimmed.endsWith('-->')) continue;

    const headingMatch = HEADING_PATTERN.exec(line) || HTML_HEADING_PATTERN.exec(line);
    if (headingMatch) {
      flush(lineNumber - 1);
      current = {
        level: Number(headingMatch[1]),
        title: cleanHeading(headingMatch[2]),
        line: lineNumber,
        bodyLines: [],
      };
      pendingSetext = false;
      continue;
    }

    if (pendingSetext && SETEXT_PATTERN.test(line) && current) {
      current.level = trimmed.startsWith('=') ? 1 : 2;
      pendingSetext = false;
      continue;
    }
    pendingSetext = false;

    if (current) {
      current.bodyLines.push(trimmed.length === 0 ? '' : stripInlineMarkdown(trimmed));
    }
  }
  flush(baseLine + lines.length - 1);
  return sections.map(({ level, title, line, bodyText, bodyLength, endLine }) => ({
    level,
    title,
    line,
    endLine,
    bodyLength,
    bodyText,
  }));
}

export function countTextCharacters(text) {
  return [...(text || '').replace(/\s+/g, '')].length;
}

export function extractTagClues(text, explicitTags = []) {
  const clues = new Set(explicitTags.filter((tag) => typeof tag === 'string' && tag.trim().length > 0));
  for (const rule of CLUE_RULES) {
    if (rule.pattern.test(text)) clues.add(rule.tag);
  }
  const tokens = text.match(TOKEN_PATTERN) || [];
  const frequencies = new Map();
  for (const token of tokens) {
    const normalized = token.toLowerCase();
    if (normalized.length < 2 || /^\d+$/.test(normalized)) continue;
    frequencies.set(normalized, (frequencies.get(normalized) || 0) + 1);
  }
  const highFrequency = [...frequencies.entries()]
    .filter(([, count]) => count >= 3)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hans-CN'))
    .slice(0, 8)
    .map(([token]) => token);
  for (const token of highFrequency) clues.add(token);
  return [...clues].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
}

function deriveTitle(frontmatter, sections, lines, filename) {
  const fmTitle = typeof frontmatter?.title === 'string' ? cleanHeading(frontmatter.title) : '';
  if (fmTitle) return { title: fmTitle, line: 1, source: 'frontmatter' };

  const heading = sections.find((section) => section.title.length > 0);
  if (heading) return { title: heading.title, line: heading.line, source: 'heading' };

  const firstParagraph = lines.find((line) => {
    const text = cleanHeading(line);
    return text.length > 0 && !/^(---|\.\.\.|<!--)/.test(text);
  });
  if (firstParagraph) {
    const cleaned = cleanHeading(firstParagraph);
    return { title: cleaned.slice(0, 120), line: 1, source: 'paragraph' };
  }

  throw new ParseError(ParseErrorCode.MISSING_TITLE, 'Document has no usable title', {
    details: { filename },
  });
}

/**
 * Parses a single UTF-8 Markdown buffer into a structured document candidate.
 * Throws ParseError for encoding, frontmatter, empty body or missing title.
 */
export function parseMarkdownBuffer(buffer, { sourcePath = '', filename = '', encoding: _encoding } = {}) {
  const { text, bom, lineEndings } = decodeUtf8(buffer, sourcePath);
  const lines = splitLines(text);
  const frontmatterResult = parseFrontmatter(lines, sourcePath);
  const contentLines = frontmatterResult ? frontmatterResult.lines : lines;
  const baseLine = frontmatterResult ? frontmatterResult.bodyStartLine : 1;
  const frontmatter = frontmatterResult ? frontmatterResult.frontmatter : {};

  const allProse = lines.map((line) => stripInlineMarkdown(line)).join('\n');
  const bodyLength = countTextCharacters(contentLines.map((line) => stripInlineMarkdown(line)).join('\n'));
  if (bodyLength === 0) {
    throw new ParseError(ParseErrorCode.EMPTY_BODY, 'Document body contains no text', { filePath: sourcePath });
  }

  const sections = extractSections(contentLines, baseLine);
  const { title, line: titleLine, source: titleSource } = deriveTitle(frontmatter, sections, contentLines, filename);
  const explicitTags = [
    ...normalizeMetadataList(frontmatter.tags),
    ...normalizeMetadataList(frontmatter.tag),
    ...normalizeMetadataList(frontmatter.keywords),
  ];
  const tagClues = extractTagClues(allProse, explicitTags);

  return {
    sourcePath,
    filename,
    title,
    titleLine,
    titleSource,
    slug: normalizeSlug(filename || title),
    encoding: bom === 'UTF-8 with BOM' ? 'UTF-8 with BOM' : 'UTF-8',
    bom,
    lineEndings,
    byteSize: buffer.length,
    bodyLength,
    sections,
    tags: explicitTags,
    tagClues,
    frontmatter: Object.keys(frontmatter).length > 0 ? frontmatter : null,
    sha256: createHash('sha256').update(buffer).digest('hex'),
  };
}

/**
 * Wraps per-file parsing in a Result-like object so callers can record
 * structured failures without interrupting the overall index build.
 */
export function safeParseMarkdownBuffer(buffer, context) {
  try {
    return { ok: true, document: parseMarkdownBuffer(buffer, context), error: null };
  } catch (error) {
    return { ok: false, document: null, error: normalizeParseError(error, context?.sourcePath ?? '') };
  }
}
