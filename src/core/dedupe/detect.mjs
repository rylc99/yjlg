import { DedupeErrorCode, ValidationErrorCode } from '../errors/index.mjs';
import { DEFAULT_TAXONOMY, normalizeTaxonomy } from '../taxonomy/config.mjs';
import { normalizeTitle, titleSimilarity } from './similarity.mjs';

function normalizeSha256(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value) ? value.toLowerCase() : null;
}

function issue(code, message, filePath, details = {}) {
  return { code, message, filePath, line: null, details };
}

/**
 * Detects exact duplicate documents (by SHA-256) and near-duplicate titles
 * (by normalized similarity above `dedupe.threshold`) among parsed records.
 *
 * Pure and deterministic: never deletes or modifies documents; returns pairs,
 * clusters, per-file issues and a summary for reporting.
 */
export function detectDuplicateCandidates(documents, taxonomy = DEFAULT_TAXONOMY) {
  const config = normalizeTaxonomy(taxonomy);
  const options = config.dedupe;
  const list = Array.isArray(documents) ? documents : [];
  const pairs = [];
  const byHash = new Map();
  const exactGroups = new Map();
  const perFile = new Map();
  const allIssues = [];
  const skipped = [];

  const addIssue = (filePath, error) => {
    const key = filePath || '';
    if (!perFile.has(key)) perFile.set(key, []);
    perFile.get(key).push(error);
    allIssues.push(error);
  };

  const eligible = [];
  for (const document of list) {
    const filePath = document?.sourcePath ?? document?.filePath ?? '';
    const title = typeof document?.title === 'string' ? document.title.trim() : '';
    const sha256 = normalizeSha256(document?.sha256);
    if (title.length < options.minTitleLength) {
      skipped.push({ filePath, reason: 'title_too_short', titleLength: title.length });
      continue;
    }
    const normalized = normalizeTitle(title, options);
    const record = {
      filePath,
      title,
      sha256,
      normalizedTitle: normalized.cleaned,
      tokens: normalized.tokens,
    };
    eligible.push(record);

    if (sha256) {
      if (byHash.has(sha256)) {
        const first = byHash.get(sha256);
        const pair = {
          kind: 'exact',
          code: DedupeErrorCode.DUPLICATE_EXACT,
          leftPath: first.filePath,
          rightPath: record.filePath,
          leftTitle: first.title,
          rightTitle: record.title,
          score: 1,
          sha256,
          reason: 'identical SHA-256 content digest',
        };
        pairs.push(pair);
        addIssue(record.filePath, issue(
          DedupeErrorCode.DUPLICATE_EXACT,
          `Exact duplicate of ${first.filePath} (sha256:${sha256.slice(0, 12)})`,
          record.filePath,
          { firstSeenIn: first.filePath, sha256 },
        ));
        if (!exactGroups.has(sha256)) exactGroups.set(sha256, [first.filePath]);
        exactGroups.get(sha256).push(record.filePath);
      } else {
        byHash.set(sha256, record);
      }
    }
  }

  // Detect exact normalized titles first so they are reported as exact title matches.
  const byNormalizedTitle = new Map();
  for (const record of eligible) {
    const key = record.normalizedTitle;
    if (!key) continue;
    if (byNormalizedTitle.has(key)) {
      const first = byNormalizedTitle.get(key);
      const pair = {
        kind: 'exact-title',
        code: ValidationErrorCode.DUPLICATE_TITLE,
        leftPath: first.filePath,
        rightPath: record.filePath,
        leftTitle: first.title,
        rightTitle: record.title,
        score: 1,
        sha256: null,
        reason: 'identical normalized title',
      };
      pairs.push(pair);
      addIssue(record.filePath, issue(
        ValidationErrorCode.DUPLICATE_TITLE,
        `Duplicate normalized title "${record.title}" (first seen in ${first.filePath})`,
        record.filePath,
        { firstSeenIn: first.filePath, normalizedTitle: key },
      ));
    } else {
      byNormalizedTitle.set(key, record);
    }
  }

  let comparisons = 0;
  let truncated = false;
  for (let i = 0; i < eligible.length; i += 1) {
    for (let j = i + 1; j < eligible.length; j += 1) {
      const left = eligible[i];
      const right = eligible[j];
      if (left.sha256 && right.sha256 && left.sha256 === right.sha256) continue;
      if (left.normalizedTitle && left.normalizedTitle === right.normalizedTitle) continue;
      comparisons += 1;
      if (pairs.length >= options.maxPairs) {
        truncated = true;
        break;
      }
      const score = titleSimilarity(left.title, right.title, options);
      if (score >= options.threshold && score < options.exactThreshold) {
        pairs.push({
          kind: 'near',
          code: DedupeErrorCode.DUPLICATE_CANDIDATE,
          leftPath: left.filePath,
          rightPath: right.filePath,
          leftTitle: left.title,
          rightTitle: right.title,
          score,
          sha256: null,
          reason: `title similarity ${score.toFixed(3)} >= ${options.threshold}`,
        });
        addIssue(right.filePath, issue(
          DedupeErrorCode.DUPLICATE_CANDIDATE,
          `Similar title "${right.title}" to ${left.filePath} (score ${score.toFixed(3)})`,
          right.filePath,
          { firstSeenIn: left.filePath, score, threshold: options.threshold },
        ));
      }
    }
    if (truncated) break;
  }

  // Union-find over pair members to expose review clusters.
  const parent = new Map();
  const find = (key) => {
    if (!parent.has(key)) parent.set(key, key);
    let root = key;
    while (parent.get(root) !== root) root = parent.get(root);
    let cursor = key;
    while (parent.get(cursor) !== root) {
      const next = parent.get(cursor);
      parent.set(cursor, root);
      cursor = next;
    }
    return root;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };
  for (const pair of pairs) union(pair.leftPath, pair.rightPath);
  const grouped = new Map();
  for (const key of parent.keys()) {
    const root = find(key);
    if (!grouped.has(root)) grouped.set(root, []);
    grouped.get(root).push(key);
  }
  const clusters = [...grouped.values()]
    .map((members) => [...new Set(members)].sort((a, b) => a.localeCompare(b, 'en')))
    .filter((members) => members.length > 1)
    .sort((a, b) => a[0].localeCompare(b[0], 'en'));

  const exactDuplicateGroups = [...exactGroups.entries()]
    .map(([sha256, paths]) => ({ sha256, paths }))
    .sort((a, b) => a.paths[0].localeCompare(b.paths[0], 'en'));

  return {
    threshold: options.threshold,
    exactThreshold: options.exactThreshold,
    comparedDocuments: eligible.length,
    comparisons,
    truncated,
    pairs,
    clusters,
    exactDuplicateGroups,
    skipped,
    perFile,
    issues: allIssues,
    counts: {
      exact: pairs.filter((pair) => pair.kind === 'exact').length,
      exactTitle: pairs.filter((pair) => pair.kind === 'exact-title').length,
      near: pairs.filter((pair) => pair.kind === 'near').length,
      total: pairs.length,
    },
  };
}
