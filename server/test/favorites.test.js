const test = require('node:test');
const assert = require('node:assert/strict');
const { createFavoritesRouter, sanitizeFavorite, MAX_FAVORITES } = require('../favorites');
const { createFakeDb, startApp, SESSION_COOKIE } = require('./helpers');

const place = { id: 'ChIJabc_123-xyz', name: 'Green Bowl', cuisine: 'Salads', price: '$$', rating: 4.5, reviewCount: 120, address: '1 Main St', lat: 40.1, lng: -75.2 };

test.describe('sanitizeFavorite', () => {
  test('keeps the fields the Favorites page needs', () => {
    const favorite = sanitizeFavorite({ ...place, savedAt: 1000, extra: 'dropped' }, 5000);
    assert.deepEqual(favorite, { ...place, verification: null, savedAt: 1000 });
  });

  test('rejects places without a valid id or name', () => {
    assert.equal(sanitizeFavorite(null), null);
    assert.equal(sanitizeFavorite({ ...place, id: 'bad id/../' }), null);
    assert.equal(sanitizeFavorite({ ...place, name: '   ' }), null);
  });

  test('drops out-of-range or oversized values', () => {
    const favorite = sanitizeFavorite({ ...place, rating: 9, lat: 500, name: 'x'.repeat(500), verification: { notes: 'y'.repeat(5000) }, savedAt: Date.now() + 1e9 }, 5000);
    assert.equal(favorite.rating, null);
    assert.equal(favorite.lat, null);
    assert.equal(favorite.name.length, 200);
    assert.equal(favorite.verification, null);
    assert.equal(favorite.savedAt, 5000, 'a future savedAt is replaced with now');
  });
});

async function setup({ loggedIn = true, total = 0, existing = 0 } = {}) {
  const db = createFakeDb([
    [/JOIN auth_sessions/, () => [loggedIn ? [{ user_id: 7 }] : []]],
    [/COUNT\(\*\) AS total/, [[{ total, existing }]]],
    [/SELECT snapshot FROM user_favorites/, [[{ snapshot: { ...place, savedAt: 1 } }, { snapshot: JSON.stringify({ ...place, id: 'other', savedAt: 0 }) }]]],
  ]);
  const app = await startApp(a => a.use('/api/favorites', createFavoritesRouter(db)));
  return { db, ...app };
}

test('favorites require being logged in', async (t) => {
  const app = await setup({ loggedIn: false });
  t.after(app.close);
  assert.equal((await app.request('GET', '/api/favorites')).status, 401);
});

test('lists the account\'s favorites', async (t) => {
  const app = await setup();
  t.after(app.close);
  const res = await app.request('GET', '/api/favorites', undefined, { cookie: SESSION_COOKIE });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.favorites.map(f => f.id), [place.id, 'other']);
  assert.deepEqual(app.db.find(/SELECT snapshot/).params, [7], 'only reads the logged-in user\'s rows');
});

test('saves a favorite for the logged-in user', async (t) => {
  const app = await setup();
  t.after(app.close);
  const res = await app.request('PUT', `/api/favorites/${place.id}`, place, { cookie: SESSION_COOKIE });
  assert.equal(res.status, 200);
  const insert = app.db.find(/INSERT INTO user_favorites/);
  assert.equal(insert.params[0], 7);
  assert.equal(insert.params[1], place.id);
});

test('rejects a body that doesn\'t match the URL', async (t) => {
  const app = await setup();
  t.after(app.close);
  const res = await app.request('PUT', '/api/favorites/someOtherId', place, { cookie: SESSION_COOKIE });
  assert.equal(res.status, 400);
});

test(`stops at ${MAX_FAVORITES} favorites, but still allows updating one already saved`, async (t) => {
  const full = await setup({ total: MAX_FAVORITES });
  const blocked = await full.request('PUT', `/api/favorites/${place.id}`, place, { cookie: SESSION_COOKIE });
  await full.close();
  assert.equal(blocked.status, 409);

  const app = await setup({ total: MAX_FAVORITES, existing: 1 });
  t.after(app.close);
  assert.equal((await app.request('PUT', `/api/favorites/${place.id}`, place, { cookie: SESSION_COOKIE })).status, 200);
});

test('removes a favorite', async (t) => {
  const app = await setup();
  t.after(app.close);
  const res = await app.request('DELETE', `/api/favorites/${place.id}`, undefined, { cookie: SESSION_COOKIE });
  assert.equal(res.status, 204);
  assert.deepEqual(app.db.find(/DELETE FROM user_favorites/).params, [7, place.id]);
});

test('imports favorites saved in the browser, skipping invalid ones', async (t) => {
  const app = await setup();
  t.after(app.close);
  const res = await app.request('POST', '/api/favorites/import', { favorites: [place, { id: 'no name' }] }, { cookie: SESSION_COOKIE });
  assert.equal(res.status, 200);
  assert.equal(res.body.imported, 1);
  assert.ok(app.db.ran(/INSERT IGNORE INTO user_favorites/));

  const tooMany = await app.request('POST', '/api/favorites/import', { favorites: Array(21).fill(place) }, { cookie: SESSION_COOKIE });
  assert.equal(tooMany.status, 400);
});
