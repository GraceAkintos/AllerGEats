// Which restaurant websites the menu pipeline will read. No network: Firecrawl and the fetcher are stubbed.
const test = require('node:test');
const assert = require('node:assert/strict');
const { collectRestaurantSources } = require('../menu-discovery');
const { ORDERING_SITES } = require('../scripts/scrapeMenus');

const MENU = ['## Appetizer', 'Egg Roll (2)', 'Crab Rangoon (6)', '## Fried Rice', 'Shrimp Fried Rice', 'Chicken Fried Rice',
  '## Lo Mein', 'Beef Lo Mein Noodle', 'Served with choice of Fried Rice or Steamed Rice', 'Sesame Chicken', 'Orange Chicken',
  'Cashew Chicken', 'Sweet & Sour Chicken', 'Hot & Sour Soup'].join('\n\n');
const stubs = { scrape: async () => ({ markdown: MENU, links: [] }), fetchPage: async () => null };

test('Square Online sites are read like any restaurant website', async () => {
  assert.equal(ORDERING_SITES.test('the-riksha.square.site'), false);
  const sources = await collectRestaurantSources('https://the-riksha.square.site/', null, stubs);
  assert.equal(sources.websiteUrl, 'https://the-riksha.square.site/');
  assert.match(sources.pages[0].markdown, /Crab Rangoon/);
});

test('delivery and ordering platforms are still never read', async () => {
  for (const site of ['https://www.doordash.com/store/403648', 'https://www.ubereats.com/store/riksha', 'https://order.toasttab.com/online/riksha']) {
    await assert.rejects(collectRestaurantSources(site, null, stubs), { code: 'MENU_UNAVAILABLE' }, site);
  }
});
