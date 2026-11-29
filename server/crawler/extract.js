// AI extraction for the site crawler, and the checks that keep the AI honest.
//
// The AI is Firecrawl's built-in JSON extraction, the same one the menu scraper uses (and its
// evidence prompt is reused). Everything it returns is checked against the page text before it is
// kept: an item whose name isn't on the page is dropped, a quote that isn't on the page is not
// evidence, and the status of each item is decided by the keyword rules wherever they apply.
//
// To use a different AI later, replace extractPage(): it only has to return { markdown, json }.
const firecrawl = require('./firecrawl');
const {
  menuExtraction, checkEvidence, backupEvidence, looseText, clip, evidenceScope, CATEGORY_WORDS,
} = require('../scripts/scrapeMenus');
const { ALLERGEN_RULES, classifyItem, namesAllergen, mentionsAllergen, makesFreeClaim } = require('./allergenRules');

// Bump when the prompt, schema or checks change: pages are then extracted again even if unchanged.
// (2: all five app allergens instead of tree nuts only.)
const EXTRACTION_VERSION = 'site-crawler-2';
const MAX_ITEMS = 250;
const ITEM_ALLERGENS = Object.keys(ALLERGEN_RULES); // nuts, gluten, lactose, shellfish, vegan

const ITEMS_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      section: { type: 'string', description: 'The menu heading the item is under, e.g. "Starters". Empty if none.' },
      name: { type: 'string', description: 'The dish or drink name exactly as written.' },
      description: { type: 'string', description: 'The description exactly as written. Empty if none.' },
      ingredients: {
        type: 'array',
        items: { type: 'string' },
        description: 'Ingredients the page lists for this item, each exactly as written. Empty if the page lists none.',
      },
      price: { type: 'string', description: 'The price as printed, e.g. "$12" or "9.50 / 13". Empty if none.' },
      dietaryLabels: {
        type: 'array',
        items: { type: 'string' },
        description: 'Only labels printed next to this item, like "GF", "V", "Vegan", "Spicy". Empty if none.',
      },
      allergenNote: {
        type: 'string',
        description: 'Allergen wording or allergen codes printed with this item, exactly as written (e.g. "Contains: milk, tree nuts" or "N"). Empty if none.',
      },
      allergens: {
        type: 'array',
        description: 'One entry per allergen below that this item contains, may contain, or is explicitly free of. Leave empty when the page gives no reason either way.',
        items: {
          type: 'object',
          properties: {
            allergen: { type: 'string', enum: ITEM_ALLERGENS },
            status: { type: 'string', enum: ['contains', 'explicit_free_claim', 'possible'] },
            quote: { type: 'string', description: 'The exact words on the page that support the status, copied word for word. Empty only for "possible".' },
            reason: { type: 'string', description: 'For "possible": a few words on why it needs checking.' },
          },
          required: ['allergen', 'status'],
        },
      },
    },
    required: ['name'],
  },
};

const ITEM_RULES = [
  'For each menu item also give:',
  '- ingredients: only ingredients the page lists for that item. Never add ingredients from your own knowledge of the dish.',
  '- price, and allergenNote (allergen wording or codes printed with the item), exactly as written.',
  '- allergens: for each of the allergens below, an entry only when one of these applies:',
  '    contains: the page\'s own words for this item name the allergen (in its name, description, ingredients, or an allergen '
    + 'note or chart; a code counts only if the page defines the code). Quote those words.',
  '    explicit_free_claim: the page explicitly says this item is free of the allergen. Quote those words. The allergen simply '
    + 'not being mentioned is never a free claim.',
  '    possible: the page does not say, but this kind of food often contains the allergen. Give the reason. This is your '
    + 'inference and will be labelled as such.',
  '  Give no entry when none applies. Never mark an item as free of an allergen, or as safe, by inference.',
  'Allergens for menu items:',
  ...Object.values(ALLERGEN_RULES).map((rule) => `- ${rule.promptGuide}`),
  'Keep each item under its menu section, and keep an ingredient or allergen statement with the item it is printed with.',
];

// What Firecrawl is asked for. `allergenIds` are the ids from our allergens table, which the
// page-level allergy statements are filed under (as in the menu scraper).
function buildExtraction(allergenIds) {
  const base = menuExtraction(allergenIds);
  return {
    allergens: base.allergens,
    schema: {
      type: 'object',
      properties: { allergyEvidence: base.menu.schema.properties.allergyEvidence, items: ITEMS_SCHEMA },
      required: ['items', 'allergyEvidence'],
    },
    prompt: `${base.menu.prompt}\n\n${ITEM_RULES.join('\n')}`,
  };
}

