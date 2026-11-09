const { toId } = require('./allergens');

// Restaurant-reported allergen safety (restaurant_verification + verified_allergen) for these
// Google place IDs, keyed by place ID:
//   { [placeId]: { verifiedAt, allergens: { nuts: { safe: true, notes: null }, ... } } }
// Only approved verifications are included; pending and rejected ones stay hidden until someone
// on the team approves them. An allergen the restaurant didn't answer is simply missing.
async function approvedVerifications(db, placeIds) {
  if (placeIds.length === 0) return {};
  const [rows] = await db.query(
    `SELECT rv.google_place_id, COALESCE(rv.reviewed_at, rv.submitted_at) AS verified_at,
            a.name AS allergen, va.is_safe, va.notes
       FROM restaurant_verification rv
       JOIN verified_allergen va ON va.verification_id = rv.verification_id
       JOIN allergens a ON a.allergen_id = va.allergen_id
      WHERE rv.status = 'approved' AND rv.google_place_id IN (?)`,
    [placeIds],
  );
  const byPlace = {};
  for (const row of rows) {
    byPlace[row.google_place_id] ??= { verifiedAt: row.verified_at, allergens: {} };
    byPlace[row.google_place_id].allergens[toId(row.allergen)] = { safe: row.is_safe === 1, notes: row.notes };
  }
  return byPlace;
}

module.exports = { approvedVerifications };
