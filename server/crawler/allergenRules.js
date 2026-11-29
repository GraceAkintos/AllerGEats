// Keyword rules that classify a menu item for an allergen, with no AI involved.
//
// One entry per allergen in ALLERGEN_RULES, keyed by the same ids as the allergens table and users'
// saved preferences (nuts, gluten, lactose, shellfish, vegan). To add another allergen, add an
// entry with the same fields (the crawler, database tables and API don't change).
//
// An item gets one of four statuses per allergen:
//   contains             the restaurant's own words name the allergen for this item
//   explicit_free_claim  the restaurant's own words say this item is free of it
//   possible             a food that often has it, or wording too vague to tell: needs checking
//   unknown              nothing either way. This never means safe.
// Every finding is saved as "pending" and only shown to users after an admin approves it.
const STATUSES = ['contains', 'explicit_free_claim', 'possible', 'unknown'];

const NEVER = /(?!)/g; // matches nothing: for rules that don't use a field

// Fills in the optional fields:
//   explicit        [[term, regex]]   words that name the allergen outright
//   notTheAllergen  regex (g)         look-alikes removed before matching ("water chestnut", "oat milk")
//   indirect        [[regex (g), why]] the allergen named in a way that doesn't say the item contains it
//   vague           [regex, why]      wording that points at the allergen without establishing it
//   oftenContains   [[term, regex, why]] foods that are usually made with it (an inference)
//   freeClaim       regex (g)         the restaurant saying the item is free of it
//   promptGuide     string            what the AI is told about this allergen (see extract.js)
const rule = (fields) => ({ notTheAllergen: NEVER, indirect: [], vague: [/(?!)/, ''], oftenContains: [], ...fields });

const TREE_NUTS = [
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
];

