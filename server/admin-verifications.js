const express = require('express');
const { createRequireSession } = require('./auth');

function createAdminVerificationsRouter(db) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(createRequireSession(db));
  router.get('/', async (req, res) => {
    const [rows] = await db.query(
      `SELECT rv.verification_id, rv.google_place_id, rv.contact_name, rv.contact_email,
              rv.submitted_at, r.name AS restaurant_name, va.allergen_id, va.is_safe, va.notes
         FROM restaurant_verification rv
         LEFT JOIN restaurants r ON r.google_place_id = rv.google_place_id
         LEFT JOIN verified_allergen va ON va.verification_id = rv.verification_id
        WHERE rv.status = 'pending'
        ORDER BY rv.submitted_at ASC, rv.verification_id ASC, va.allergen_id ASC`,
    );
    const submissions = new Map();
    for (const row of rows) {
      if (!submissions.has(row.verification_id)) {
        submissions.set(row.verification_id, {
          id: row.verification_id,
          googlePlaceId: row.google_place_id,
          restaurantName: row.restaurant_name,
          contactName: row.contact_name,
          contactEmail: row.contact_email,
          submittedAt: row.submitted_at,
          status: 'pending',
          answers: [],
        });
      }
      if (row.allergen_id != null) {
        submissions.get(row.verification_id).answers.push({
          allergenId: row.allergen_id,
          isSafe: row.is_safe === 1,
          notes: row.notes,
        });
      }
    }
    res.json({ submissions: [...submissions.values()] });
  });
  return router;
}

module.exports = { createAdminVerificationsRouter };
