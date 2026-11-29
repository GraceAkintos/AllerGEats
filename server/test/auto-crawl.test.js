// Automatic crawls when a user opens a restaurant (createAutoCrawler in crawl-routes.js). Nothing is crawled:
// the queue and the website lookup are stubbed.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAutoCrawler } = require('../crawl-routes');
const { createFakeDb } = require('./helpers');

const NOW = new Date('2026-11-28T12:00:00Z');
const daysAgo = (n) => new Date(NOW - n * 86400000);

function setup(row, options = {}) {
  const db = createFakeDb([[/FROM restaurants r LEFT JOIN restaurant_crawl/, () => [row ? [row] : []]]]);
  const queued = [];
  const noWebsite = [];
  const autoCrawl = createAutoCrawler(db, {
    enabled: true, dailyLimit: 2, now: () => NOW, log: () => {}, isQueued: () => false,
    resolve: async (placeId) => ({ restaurantId: 1, name: 'Freddy’s', placeId, website: 'https://freddys.example' }),
    enqueue: (restaurant) => { queued.push(restaurant.placeId); return true; },
    recordNoWebsite: async (placeId) => { noWebsite.push(placeId); },
    ...options,
  });
  return { autoCrawl, queued, noWebsite };
}

test('a restaurant that was never crawled is crawled when opened', async () => {
  const { autoCrawl, queued } = setup({ restaurant_id: 1, status: null, next_refresh_at: null });
  assert.deepEqual(await autoCrawl('placeF'), { checking: true, reason: 'started' });
  assert.deepEqual(queued, ['placeF']);
});

test('results are refreshed once they are 30 days old, not before', async () => {
  const fresh = setup({ restaurant_id: 1, status: 'succeeded', next_refresh_at: daysAgo(-5) }); // due in 5 days
  assert.equal((await fresh.autoCrawl('placeF')).reason, 'fresh');
  assert.deepEqual(fresh.queued, []);
  const due = setup({ restaurant_id: 1, status: 'succeeded', next_refresh_at: daysAgo(1) });
  assert.equal((await due.autoCrawl('placeF')).reason, 'started');
});

test('a crawl already running is not started again', async () => {
  const { autoCrawl, queued } = setup({ restaurant_id: 1, status: 'running', started_at: daysAgo(0.001), next_refresh_at: null });
  assert.deepEqual(await autoCrawl('placeF'), { checking: true, reason: 'running' });
  assert.deepEqual(queued, []);
});

test('the daily limit stops further crawls', async () => {
  const { autoCrawl, queued } = setup({ restaurant_id: 1, status: null, next_refresh_at: null });
  await autoCrawl('a');
  await autoCrawl('b');
  assert.equal((await autoCrawl('c')).reason, 'daily_limit');
  assert.deepEqual(queued, ['a', 'b']);
});

test('restaurants with no website are skipped and remembered', async () => {
  const known = setup({ restaurant_id: 1, menu_status: 'no_website', website_override: null, next_refresh_at: null });
  assert.equal((await known.autoCrawl('placeR')).reason, 'no_website');
  assert.deepEqual(known.queued, []);

  const lookup = setup({ restaurant_id: 1, next_refresh_at: null }, {
    resolve: async () => { throw Object.assign(new Error('No website'), { code: 'NO_WEBSITE' }); },
  });
  assert.equal((await lookup.autoCrawl('placeR')).reason, 'no_website');
  assert.deepEqual(lookup.noWebsite, ['placeR'], 'saved so Google is not asked again next time');
});

test('an admin-set website gets crawled even if Google has none', async () => {
  const { autoCrawl } = setup({ restaurant_id: 1, menu_status: 'no_website', website_override: 'https://the-riksha.square.site/', next_refresh_at: null });
  assert.equal((await autoCrawl('placeR')).reason, 'started');
});

test('restaurants outside our database, or with auto-crawl off, are never crawled', async () => {
  assert.equal((await setup(null).autoCrawl('unknown')).reason, 'not_saved');
  assert.equal((await setup({ restaurant_id: 1 }, { enabled: false }).autoCrawl('placeF')).reason, 'disabled');
});