// Reads one page (HTML or PDF) with Firecrawl and extracts from it: { markdown, json, credits }.
// `credits` is what Firecrawl says it charged, or the usual 5 for a page with JSON extraction.
async function extractPage(url, extraction) {
  const data = await firecrawl.scrape({
    url,
    formats: ['markdown', { type: 'json', schema: extraction.schema, prompt: extraction.prompt }],
    onlyMainContent: true,
    timeout: 90000,
  });
  return { markdown: data.markdown ?? '', json: data.json ?? null, credits: data.metadata?.creditsUsed ?? 5, title: data.metadata?.title ?? null };
}

// Text reduced to its letters and digits, for checking that a quote is on the page whatever the
// spacing, punctuation, markdown or capitals around it.
const tight = (text) => looseText(text).normalize('NFKD').replace(/[^a-z0-9]+/g, '');
const onPage = (pageTight, text) => {
  const needle = tight(text);
  return needle.length > 0 && pageTight.includes(needle);
};

// Decides an item's status for one allergen from the keyword rules and the AI's (checked) claim.
// The rules read the item's own printed words; the AI may add a quote from elsewhere on the page
// (an allergen chart, a defined code) or an inference. Quotes not found on the page prove nothing.
function decideStatus(allergenKey, item, aiClaim, pageTight) {
  const byRule = classifyItem(allergenKey, item);
  const label = ALLERGEN_RULES[allergenKey].label;
  const finding = { allergen: allergenKey, ...byRule, detectedBy: byRule.status === 'unknown' ? 'none' : 'keyword_rule' };
  if (!aiClaim) return finding;

  const quote = clip(aiClaim.quote, 1000);
  const quoteIsReal = quote ? onPage(pageTight, quote) : false;
  const aiReason = clip(aiClaim.reason, 300);

  if (aiClaim.status === 'contains') {
    if (byRule.status === 'contains') return { ...finding, detectedBy: 'both' };
    const named = quoteIsReal ? namesAllergen(allergenKey, quote) : [];
    if (named.length > 0) {
      return { allergen: allergenKey, status: 'contains', terms: named, quote, basis: 'published', reason: 'matched to this item by AI', detectedBy: 'ai' };
    }
    if (quoteIsReal && mentionsAllergen(allergenKey, quote)) {
      return { allergen: allergenKey, status: 'possible', terms: [], quote, basis: 'published', reason: `the page's wording does not name ${label} specifically`, detectedBy: 'ai' };
    }
    if (byRule.status !== 'unknown') return finding;
    return {
      allergen: allergenKey, status: 'possible', terms: [], quote: null, basis: 'inferred', detectedBy: 'ai',
      reason: `AI flagged this item for ${label}, but its supporting quote ${quote ? 'is not on the page' : 'was missing'}`,
    };
  }
  if (aiClaim.status === 'explicit_free_claim') {
    // Never weaker than what the item's own words say; and a free claim needs real, explicit words.
    if (byRule.status !== 'unknown') return byRule.status === 'explicit_free_claim' ? { ...finding, detectedBy: 'both' } : finding;
    if (quoteIsReal && makesFreeClaim(allergenKey, quote)) {
      return { allergen: allergenKey, status: 'explicit_free_claim', terms: [], quote, basis: 'published', reason: 'matched to this item by AI', detectedBy: 'ai' };
    }
    return finding; // unknown: an unsupported "free" claim is discarded
  }
  if (aiClaim.status === 'possible') {
    if (byRule.status === 'unknown') {
      return { allergen: allergenKey, status: 'possible', terms: [], quote: quoteIsReal ? quote : null, basis: 'inferred', reason: aiReason ?? 'flagged by AI', detectedBy: 'ai' };
    }
    return byRule.status === 'possible' ? { ...finding, detectedBy: 'both' } : finding;
  }
  return finding;
}

