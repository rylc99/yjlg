export {
  DEFAULT_TAXONOMY,
  DEFAULT_TAXONOMY_PATH,
  loadTaxonomy,
  normalizeTaxonomy,
  serializeTaxonomy,
} from './config.mjs';
export { normalizeTag, canonicalizeTag, normalizeTags } from './normalize.mjs';
export { classifyDocument, classifyCorpus } from './classify.mjs';
