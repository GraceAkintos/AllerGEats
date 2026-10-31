// The app's `nuts` preference includes peanuts and tree nuts. This is an
// exclusion check for scoring, not proof that a quote establishes accommodation.
// Keep partial claims in the evidence displayed to users.
const POSITIVE_CATEGORIES = new Set(['accommodation_available', 'dedicated_preparation']);

const SPECIFIC_NUT = /\b(?:peanuts?|groundnuts?|arachis|almonds?|cashews?|walnuts?|pecans?|pistachios?|hazelnuts?|filberts?|macadamias?|brazil\s+nuts?|pine\s+nuts?|pignoli|chestnuts?)\b/i;
const TREE_NUT = /\btree\s+nuts?\b/i;
const BOTH_GROUPS = /\b(?:tree\s+nuts?\s*(?:and|&|\/)\s*peanuts?|peanuts?\s*(?:and|&|\/)\s*tree\s+nuts?)\b/gi;

function isNarrowNutClaim(statement) {
  // Missing evidence cannot support a positive result either.
  if (typeof statement !== 'string' || !statement.trim()) return true;
  const normalized = statement.normalize('NFKC').replace(/[‐‑‒–—-]/g, ' ');
  // A collective reference to both groups is broad. Leave other mentions in
  // place so qualifications such as "except almonds" still flag the quote.
  const remaining = normalized.replace(BOTH_GROUPS, 'combined nut groups');
  return SPECIFIC_NUT.test(remaining) || TREE_NUT.test(remaining);
}

function isPartialNutEvidence(evidence) {
  const allergen = evidence?.allergen ?? evidence?.allergen_key;
  return allergen === 'nuts'
    && POSITIVE_CATEGORIES.has(evidence.category)
    && isNarrowNutClaim(evidence.statement);
}

module.exports = { isNarrowNutClaim, isPartialNutEvidence };
