// Offline tests for the site crawler: no network, no database, no Firecrawl credits.
//   npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const links = require('../crawler/links');
const { parseRobots } = require('../crawler/fetcher');
const { classifyItem, statusName } = require('../crawler/allergenRules');
const { checkExtraction, ruleStatements } = require('../crawler/extract');

const SITE = 'example-restaurant.com';
const score = (url, text = '') => links.scoreLink({ url, text }, SITE);

test('URLs: tracking parameters and fragments are removed, duplicates share a key', () => {
  assert.equal(links.normalizeUrl('/menu/?utm_source=google#lunch', 'https://www.example-restaurant.com/'), 'https://www.example-restaurant.com/menu');
  assert.equal(links.normalizeUrl('mailto:hi@example.com', 'https://example-restaurant.com/'), null);
  assert.equal(links.urlKey('http://example-restaurant.com/Menu/'), links.urlKey('https://www.example-restaurant.com/menu'));
  assert.equal(links.urlKey('https://example-restaurant.com/index.html'), links.urlKey('https://example-restaurant.com/'));
  assert.notEqual(links.urlKey('https://example-restaurant.com/menu?page=2'), links.urlKey('https://example-restaurant.com/menu'));
});

test('links: allergy pages outrank menus, which outrank everything else', () => {
  const allergen = score('https://example-restaurant.com/allergen-menu', 'Allergen Guide');
  const menu = score('https://example-restaurant.com/menu', 'Menu');
  const drinks = score('https://example-restaurant.com/drink-menu', 'Cocktails');
  const faq = score('https://example-restaurant.com/faq', 'FAQ');
  assert.equal(allergen.type, 'allergen');
  assert.equal(menu.type, 'menu');
  assert.ok(allergen.score > menu.score && menu.score > drinks.score && menu.score > faq.score && faq.score > 0);
});

test('links: the words on the link count when the address says nothing', () => {
  const byText = score('https://example-restaurant.com/new-page-1', 'Allergy Information');
  assert.equal(byText.type, 'allergen');
  assert.ok(byText.score >= 100);
  assert.equal(score('https://example-restaurant.com/page-7', 'Our Offerings').type, 'menu');
  assert.equal(score('https://example-restaurant.com/page-9', 'Stuff').score, 0); // left for a look at its content
});

test('links: irrelevant sections, social media and assets are skipped', () => {
  for (const [url, text] of [
    ['https://example-restaurant.com/careers', 'Join our team'],
    ['https://example-restaurant.com/privacy-policy', 'Privacy'],
    ['https://example-restaurant.com/blog/2024/new-chef', 'Blog'],
    ['https://example-restaurant.com/gift-cards', 'Gift Cards'],
    ['https://www.facebook.com/examplerestaurant', 'Facebook'],
    ['https://example-restaurant.com/assets/site.css', ''],
    ['https://example-restaurant.com/blog/vegan-ingredients-we-love', 'Read more'],
    ['https://form.jotform.com/example/allergen-question', 'Allergen question form'],
    ['https://example-restaurant.com/cdn-cgi/l/email-protection', ''],
  ]) assert.ok(score(url, text).skip, `${url} should be skipped`);
  // ...but an allergy page isn't lost just because it sits under a skipped-looking word.
  assert.equal(score('https://example-restaurant.com/news/allergen-policy', 'Allergen policy').skip, undefined);
});

test('links: other sites only when they are clearly this restaurant\'s menu, and never ordering platforms', () => {
  const pdf = score('https://cdn.somehost.com/files/dinner-menu.pdf', 'Dinner Menu');
  assert.equal(pdf.external, true);
  assert.equal(pdf.format, 'pdf');
  assert.ok(pdf.score >= 35);
  assert.equal(score('https://partner-brewery.com/', 'Our friends').skip, 'external site');
  assert.equal(score('https://www.healthline.com/nutrition/types-of-diets', 'nutrition guide').skip, 'external site'); // someone else's article
  assert.equal(score('https://example-restaurant.popmenu.com/menus', 'View Menu').external, true);                  // the restaurant's page on a menu platform
  assert.match(score('https://www.toasttab.com/example-restaurant', 'Order / Menu').skip, /ordering platform/);
  assert.equal(score('https://order.example-restaurant.com/menu', 'Menu').external, false); // a subdomain is the same site
});