// Checks one page's raw extraction against the page text. Returns
//   items:      [{ section, name, description, ingredients, price, labels, allergenNote, findings: [...] }]
//   statements: page-level allergy statements, or null when the extraction gave no usable list
//   dropped:    what was thrown away and why (for the report)
//   missed:     allergy-looking lines neither the AI nor the rules captured (for a person to check)
function checkExtraction(json, pageText, allergens) {
  const pageTight = tight(pageText);
  const dropped = [];
  const items = [];
  const seen = new Set();
  for (const raw of Array.isArray(json?.items) ? json.items : []) {
    const name = clip(raw?.name, 200);
    if (!name) continue;
    if (!onPage(pageTight, name)) {
      dropped.push({ what: `item "${name}"`, reason: 'name not found on the page' });
      continue;
    }
    const section = clip(raw.section, 150);
    const key = `${tight(section ?? '')}|${tight(name)}`;
    if (seen.has(key) || items.length >= MAX_ITEMS) continue;
    seen.add(key);

    // Anything the AI attached that the page doesn't say is removed rather than trusted.
    const kept = (value, max, what) => {
      const text = clip(value, max);
      if (text && !onPage(pageTight, text)) {
        dropped.push({ what: `${what} of "${name}"`, reason: 'not found on the page' });
        return null;
      }
      return text;
    };
    const item = {
      section: section && onPage(pageTight, section) ? section : null,
      name,
      description: kept(raw.description, 1000, 'description'),
      ingredients: (Array.isArray(raw.ingredients) ? raw.ingredients : [])
        .map((ingredient) => clip(ingredient, 100))
        .filter((ingredient) => {
          if (ingredient && !onPage(pageTight, ingredient)) dropped.push({ what: `ingredient "${ingredient}" of "${name}"`, reason: 'not found on the page' });
          return ingredient && onPage(pageTight, ingredient);
        }),
      price: clip(raw.price, 50),
      labels: clip((Array.isArray(raw.dietaryLabels) ? raw.dietaryLabels : []).filter((l) => typeof l === 'string').join(', '), 200),
      allergenNote: kept(raw.allergenNote, 500, 'allergen note'),
    };
    const claims = Array.isArray(raw.allergens) ? raw.allergens : [];
    item.findings = ITEM_ALLERGENS.map((allergenKey) => decideStatus(allergenKey, item, claims.find((c) => c?.allergen === allergenKey), pageTight));
    items.push(item);
  }

  const checked = checkEvidence(json?.allergyEvidence, pageText, allergens);
  for (const d of checked.dropped) dropped.push({ what: `statement "${d.statement.slice(0, 80)}"`, reason: d.reason });
  if (checked.evidence === null) return { items, statements: null, dropped, missed: [] };
  const fromRules = ruleStatements(pageText, checked.evidence, allergens);
  const statements = [
    ...checked.evidence.map((e) => ({ ...e, detectedBy: 'ai' })),
    ...fromRules.statements,
  ];
  return { items, statements, dropped, missed: fromRules.missed };
}

const ALLERGEN_IN_TEXT = [
  [/\bnuts?\b|peanut|almond|cashew|walnut|pecan|pistachio|hazelnut|macadamia/i, 'nuts'],
  [/gluten|celiac|coeliac|wheat/i, 'gluten'],
  [/dairy|lactose|\bmilk\b/i, 'lactose'],
  [/shellfish|shrimp|crab|lobster/i, 'shellfish'],
];

// "Some of our items contain nuts": a warning about the menu as a whole, not one dish.
const MENU_WIDE_WARNING = /\b(?:items?|products?|foods?|dishes|menu|kitchen|facility|we use)\b[^.]*\bcontains?\b[^.]*\b(?:nuts?|tree nuts?|peanuts?|allergens?|milk|dairy|wheat|gluten|soy|eggs?|shellfish|sesame)\b/i;

// Allergy statements found by wording alone, quoting the page line itself. Used for pages the AI
// didn't read, and for lines it skipped. Only warnings and "tell your server" lines are filed this
// way: a line that promises something (a dedicated fryer, a nut-free kitchen) is left for a person,
// in `missed`, rather than turned into a positive claim by a pattern.
function ruleStatements(pageText, alreadyFound, allergens) {
  // Markdown links and images are reduced to their words: an address with "allergens" in it is not
  // a statement about allergens.
  const readable = pageText.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  const backup = backupEvidence(readable, alreadyFound, allergens);
  const isQuestion = (line) => /\?\s*$/.test(line); // "Do you have gluten-free options?" is not a statement
  const statements = backup.added.filter((e) => !isQuestion(e.statement))
    .map((e) => ({ allergen: e.allergen, category: e.category, statement: e.statement, scope: e.scope, detectedBy: 'keyword_rule' }));
  const missed = [];
  for (const line of backup.missed) {
    let category = null;
    if (line.length <= 400 && !isQuestion(line) && !CATEGORY_WORDS.dedicated_preparation.test(line)) {
      if (CATEGORY_WORDS.shared_equipment.test(line)) category = 'shared_equipment';
      else if (CATEGORY_WORDS.cross_contact_warning.test(line)) category = 'cross_contact_warning';
      else if (CATEGORY_WORDS.cannot_accommodate.test(line)) category = 'cannot_accommodate';
      else if (MENU_WIDE_WARNING.test(line)) category = 'allergen_warning';
      else if (/allerg/i.test(line) && CATEGORY_WORDS.staff_procedure.test(line)) category = 'staff_procedure';
    }
    if (!category) { missed.push(line); continue; }
    const named = ALLERGEN_IN_TEXT.filter(([re, id]) => re.test(line) && allergens.includes(id)).map(([, id]) => id);
    statements.push({ allergen: named.length === 1 ? named[0] : 'general', category, statement: line, scope: evidenceScope('unspecified'), detectedBy: 'keyword_rule' });
  }
  return { statements, missed };
}

module.exports = { EXTRACTION_VERSION, ITEM_ALLERGENS, buildExtraction, extractPage, checkExtraction, ruleStatements, decideStatus, tight };
