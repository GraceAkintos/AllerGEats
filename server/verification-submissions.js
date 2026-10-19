const express = require('express');

function createVerificationRouter(db, { origin }) {
  const router = express.Router();
  router.post('/', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site') {
      return res.status(403).json({ message: 'Request origin is not allowed.' });
    }
    if (!req.is('application/json')) return res.status(415).json({ message: 'Send JSON data.' });
    const { validateVerification } = await import('../shared/restaurant-verification.mjs');
    const errors = validateVerification(req.body ?? {});
    if (Object.keys(errors).length) return res.status(400).json({ message: Object.values(errors)[0], errors });

    const { googlePlaceId, contactName, contactEmail, answers } = req.body;
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute(
        `INSERT INTO restaurant_verification (google_place_id, contact_name, contact_email, status)
         VALUES (?, ?, ?, 'pending')`,
        [googlePlaceId.trim(), contactName?.trim() || null, contactEmail.trim()],
      );
      await connection.query(
        'INSERT INTO verified_allergen (verification_id, allergen_id, is_safe, notes) VALUES ?',
        [answers.map(answer => [result.insertId, answer.allergenId, answer.isSafe ? 1 : 0, answer.notes?.trim() || null])],
      );
      await connection.commit();
      res.status(201).json({ verificationId: result.insertId, status: 'pending' });
    } catch (error) {
      await connection.rollback();
      if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ message: 'A verification has already been submitted for this restaurant. Please contact AllerG Eats to request an update.' });
      }
      throw error;
    } finally {
      connection.release();
    }
  });
  return router;
}

module.exports = { createVerificationRouter };
