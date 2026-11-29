// One list of what a restaurant says about allergies, combined from the two places it's collected:
//   - the automatic menu pipeline (menu.allergyStatement, and Gemini's menu.analysis.allergySummary)
//   - the site crawler (allergyInfo.statements: exact quotes checked against the page; shown unless
//     an admin rejected them, and marked "reviewed" once an admin approved them)
// Used by the restaurant panel and the menu panel so both show the same thing.

// Raw-food warnings ("consuming raw or undercooked meats…") are food-safety advisories, not allergy
// statements. A line that also mentions allergies is kept.
const ADVISORY = /\b(?:raw or undercooked|undercooked|consuming raw|food[\s-]?borne illness|hazardous to your health|may increase your risk)\b/i;
const ALLERGY_WORDS = /allerg|gluten|celiac|coeliac|peanut|tree[\s-]?nut|nut[\s-]free|dairy|lactose|shellfish|\bsoy\b|sesame|cross[\s-]?contact|vegan/i;
export const isFoodSafetyAdvisory = (text) => typeof text === 'string' && ADVISORY.test(text) && !ALLERGY_WORDS.test(text);

const comparable = (text) => text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');

// Returns { summary, statements }:
//   summary:    Gemini's summary of the menu's allergy information, or ''
//   statements: [{ key, text, category, allergen, sourceUrl, reviewed, origin: 'menu' | 'website' }]
// The same wording found by both sources (or one quote containing the other) is listed once.
export function combineAllergyStatements(menu, websiteInfo) {
  const summary = typeof menu?.analysis?.allergySummary === 'string' ? menu.analysis.allergySummary.trim() : '';
  const candidates = [];
  if (typeof menu?.allergyStatement === 'string' && menu.allergyStatement.trim()) {
    candidates.push({
      key: 'menu', text: menu.allergyStatement.trim(), category: null, allergen: 'general',
      sourceUrl: menu.menuUrl ?? menu.websiteUrl ?? null, reviewed: false, origin: 'menu',
    });
  }
  for (const s of websiteInfo?.statements ?? []) {
    if (typeof s.statement !== 'string' || !s.statement.trim()) continue;
    candidates.push({
      key: `website-${s.statementId}`, text: s.statement.trim(), category: s.category ?? null, allergen: s.allergen ?? 'general',
      sourceUrl: s.sourceUrl ?? null, reviewed: s.reviewStatus === 'approved', origin: 'website',
    });
  }
  // Reviewed quotes first, so when two say the same thing the reviewed one is kept.
  candidates.sort((a, b) => Number(b.reviewed) - Number(a.reviewed));
  const statements = [];
  for (const candidate of candidates) {
    if (isFoodSafetyAdvisory(candidate.text)) continue;
    const text = comparable(candidate.text);
    if (!text) continue;
    if (statements.some((kept) => { const other = comparable(kept.text); return other.includes(text) || text.includes(other); })) continue;
    statements.push(candidate);
  }
  return { summary, statements };
}
