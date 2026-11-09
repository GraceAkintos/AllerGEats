const express = require('express');
const { createRequireSession } = require('./auth');

function createAdminVerificationsRouter(db, { origin = 'http://localhost:3000' } = {}) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(createRequireSession(db));
  router.use((req, res, next) => {
    if (req.user.user_role !== 1) {
      return res.status(403).json({ code: 'ADMIN_REQUIRED', message: 'Administrator access is required to review submissions.' });
    }
    next();
  });
  router.get('/', async (req, res) => {
    const view = req.query.view ?? 'pending';
    if (!['pending', 'history'].includes(view)) {
      return res.status(400).json({ message: 'Choose pending requests or review history.' });
    }
    const history = view === 'history';
    const [rows] = await db.query(
      `SELECT rv.verification_id, rv.google_place_id, rv.contact_name, rv.contact_email,
              rv.submitted_at, rv.reviewed_at, rv.status,
              r.name AS restaurant_name, va.allergen_id, va.is_safe, va.notes
         FROM restaurant_verification rv
         LEFT JOIN restaurants r ON r.google_place_id = rv.google_place_id
         LEFT JOIN verified_allergen va ON va.verification_id = rv.verification_id
        WHERE ${history ? "rv.status IN ('approved', 'rejected')" : "rv.status = 'pending'"}
        ORDER BY ${history ? 'rv.reviewed_at DESC, rv.verification_id DESC' : 'rv.submitted_at ASC, rv.verification_id ASC'}, va.allergen_id ASC`,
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
          reviewedAt: row.reviewed_at,
          status: row.status,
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
  router.post('/:id/review', async (req, res) => {
    if ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site') {
      return res.status(403).json({ message: 'Request origin is not allowed.' });
    }
    if (!req.is('application/json')) return res.status(415).json({ message: 'Send JSON data.' });
    const id = Number(req.params.id);
    const status = req.body?.status;
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(id) || !['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ message: 'Choose a valid request and an approve or deny decision.' });
    }
    // A single conditional update prevents two admins from overwriting each other's decisions.
    const [result] = await db.execute(
      `UPDATE restaurant_verification SET status = ?, reviewed_at = CURRENT_TIMESTAMP
        WHERE verification_id = ? AND status = 'pending'`,
      [status, id],
    );
    if (!result.affectedRows) {
      return res.status(409).json({ message: 'This request is no longer pending or could not be found. Refresh the list to see the latest requests.' });
    }
    res.json({ verificationId: id, status });
  });
  return router;
}

module.exports = { createAdminVerificationsRouter };