test('links: pulled from HTML with their text, including image alt text and embedded PDFs', () => {
  const html = `<html><head><base href="https://example-restaurant.com/"><script>var a = '<a href="/fake">x</a>';</script></head><body>
    <nav><a href="/menu"><img src="/img/logo.png" alt="Food Menu"></a> <a href='allergens.html' aria-label="Allergen information">Info</a>
    <a href="#top">Top</a><a href="tel:4175550100">Call</a></nav>
    <iframe src="/files/allergen-guide.pdf" title="Allergen guide"></iframe><img src="/img/menu-page-1.jpg" alt="Dinner menu"></body></html>`;
  const found = links.extractLinks(html, 'https://example-restaurant.com/about/');
  const urls = found.map((l) => `${l.kind} ${l.url}`);
  assert.ok(urls.includes('link https://example-restaurant.com/menu'));
  assert.ok(urls.includes('link https://example-restaurant.com/allergens.html'));
  assert.ok(urls.includes('embed https://example-restaurant.com/files/allergen-guide.pdf'));
  assert.ok(urls.includes('image https://example-restaurant.com/img/menu-page-1.jpg'));
  assert.ok(!urls.some((u) => u.includes('/fake') || u.includes('tel:')));
  assert.match(found.find((l) => l.url.endsWith('/menu')).text, /Food Menu/);
  assert.match(found.find((l) => l.url.endsWith('allergens.html')).text, /Allergen information/);
});

test('pages are judged by content: an allergy page with a meaningless address is still recognized', () => {
  const allergyPage = links.pageSignals({
    title: 'Good to know',
    text: 'Our kitchen handles tree nuts, peanuts, wheat and milk. Cross-contact is possible. Fried items share a fryer. '
      + 'Please tell your server about any food allergy. We cannot guarantee any item is allergen free. May contain traces of nuts.',
  }, 'other');
  assert.equal(allergyPage.type, 'allergen');
  assert.ok(allergyPage.priority > 0);
  const menuPage = links.pageSignals({ title: 'Eat', text: 'Starters\nWings $12\nNachos $10\nBurgers\nClassic burger $13.50\nSalads\nCaesar salad $9\nDesserts\nPie $6\nSides\nFries $4' }, 'other');
  assert.equal(menuPage.type, 'menu');
  const aboutPage = links.pageSignals({ title: 'Our story', text: 'We opened in 1998 on Commercial Street and have been family owned ever since. '.repeat(10) }, 'other');
  assert.equal(aboutPage.priority, 0);
});

test('robots.txt: disallowed paths are respected, the longest rule wins', () => {
  const allowed = parseRobots('User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin\nDisallow: /menu/private\nAllow: /admin/public\nDisallow: /*.json$');
  assert.equal(allowed('/menu'), true);
  assert.equal(allowed('/admin/settings'), false);
  assert.equal(allowed('/admin/public/menu.pdf'), true);
  assert.equal(allowed('/menu/private/vip'), false);
  assert.equal(allowed('/data/items.json'), false);
  assert.equal(parseRobots('')('/anything'), true);
});

// ---------- Tree nut rules ----------

const nut = (item) => classifyItem('tree_nuts', item);

test('tree nuts: named tree nuts are "contains", with the restaurant\'s words as the quote', () => {
  const salad = nut({ name: 'Harvest Salad', description: 'Mixed greens, apples, candied pecans, goat cheese' });
  assert.equal(salad.status, 'contains');
  assert.deepEqual(salad.terms, ['pecan']);
  assert.equal(salad.basis, 'published');
  assert.match(salad.quote, /candied pecans/);
  assert.equal(nut({ name: 'Almond Milk Latte' }).status, 'contains');
  assert.equal(nut({ name: 'Pasta', ingredients: ['basil', 'pine nuts', 'parmesan'] }).status, 'contains');
  assert.equal(nut({ name: 'Brownie', allergenNote: 'Contains: wheat, egg, tree nuts' }).status, 'contains');
  assert.equal(statusName('tree_nuts', 'contains'), 'contains_tree_nuts');
});

