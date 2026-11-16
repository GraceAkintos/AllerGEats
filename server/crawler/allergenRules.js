// Keyword rules that classify a menu item for an allergen, with no AI involved.
//
// Each allergen is one entry in ALLERGEN_RULES; tree nuts is the only one for now. To add another
// (the crawler, database tables and API don't change): add an entry with the same fields.
//
// An item gets one of four statuses per allergen:
//   contains             the restaurant's own words name the allergen for this item
//   explicit_free_claim  the restaurant's own words say this item is free of it
//   possible             a food that often has it, or wording too vague to tell: needs checking
//   unknown              nothing either way. This never means safe.
const STATUSES = ['contains', 'explicit_free_claim', 'possible', 'unknown'];

const ALLERGEN_RULES = {
  tree_nuts: {
    label: 'tree nuts',
    // Words that name the allergen outright.
    explicit: [
      ['almond', /\b(?:almonds?|marcona|amandine|almondine)\b/i],
      ['cashew', /\bcashews?\b/i],
      ['walnut', /\bwalnuts?\b/i],
      ['pecan', /\bpecans?\b/i],
      ['pistachio', /\bpistachios?\b/i],
      ['hazelnut', /\b(?:hazelnuts?|filberts?)\b/i],
      ['brazil nut', /\bbrazil\s+nuts?\b/i],
      ['macadamia', /\bmacadamias?\b/i],
      ['pine nut', /\b(?:pine\s?nuts?|pignoli|pinoli)\b/i],
      ['chestnut', /\bchestnuts?\b/i],
      ['tree nut', /\btree[\s-]?nuts?\b/i],
    ],
    // Look-alikes that are not the allergen, removed before matching: water chestnuts are a
    // vegetable, and Walnut Street is an address.
    notTheAllergen: /\bwater\s+chestnuts?\b|\b(?:walnut|chestnut|almond|pecan|hazelnut)\s+(?:st\b\.?|street|ave\b\.?|avenue|blvd|road|rd\b\.?|grove|creek|lawn)/gi,
    // The allergen named as smoking wood rather than an ingredient: worth checking, not "contains".
    indirect: [/\b(?:pecan|almond|walnut)[\s-]?(?:wood[\s-]?)?smoked?\b|\bsmoked (?:over|with|on) (?:pecan|almond|walnut)(?: wood)?\b|\b(?:pecan|almond|walnut)[\s-]?wood\b/gi, 'named as smoking wood, which may not be an ingredient'],
    // Wording that points at the allergen without naming a tree nut ("candied nuts" may be peanuts).
    vague: [/\bnuts?\b|\bnutty\b/i, 'says "nuts" without naming which kind'],
    // Foods that are often made with it.
    oftenContains: [
      ['pesto', /\bpesto\b/i, 'pesto is usually made with pine nuts, sometimes walnuts or cashews'],
      ['romesco', /\bromesco\b/i, 'romesco is made with almonds or hazelnuts'],
      ['baklava', /\bbaklava\b/i, 'baklava is made with walnuts or pistachios'],
      ['praline', /\bpralines?\b/i, 'pralines are made with pecans or almonds'],
      ['marzipan', /\b(?:marzipan|frangipane|amaretti)\b/i, 'made from almonds'],
      ['nut liqueur or syrup', /\b(?:amaretto|orgeat|frangelico|nocello)\b/i, 'usually almond or hazelnut based'],
      ['nougat', /\b(?:nougat|torrone)\b/i, 'nougat usually contains almonds or other nuts'],
      ['gianduja', /\b(?:gianduja|nutella)\b/i, 'a hazelnut chocolate spread'],
      ['macaron', /\bmacarons?\b/i, 'macarons are made with almond flour'],
      ['granola', /\b(?:granola|muesli|trail mix)\b/i, 'often contains almonds or other nuts'],
      ['mole', /\bmole\b/i, 'mole sauce often contains almonds or other nuts'],
      ['korma', /\bkorma\b/i, 'korma sauce is usually made with cashews or almonds'],
      ['kung pao', /\bkung pao\b/i, 'usually made with peanuts or cashews'],
      ['dukkah', /\bdukkah\b/i, 'a hazelnut or pistachio spice blend'],
      ['mortadella', /\bmortadella\b/i, 'often studded with pistachios'],
      ['biscotti', /\bbiscotti\b/i, 'often made with almonds'],
      ['turtle', /\bturtle\b/i, '"turtle" desserts are made with pecans'],
      ['rocky road', /\brocky road\b/i, 'rocky road usually contains almonds or walnuts'],
      ['german chocolate', /\bgerman chocolate\b/i, 'German chocolate frosting is made with pecans'],
      ['waldorf', /\bwaldorf\b/i, 'Waldorf salad is made with walnuts'],
      ['carrot cake', /\bcarrot cake\b/i, 'carrot cake often contains walnuts or pecans'],
      ['banana bread', /\bbanana (?:nut )?bread\b/i, 'banana bread often contains walnuts'],
    ],
    // The restaurant saying the item is free of it. "Peanut-free" is not a tree nut claim.
    freeClaim: /\b(?:tree[\s-]?nuts?|nuts?)[\s-]free\b|\bfree (?:of|from) (?:all )?(?:tree[\s-]?)?nuts\b|\b(?:contains?|made with|with) no (?:tree[\s-]?)?nuts\b|\bno (?:tree[\s-]?)?nuts\b|\bwithout (?:tree[\s-]?)?nuts\b/gi,
    // What the AI is told about this allergen (see extract.js).
    promptGuide: 'tree_nuts: almonds, cashews, walnuts, pecans, pistachios, hazelnuts, Brazil nuts, macadamia nuts, chestnuts and pine nuts. '
      + 'Peanuts and coconut are not tree nuts. Foods that often contain them: pesto, romesco, baklava, pralines, marzipan, nougat, '
      + 'macarons, granola, mole, korma, nut-based toppings, sauces and desserts.',
  },
};

