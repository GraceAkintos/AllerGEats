// The site crawler's public allergy info and re-checking saved items. Fake database only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { publicAllergyInfo } = require('../crawl-routes');
const store = require('../crawler/store');
const { createFakeDb } = require('./helpers');

const restaurantRow = { restaurant_id: 9, name: 'Green Bowl', google_place_id: 'place9', website_url: 'https://greenbowl.example' };

test('public allergy info: the quoted statements only, without crawl or review details', async () => {
  const db = createFakeDb([
    [/FROM restaurants r/, [[restaurantRow]]],
    [/SELECT \* FROM restaurant_crawl/, [[{ status: 'succeeded', last_success_at: new Date('2026-11-01') }]]],
    [/FROM crawl_statement s/, [[{
      statement_id: 4, allergen_key: 'gluten', category: 'shared_equipment', statement: 'Our fryer is shared with breaded items.',
      scope: 'restaurant', detected_by: 'ai', review_status: 'pending', source_url: 'https://greenbowl.example/allergens',
    }]]],
    [/AS n/, [[{ n: 1 }]]],
  ]);
  const info = await publicAllergyInfo(db, 'place9');
  assert.match(db.find(/FROM crawl_statement s/).sql, /review_status <> 'rejected'/);
  assert.equal(info.statements.length, 1);
  assert.equal(info.statements[0].statement, 'Our fryer is shared with breaded items.');
  assert.equal(info.statements[0].sourceUrl, 'https://greenbowl.example/allergens');
  assert.equal(info.items, undefined, 'menu-item findings are not sent');
  assert.equal(info.pendingReview, undefined);
  assert.deepEqual(info.checkedAt, new Date('2026-11-01'));
});

test('an unknown restaurant has no allergy info', async () => {
  assert.equal(await publicAllergyInfo(createFakeDb(), 'nope'), null);
});

test('re-checking saved items only adds allergens an item has not been checked for', async () => {
  const db = createFakeDb([
    [/FROM crawl_menu_item i LEFT JOIN/, [[
      { item_id: 1, restaurant_id: 9, name: 'Shrimp Tacos', description: 'flour tortillas, cotija', ingredients: '', dietary_labels: '', allergen_note: null, done: 'nuts' },
    ]]],
  ]);
  const result = await store.reclassifySavedItems(db);
  const rows = db.find(/INSERT IGNORE INTO crawl_item_allergen/).params[0];
  assert.deepEqual(rows.map((r) => r[2]).sort(), ['gluten', 'lactose', 'shellfish', 'vegan']);
  assert.deepEqual(Object.fromEntries(rows.map((r) => [r[2], r[3]])), { gluten: 'contains', lactose: 'contains', shellfish: 'contains', vegan: 'contains' });
  assert.equal(result.added, 4);
});