test('tree nuts: foods that often have them, and vague wording, are "possible", never "contains"', () => {
  const pesto = nut({ name: 'Pesto Chicken Sandwich', description: 'Grilled chicken, pesto, mozzarella' });
  assert.equal(pesto.status, 'possible');
  assert.equal(pesto.basis, 'inferred');
  const sundae = nut({ name: 'Sundae', description: 'Vanilla ice cream, hot fudge, chopped nuts' });
  assert.equal(sundae.status, 'possible');
  assert.equal(sundae.basis, 'published');
  assert.equal(nut({ name: 'Pulled Pork', description: 'Pecan-smoked for 12 hours' }).status, 'possible');
  assert.equal(statusName('tree_nuts', 'possible'), 'possible_tree_nuts');
});

test('tree nuts: no mention is "unknown", never a free claim', () => {
  for (const item of [
    { name: 'Cheeseburger', description: 'Beef patty, cheddar, lettuce, tomato' },
    { name: 'Peanut Noodles', description: 'Rice noodles, peanut sauce' },       // peanuts are not tree nuts
    { name: 'Coconut Curry', description: 'Butternut squash, nutmeg, coconut milk' },
    { name: 'Stir Fry', description: 'Chicken, water chestnuts, broccoli' },
    { name: 'The Walnut Street Burger', description: 'Named for Walnut Street' },
    { name: 'Glazed Doughnut' },
  ]) assert.equal(nut(item).status, 'unknown', item.name);
  assert.equal(statusName('tree_nuts', 'unknown'), 'unknown');
});

test('tree nuts: a free claim needs the restaurant to say so, and "on request" is not a claim about the dish', () => {
  const claim = nut({ name: 'Sunflower Pesto Bowl', description: 'Our nut-free pesto, quinoa, roasted vegetables' });
  assert.equal(claim.status, 'explicit_free_claim');
  assert.equal(claim.basis, 'published');
  assert.equal(nut({ name: 'Brownie Sundae', description: 'Ask for no nuts' }).status, 'possible');
  assert.equal(nut({ name: 'Granola Bowl', description: 'Peanut-free granola, yogurt' }).status, 'possible'); // peanut-free says nothing about tree nuts
  // Both a tree nut and a free claim: the safer reading wins.
  assert.equal(nut({ name: 'Cake', description: 'Nut-free sponge with almond frosting' }).status, 'contains');
});

// ---------- Checking AI output against the page ----------

const PAGE = `# Dinner Menu

## Starters
**Bruschetta** $9
Tomato, basil, balsamic on grilled bread

**Beet Salad** $11
Roasted beets, arugula, candied walnuts, goat cheese

## Mains
**Pesto Gnocchi** $16
House-made gnocchi, basil pesto, parmesan

**Grilled Salmon** $22
Lemon butter, asparagus

## Desserts
**Chocolate Torte (N)** $8
Flourless chocolate torte

N = contains tree nuts. Our fried items are cooked in a shared fryer.
Please inform your server of any food allergies. We cannot guarantee that any item is free of allergens.`;
const ALLERGENS = ['gluten', 'lactose', 'nuts', 'shellfish', 'vegan', 'general'];

