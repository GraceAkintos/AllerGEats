const test = require('node:test');
const assert = require('node:assert/strict');
const { createReviewsRouter } = require('../reviews');
const { createFakeDb, startApp, SESSION_COOKIE } = require('./helpers');

const review = { rating: 5, comment: 'Staff were careful about my nut allergy.', allergenId: 4 };

async function setup(user) {
  const db = createFakeDb([
    [/JOIN auth_sessions/, [[user]]],
    [/SELECT restaurant_id FROM restaurants/, [[{ restaurant_id: 1 }]]],
    [/SELECT allergen_id FROM allergens/, [[{ allergen_id: 4 }]]],
    [/WHERE ar.report_id = \?/, [[{ report_id: 1, user_id: 7, author: 'Ada Lovelace', rating: 5, comment: review.comment, created_at: new Date(), allergen_id: 4, allergen: 'Nuts' }]]],
  ]);
  const app = await startApp(a => a.use('/api/restaurants', createReviewsRouter(db, { origin: 'http://localhost:3000' })));
  return { db, ...app };
}

test('unverified accounts cannot post reviews', async (t) => {
  const app = await setup({ user_id: 7, email_verified_at: null });
  t.after(app.close);
  const res = await app.request('POST', '/api/restaurants/place1/reviews', review, { cookie: SESSION_COOKIE });
  assert.equal(res.status, 403);
  assert.equal(res.body.code, 'EMAIL_UNVERIFIED');
  assert.equal(app.db.ran(/INSERT INTO allergen_report/), false);
});

test('verified accounts can post reviews', async (t) => {
  const app = await setup({ user_id: 7, email_verified_at: new Date() });
  t.after(app.close);
  const res = await app.request('POST', '/api/restaurants/place1/reviews', review, { cookie: SESSION_COOKIE });
  assert.equal(res.status, 201);
  assert.equal(res.body.review.author, 'Ada Lovelace');
});