// "Ask for no nuts" or "nut-free on request" describes a change to the dish, not the dish.
const ON_REQUEST = /\b(?:ask|request|requested|option|options|optional|available|can be (?:made|prepared|served|ordered)|substitut\w*|upon|make it|hold the)\b/i;

const clipQuote = (text) => (text.length > 300 ? `${text.slice(0, 297)}…` : text);

// Classifies one menu item for one allergen from the words printed with it.
//   item: { name, description, ingredients, allergenNote, labels } (strings; ingredients may be a list)
// Returns { status, terms, quote, basis, reason }:
//   basis 'published' = the status rests on the restaurant's own words (quote says which),
//         'inferred'  = a conclusion drawn from what kind of food it is,
//         'none'      = unknown.
function classifyItem(allergenKey, item) {
  const rule = ALLERGEN_RULES[allergenKey];
  if (!rule) throw new Error(`No rules for allergen "${allergenKey}"`);
  const fields = [item.name, item.description, [].concat(item.ingredients ?? []).join(', '), item.allergenNote, item.labels]
    .filter((field) => typeof field === 'string' && field.trim());
  const full = fields.join(' — ');
  const text = full.replace(rule.notTheAllergen, ' ');
  // The field (name, description, …) that a match came from, as the supporting quote.
  const quoteFor = (re) => clipQuote(fields.find((field) => new RegExp(re.source, 'i').test(field.replace(rule.notTheAllergen, ' '))) ?? full);

  const claims = text.match(rule.freeClaim) ?? [];
  const withoutClaims = text.replace(rule.freeClaim, ' ');
  const [indirectRe, indirectReason] = rule.indirect;
  const indirect = withoutClaims.match(indirectRe) ?? [];
  const direct = withoutClaims.replace(indirectRe, ' ');

  const named = rule.explicit.filter(([, re]) => re.test(direct));
  if (named.length > 0) {
    return {
      status: 'contains', terms: named.map(([term]) => term), quote: quoteFor(named[0][1]), basis: 'published',
      reason: claims.length > 0 ? `also says "${claims[0]}", so check which applies` : null,
    };
  }
  if (claims.length > 0) {
    if (ON_REQUEST.test(text)) {
      return { status: 'possible', terms: claims, quote: quoteFor(rule.freeClaim), basis: 'published', reason: `"${claims[0]}" is offered as a change, so the standard dish may contain ${rule.label}` };
    }
    return { status: 'explicit_free_claim', terms: claims, quote: quoteFor(rule.freeClaim), basis: 'published', reason: null };
  }
  if (indirect.length > 0) {
    return { status: 'possible', terms: indirect, quote: quoteFor(indirectRe), basis: 'published', reason: indirectReason };
  }
  const [vagueRe, vagueReason] = rule.vague;
  if (vagueRe.test(direct)) {
    return { status: 'possible', terms: [direct.match(vagueRe)[0].toLowerCase()], quote: quoteFor(vagueRe), basis: 'published', reason: vagueReason };
  }
  const often = rule.oftenContains.filter(([, re]) => re.test(direct));
  if (often.length > 0) {
    return { status: 'possible', terms: often.map(([term]) => term), quote: quoteFor(often[0][1]), basis: 'inferred', reason: often[0][2] };
  }
  return { status: 'unknown', terms: [], quote: null, basis: 'none', reason: null };
}

// Whether a quote names the allergen outright, or makes a free-of claim (used to check AI output).
const namesAllergen = (allergenKey, text) => {
  const rule = ALLERGEN_RULES[allergenKey];
  const cleaned = text.replace(rule.notTheAllergen, ' ').replace(rule.freeClaim, ' ');
  return rule.explicit.filter(([, re]) => re.test(cleaned)).map(([term]) => term);
};
const mentionsAllergen = (allergenKey, text) => namesAllergen(allergenKey, text).length > 0 || ALLERGEN_RULES[allergenKey].vague[0].test(text);
const makesFreeClaim = (allergenKey, text) => new RegExp(ALLERGEN_RULES[allergenKey].freeClaim.source, 'i').test(text);

// The status names the API reports: "contains_tree_nuts", "possible_tree_nuts", "explicit_free_claim", "unknown".
const statusName = (allergenKey, status) => (status === 'contains' || status === 'possible' ? `${status}_${allergenKey}` : status);

module.exports = { ALLERGEN_RULES, STATUSES, classifyItem, namesAllergen, mentionsAllergen, makesFreeClaim, statusName };