test('AI output: invented items, ingredients and quotes are thrown out; real ones are kept with their status', () => {
  const ai = {
    allergyEvidence: [
      { allergen: 'general', category: 'shared_equipment', statement: 'Our fried items are cooked in a shared fryer.', scope: 'fried items' },
      { allergen: 'nuts', category: 'dedicated_preparation', statement: 'We have a dedicated nut-free kitchen.', scope: 'restaurant' }, // not on the page
    ],
    items: [
      { section: 'Starters', name: 'Bruschetta', description: 'Tomato, basil, balsamic on grilled bread', price: '$9',
        allergens: [{ allergen: 'tree_nuts', status: 'explicit_free_claim', quote: 'This dish is nut-free' }] },          // invented claim
      { section: 'Starters', name: 'Beet Salad', description: 'Roasted beets, arugula, candied walnuts, goat cheese', ingredients: ['beets', 'walnuts', 'honey'] },
      { section: 'Mains', name: 'Pesto Gnocchi', description: 'House-made gnocchi, basil pesto, parmesan',
        allergens: [{ allergen: 'tree_nuts', status: 'contains', quote: 'pesto made with pine nuts' }] },                 // invented quote
      { section: 'Mains', name: 'Grilled Salmon', description: 'Lemon butter, asparagus, toasted almonds' },              // invented description
      { section: 'Desserts', name: 'Chocolate Torte (N)', description: 'Flourless chocolate torte', allergenNote: 'N',
        allergens: [{ allergen: 'tree_nuts', status: 'contains', quote: 'N = contains tree nuts' }] },                    // code defined on the page
      { section: 'Desserts', name: 'Tiramisu', description: 'Classic' },                                                   // not on the page
    ],
  };
  const { items, statements, dropped } = checkExtraction(ai, PAGE, ALLERGENS);
  const byName = Object.fromEntries(items.map((i) => [i.name, i]));
  const status = (name) => byName[name].findings[0];

  assert.equal(byName.Tiramisu, undefined, 'an item that is not on the page is dropped');
  assert.equal(status('Bruschetta').status, 'unknown', 'a free claim the page never makes is discarded');
  assert.equal(status('Beet Salad').status, 'contains');
  assert.equal(status('Beet Salad').detectedBy, 'keyword_rule');
  assert.deepEqual(byName['Beet Salad'].ingredients, ['beets', 'walnuts'], 'an ingredient the page does not list is removed');
  assert.equal(status('Pesto Gnocchi').status, 'possible', 'a quote that is not on the page cannot make it "contains"');
  assert.equal(byName['Grilled Salmon'].description, null, 'a description the page does not have is removed');
  assert.equal(status('Grilled Salmon').status, 'unknown', 'so its invented almonds count for nothing');
  assert.equal(status('Chocolate Torte (N)').status, 'contains');
  assert.equal(status('Chocolate Torte (N)').detectedBy, 'ai');
  assert.equal(status('Chocolate Torte (N)').basis, 'published');

  assert.ok(statements.some((s) => s.category === 'shared_equipment' && s.detectedBy === 'ai'));
  assert.ok(!statements.some((s) => /dedicated nut-free kitchen/.test(s.statement)), 'a statement that is not on the page is dropped');
  assert.ok(statements.some((s) => /inform your server/.test(s.statement) && s.detectedBy === 'keyword_rule'), 'a warning the AI skipped is caught by wording');
  assert.ok(dropped.length >= 4);
});

test('keyword statements: warnings are filed, promises are left for a person', () => {
  const text = 'We use a dedicated fryer for our gluten-free fries.\nOur kitchen is not nut-free and cross-contact may occur.\nOpen daily 11 to 9.';
  const { statements, missed } = ruleStatements(text, [], ALLERGENS);
  assert.deepEqual(statements.map((s) => [s.allergen, s.category]), [['nuts', 'cross_contact_warning']]);
  assert.equal(missed.length, 1);
  assert.match(missed[0], /dedicated fryer/);
  // A warning about the whole menu is kept; a question is not a statement.
  const more = ruleStatements('ALLERGY WARNING: Some of our items contain nuts, egg, or raw ingredients.\nDo you have gluten-free options?', [], ALLERGENS);
  assert.deepEqual(more.statements.map((s) => [s.allergen, s.category]), [['nuts', 'allergen_warning']]);
});
