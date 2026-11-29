const express = require('express');
const { createRequireSession } = require('./auth');

const SELECT = `SELECT ar.report_id, ar.user_id, u.name AS author, ar.rating, ar.comment,
  ar.created_at, ar.allergen_id, a.name AS allergen
  FROM allergen_report ar JOIN users u ON u.user_id = ar.user_id
  JOIN allergens a ON a.allergen_id = ar.allergen_id`;
const toReview = row => ({
  id: row.report_id, userId: row.user_id, author: row.author,
  rating: row.rating, comment: row.comment, createdAt: row.created_at ? new Date(row.created_at).getTime() : null,
  allergenId: row.allergen_id, allergen: row.allergen,
});

function createReviewsRouter(db, { origin }) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/:placeId/reviews', async (req, res) => {
    if (req.params.placeId.length > 255) return res.status(400).json({ message: 'Invalid restaurant.' });
    const [rows] = await db.execute(`${SELECT}
      JOIN restaurants r ON r.restaurant_id = ar.restaurant_id
      WHERE r.google_place_id = ? ORDER BY ar.created_at DESC, ar.report_id DESC`, [req.params.placeId]);
    res.json({ reviews: rows.map(toReview) });
  });
  router.post('/:placeId/reviews', (req, res, next) => {
    if ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site') {
      return res.status(403).json({ message: 'Request origin is not allowed.' });
    }
    if (!req.is('application/json')) return res.status(415).json({ message: 'Send JSON data.' });
    next();
  }, createRequireSession(db), async (req, res) => {
    // Only an explicit NULL means unverified (see publicUser in auth.js).
    if (req.user.email_verified_at === null) {
      return res.status(403).json({ code: 'EMAIL_UNVERIFIED', message: 'Verify your email address before posting reviews. You can resend the link from your profile.' });
    }
    const { rating, comment, allergenId } = req.body || {};
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 ||
        typeof comment !== 'string' || comment.trim().length < 10 || comment.trim().length > 1000 ||
        !Number.isSafeInteger(allergenId) || allergenId < 1 || req.params.placeId.length > 255) {
      return res.status(400).json({ message: 'Choose an allergen, a rating from 1 to 5, and a comment of 10–1,000 characters.' });
    }
    const [restaurants] = await db.execute('SELECT restaurant_id FROM restaurants WHERE google_place_id = ?', [req.params.placeId]);
    if (!restaurants.length) return res.status(404).json({ message: 'Restaurant has not been saved yet. Please try again.' });
    const [allergens] = await db.execute('SELECT allergen_id FROM allergens WHERE allergen_id = ?', [allergenId]);
    if (!allergens.length) return res.status(400).json({ message: 'Choose a supported allergen.' });
    const [result] = await db.execute(
      'INSERT INTO allergen_report (user_id, restaurant_id, allergen_id, comment, rating) VALUES (?, ?, ?, ?, ?)',
      [req.user.user_id, restaurants[0].restaurant_id, allergenId, comment.trim(), rating]);
    const [rows] = await db.execute(`${SELECT} WHERE ar.report_id = ?`, [result.insertId]);
    res.status(201).json({ review: toReview(rows[0]) });
  });
  return router;
}
module.exports = { createReviewsRouter };