const ALLERGEN_RULES = {
  // The app's "Nuts" preference covers peanuts and tree nuts.
  nuts: rule({
    label: 'nuts',
    explicit: [
      ...TREE_NUTS,
      ['peanut', /\b(?:peanuts?|groundnuts?|arachis)\b/i],
      ['nuts', /\bnuts?\b/i],
    ],
    // Water chestnuts are a vegetable, and Walnut Street is an address.
    notTheAllergen: /\bwater\s+chestnuts?\b|\b(?:walnut|chestnut|almond|pecan|hazelnut)\s+(?:st\b\.?|street|ave\b\.?|avenue|blvd|road|rd\b\.?|grove|creek|lawn)|\bon walnut\b/gi,
    indirect: [
      // Named as smoking wood rather than an ingredient: worth checking, not "contains".
      [/\b(?:pecan|almond|walnut)[\s-]?(?:wood[\s-]?)?smoked?\b|\bsmoked (?:over|with|on) (?:pecan|almond|walnut)(?: wood)?\b|\b(?:pecan|almond|walnut)[\s-]?wood\b/gi, 'named as smoking wood, which may not be an ingredient'],
      // Free of one kind of nut only: says nothing about the other kind.
      [/\b(?:peanut|tree[\s-]?nut)[\s-]free\b/gi, 'free of only one kind of nut (peanuts or tree nuts), so the other kind isn\'t ruled out'],
    ],
    vague: [/\bnutty\b/i, 'says "nutty", which may describe flavor rather than nuts'],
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
      ['mole', /\bmole\b/i, 'mole sauce often contains peanuts, almonds or other nuts'],
      ['korma', /\bkorma\b/i, 'korma sauce is usually made with cashews or almonds'],
      ['kung pao', /\bkung pao\b/i, 'usually made with peanuts or cashews'],
      ['satay', /\bsatay\b/i, 'satay is usually served with peanut sauce'],
      ['pad thai', /\bpad thai\b/i, 'pad thai is usually topped with peanuts'],
      ['massaman', /\bmassaman\b/i, 'massaman curry usually contains peanuts'],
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
    // Free of all nuts. "Peanut-free" or "tree-nut-free" alone is only half of that, so it doesn't count.
    freeClaim: /(?<!tree[\s-]?)\bnuts?[\s-]free\b|\bpeanut[\s-](?:and|&|\/)[\s-]?tree[\s-]?nut[\s-]free\b|\bfree (?:of|from) (?:all )?nuts\b|\b(?:contains?|made with|with) no nuts\b|\bno nuts\b|\bwithout nuts\b/gi,
    promptGuide: 'nuts: peanuts and all tree nuts (almonds, cashews, walnuts, pecans, pistachios, hazelnuts, Brazil nuts, macadamia nuts, '
      + 'chestnuts, pine nuts). Coconut and nutmeg are not nuts. "Peanut-free" or "tree-nut-free" alone is not free of all nuts. '
      + 'Foods that often contain them: pesto, satay, pad thai, kung pao, mole, korma, baklava, pralines, marzipan, granola, nut-based desserts.',
  }),

  gluten: rule({
    label: 'gluten',
    explicit: [
      ['wheat', /\b(?:whole[\s-])?wheat\b/i],
      // "Gluten-friendly" or "gluten-sensitive" doesn't say the dish contains gluten (see vague).
      ['gluten', /\bgluten\b(?![\s-]+(?:free|friendly|sensitive|conscious|reduced|removed)\b)/i],
      ['barley', /\bbarley\b/i],
      ['rye', /\brye\b/i],
      ['malt', /\bmalt(?:ed)?\b/i],
      ['spelt', /\bspelt\b/i],
      ['semolina', /\bsemolina\b/i],
      ['durum', /\bdurum\b/i],
      ['farro', /\bfarro\b/i],
      ['bulgur', /\bbulgh?u?r\b/i],
      ['couscous', /\bcous\s?cous\b/i],
      ['seitan', /\bseitan\b/i],
      ['panko', /\bpanko\b/i],
      ['flour tortilla', /\bflour tortillas?\b/i],
    ],
    // Breads, noodles and flours made from gluten-free grains.
    notTheAllergen: /\b(?:rice|almond|corn|coconut|chickpea|cassava|tapioca|potato|buckwheat)\s+(?:flour|noodles?|pasta|bread|tortillas?|crust|wraps?)\b|\bcorn\s+tortillas?\b/gi,
    vague: [/\bflour\b|\bgluten[\s-]+(?:friendly|sensitive|conscious|reduced|removed)\b/i, 'wording that doesn\'t say which flour is used or that the dish is gluten-free'],
    oftenContains: [
      ['bread', /\b(?:breads?|brioche|baguettes?|sourdough|ciabatta|focaccia|toast|croutons?|breadcrumbs?|buns?|pita|naan|bagels?|croissants?|biscuits?|rolls?)\b/i, 'usually made with wheat flour'],
      ['pasta or noodles', /\b(?:pasta|spaghetti|linguine|fettuccine|penne|rigatoni|lasagna|ravioli|tortellini|gnocchi|macaroni|orzo|noodles?|ramen|udon|lo mein|chow mein)\b/i, 'usually made with wheat'],
      ['breaded or battered', /\b(?:breaded|battered|tempura|crusted|nuggets?|tenders?|schnitzel|katsu)\b/i, 'breading and batter are usually wheat-based'],
      ['pizza', /\b(?:pizzas?|calzones?|flatbreads?)\b/i, 'pizza dough is made with wheat'],
      ['baked goods', /\b(?:cakes?|cookies?|brownies?|pies?|pastr(?:y|ies)|muffins?|scones?|waffles?|pancakes?|crepes?|donuts?|doughnuts?|cheesecake|tarts?|cobbler)\b/i, 'baked goods are usually made with wheat flour'],
      ['sandwich or wrap', /\b(?:sandwich(?:es)?|burgers?|sliders?|hoagies?|wraps?|quesadillas?|burritos?|panini|po'? ?boys?)\b/i, 'usually served on bread, a bun or a flour tortilla'],
      ['soy sauce', /\b(?:soy sauce|teriyaki|hoisin|shoyu)\b/i, 'soy sauce is usually brewed with wheat'],
      ['beer', /\b(?:beers?|ales?|lagers?|stouts?|ipas?)\b/i, 'beer is brewed from barley or wheat'],
      ['gravy or roux', /\b(?:gravy|roux|b[ée]chamel)\b/i, 'usually thickened with flour'],
      ['dumplings', /\b(?:dumplings?|gyoza|potstickers?|wontons?|empanadas?|egg rolls?|samosas?)\b/i, 'wrappers are usually wheat-based'],
    ],
    // "GF" is the usual menu label for gluten-free. Wheat-free is not gluten-free (barley, rye).
    freeClaim: /\bgluten[\s-]free\b|\bGF\b|\bfree (?:of|from) gluten\b|\bno gluten\b|\bwithout gluten\b/gi,
    promptGuide: 'gluten: wheat (including spelt, durum, semolina, farro, bulgur, couscous, seitan), barley, rye and malt. '
      + '"Gluten-friendly" or "gluten-sensitive" is not gluten-free. Foods that often contain gluten: bread, buns, pasta, noodles, '
      + 'pizza, breaded or battered foods, baked goods, soy sauce, beer, gravy.',
  }),

  // The app's "Lactose" preference: milk and dairy.
  lactose: rule({
    label: 'dairy',
    explicit: [
      ['milk', /\b(?:milk|buttermilk|milkshakes?)\b/i],
      ['dairy', /\bdairy\b/i],
      ['cream', /\b(?:cream|creamer|cr[eè]me fra[iî]che|half[\s-]and[\s-]half)\b/i],
      ['butter', /\b(?:butter|buttered|buttery|ghee)\b/i],
      ['cheese', /\b(?:cheeses?|cheesy|cheesecake|mozzarella|parmesan|parmigiano|pecorino|cheddar|ricotta|mascarpone|feta|brie|gouda|burrata|provolone|gruy[eè]re|swiss|queso|cotija|paneer|gorgonzola|halloumi|manchego|asiago|monterey jack|pepper jack)\b/i],
      ['yogurt', /\b(?:yogh?urts?|labneh|kefir|tzatziki|raita)\b/i],
      ['whey or casein', /\b(?:whey|casein(?:ate)?|lactose)\b/i],
    ],
    // Plant milks and nut butters aren't dairy. Only the dairy-looking word is removed, so a claim
    // like "vegan" next to it still counts.
    notTheAllergen: /(?<=\b(?:oat|soy|almond|coconut|rice|cashew|hemp|pea|plant[\s-]based|vegan)\s+)(?:milk|cream|creamer|cheeses?|butter|yogh?urts?|ice cream)\b|\b(?:peanut|almond|cashew|apple|cocoa|cacao|shea|nut|sun|seed|sunflower)\s+butter\b|\bbutternut\b|\bbutter\s?(?:lettuce|beans?)\b|\bcream of tartar\b|\bcream soda\b|\bswiss chard\b/gi,
    vague: [/\bcreamy\b/i, 'says "creamy" without saying whether dairy is used'],
    oftenContains: [
      ['cream sauce', /\b(?:alfredo|carbonara|vodka sauce|b[ée]chamel|au gratin|gratin|scalloped|creamed)\b/i, 'usually made with cream, butter or cheese'],
      ['coffee drink', /\b(?:lattes?|cappuccinos?|mochas?|macchiatos?|frapp[eé]s?|flat white|chai)\b/i, 'usually made with milk'],
      ['dessert', /\b(?:gelato|custard|pudding|flan|panna cotta|tres leches|frozen custard|sundaes?|shakes?|malts?|concretes?|fudge|caramel|ganache|frosting|icing)\b/i, 'usually made with milk, cream or butter'],
      ['pizza', /\b(?:pizzas?|calzones?|stromboli)\b/i, 'pizza is usually topped with cheese'],
      ['cheese dish', /\b(?:quesadillas?|nachos|enchiladas?|lasagna|mac (?:and|&|n) |grilled cheese)\b/i, 'usually made with cheese'],
      ['soup', /\b(?:chowder|bisque)\b/i, 'usually made with cream or milk'],
      ['risotto or mash', /\b(?:risotto|mashed potatoes|mash)\b/i, 'usually finished with butter, cream or cheese'],
      ['dressing', /\b(?:ranch|caesar|blue cheese dressing)\b/i, 'usually made with dairy'],
      ['curry', /\b(?:tikka masala|korma|butter chicken|saag)\b/i, 'usually made with cream, butter, ghee or yogurt'],
      ['pastry', /\b(?:croissants?|brioche|biscuits?|scones?)\b/i, 'usually made with butter or milk'],
    ],
    freeClaim: /\b(?:dairy|lactose|milk)[\s-]free\b|\bnon[\s-]dairy\b|\bfree (?:of|from) (?:dairy|lactose|milk)\b|\bno (?:dairy|milk|lactose)\b|\bwithout (?:dairy|milk|lactose)\b/gi,
    promptGuide: 'lactose: milk and dairy (milk, cream, butter, ghee, cheese, yogurt, whey, casein, ice cream). Plant milks (oat, almond, soy, '
      + 'coconut) and peanut butter are not dairy. Foods that often contain dairy: cream sauces, coffee drinks, custard, gelato, '
      + 'cheesecake, pizza, quesadillas, chowder, mashed potatoes, ranch and Caesar dressing.',
  }),

  shellfish: rule({
    label: 'shellfish',
    explicit: [
      ['shrimp', /\b(?:shrimps?|prawns?|scampi)\b/i],
      ['crab', /\b(?:crabs?|crabmeat)\b/i],
      ['lobster', /\b(?:lobsters?|langoustines?|langostinos?)\b/i],
      ['crawfish', /\b(?:crawfish|crayfish|crawdads?)\b/i],
      ['scallop', /\bscallops?\b/i],
      ['clam', /\bclams?\b/i],
      ['mussel', /\bmussels?\b/i],
      ['oyster', /\boysters?\b/i],
      ['shellfish', /\bshell[\s-]?fish\b/i],
    ],
    notTheAllergen: /\b(?:oyster|lobster)\s+mushrooms?\b|\bcrab\s?apples?\b|\boyster\s+crackers?\b/gi,
    vague: [/\bseafood\b|\bfruits? de mer\b/i, 'says "seafood" without saying whether shellfish is included'],
    oftenContains: [
      ['squid or octopus', /\b(?:calamari|squid|octopus|cuttlefish)\b/i, 'a mollusk; some shellfish allergies include squid and octopus'],
      ['seafood stew', /\b(?:paella|gumbo|jambalaya|cioppino|bouillabaisse|[ée]touff[ée]e|seafood boil|low country boil)\b/i, 'usually made with shrimp or other shellfish'],
      ['imitation crab', /\b(?:surimi|kani|krab|imitation crab)\b/i, 'imitation crab is fish that may contain crab extract'],
      ['shrimp paste', /\b(?:pad thai|tom yum|curry paste|xo sauce|sambal|belacan)\b/i, 'often made with shrimp paste or dried shrimp'],
      ['ceviche', /\bceviche\b/i, 'ceviche often includes shrimp or other shellfish'],
    ],
    freeClaim: /\bshell[\s-]?fish[\s-]free\b|\bfree (?:of|from) shell[\s-]?fish\b|\bno shell[\s-]?fish\b|\bwithout shell[\s-]?fish\b/gi,
    promptGuide: 'shellfish: shrimp, prawns, crab, lobster, crawfish, scallops, clams, mussels and oysters (including oyster sauce). '
      + 'Fish is not shellfish. Squid and octopus are mollusks that some shellfish allergies include: mark them possible. '
      + 'Foods that often contain shellfish: paella, gumbo, jambalaya, cioppino, seafood stews, pad thai and curry pastes made with shrimp paste.',
  }),

  // For vegan, "contains" means an animal product, and the free claim is the restaurant calling the item vegan.
  vegan: rule({
    label: 'animal products',
    explicit: [
      ['meat or poultry', /\b(?:beef|steaks?|pork|bacon|ham|prosciutto|pancetta|salami|pepperoni|sausages?|chorizo|chicken|turkey|duck|lamb|veal|venison|bison|brisket|ribs?|carnitas|barbacoa|al pastor|meatballs?|meatloaf|hot dogs?|bratwurst|wings?|gyros?|lardons?|lard|bone broth)\b/i],
      ['fish or shellfish', /\b(?:fish|salmon|tuna|cod|halibut|tilapia|trout|mahi|anchov(?:y|ies)|sardines?|snapper|swordfish|catfish|eel|caviar|roe|shrimp|prawns?|crabs?|lobsters?|scallops?|clams?|mussels?|oysters?|calamari|squid|octopus)\b/i],
      ['dairy', /\b(?:milk|dairy|cheeses?|cheesy|butter|ghee|cream|yogh?urt|whey|casein|mozzarella|parmesan|cheddar|feta|ricotta|queso|paneer|ice cream)\b/i],
      ['egg', /\b(?:eggs?|egg yolks?|omelett?es?|frittata|mayo(?:nnaise)?|aioli|meringue|hollandaise)\b/i],
      ['honey', /\bhoney\b/i],
      ['gelatin', /\bgelatine?\b/i],
    ],
    // Plant-based versions of animal foods ("vegan cheese", "Impossible burger", "oat milk"): only the
    // animal-sounding word is removed, so "vegan" itself still counts as a claim.
    notTheAllergen: /(?<=\b(?:vegan|plant[\s-]based|impossible|beyond|meatless|faux|mock|tofu|cauliflower|jackfruit|mushroom|seitan|oat|soy|almond|coconut|rice|cashew)\s+(?:\w+\s+)?)(?:burgers?|patty|patties|sausages?|chicken|nuggets?|bacon|meat|meatballs?|wings?|cheeses?|butter|milk|cream|mayo(?:nnaise)?|aioli|ice cream|yogh?urts?|steak|chorizo|pepperoni)\b|\b(?:egg|dairy|milk|meat)[\s-]free\b|\b(?:peanut|almond|cashew|apple|cocoa|cacao|nut|sun|seed)\s+butter\b|\bbutternut\b|\bbutter\s?(?:lettuce|beans?)\b|\bcream of tartar\b|\b(?:oyster|lobster)\s+mushrooms?\b/gi,
    vague: [/\bvegetarian\b|\bveggie\b/i, '"vegetarian" can still include dairy, eggs or honey'],
    oftenContains: [
      ['caesar', /\bcaesar\b/i, 'Caesar dressing is made with anchovies, egg and parmesan'],
      ['pesto', /\bpesto\b/i, 'pesto is usually made with parmesan'],
      ['baked goods', /\b(?:cakes?|cookies?|brownies?|muffins?|scones?|waffles?|pancakes?|crepes?|pastr(?:y|ies)|croissants?|brioche|donuts?|doughnuts?|pies?)\b/i, 'usually made with eggs, butter or milk'],
      ['fried rice or noodles', /\b(?:fried rice|pad thai|lo mein|ramen)\b/i, 'usually made with egg, meat broth or fish sauce'],
      ['broth-based soup', /\b(?:pho|french onion|chowder|bisque|gumbo)\b/i, 'usually made with meat or seafood broth, or dairy'],
      ['refried beans', /\brefried beans\b/i, 'often cooked with lard'],
      ['worcestershire', /\bworcestershire\b/i, 'made with anchovies'],
      ['naan', /\bnaan\b/i, 'usually made with yogurt, milk or ghee'],
      ['gravy', /\bgravy\b/i, 'usually made from meat drippings or butter'],
    ],
    freeClaim: /\bvegan\b|\bplant[\s-]based\b/gi,
    promptGuide: 'vegan: any animal product, i.e. meat, poultry, fish, shellfish, dairy, eggs, honey or gelatin (also mayonnaise, aioli, '
      + 'butter, ghee, anchovies). Plant-based versions ("vegan cheese", "Impossible burger", "oat milk") are not animal products. '
      + 'Use contains when the page names an animal product for the item, and explicit_free_claim only when the page calls the item '
      + 'vegan or plant-based. "Vegetarian" is not vegan.',
  }),
};

// "Ask for no nuts" or "gluten-free on request" describes a change to the dish, not the dish.
const ON_REQUEST = /\b(?:ask|request|requested|option|options|optional|available|can be (?:made|prepared|served|ordered)|substitut\w*|upon|make it|hold the|sub)\b/i;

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
  let direct = text.replace(rule.freeClaim, ' ');
  // Indirect mentions are taken out before looking for the allergen's name, and remembered.
  const indirect = [];
  for (const [re, why] of rule.indirect) {
    const found = direct.match(re);
    if (found) indirect.push({ terms: found, re, why });
    direct = direct.replace(re, ' ');
  }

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
    const [first] = indirect;
    return { status: 'possible', terms: first.terms, quote: quoteFor(first.re), basis: 'published', reason: first.why };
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

module.exports = { ALLERGEN_RULES, STATUSES, classifyItem, namesAllergen, mentionsAllergen, makesFreeClaim };
