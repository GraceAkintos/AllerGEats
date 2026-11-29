const { approvedVerifications } = require('./verifications');

function createSearchSyncHandler(db, { origin, menuQueue, menuSetup }) {
  return async (req, res) => {
  if ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site') {
    return res.status(403).json({ message: 'Request origin is not allowed.' });
  }
  const places = req.body?.places;
  const valid = Array.isArray(places) && places.length > 0 && places.length <= 20 && places.every((p) =>
    typeof p?.id === "string" && p.id.length > 0 && p.id.length <= 255 &&
    typeof p.name === "string" && p.name.trim().length > 0);
  if (!valid) return res.status(400).json({ message: "Invalid restaurant list." });

  try {
    const values = places.map((p) => [p.id, p.name.trim().slice(0, 100)]); // name column is VARCHAR(100)
    await db.query(
      "INSERT INTO restaurants (google_place_id, name) VALUES ? ON DUPLICATE KEY UPDATE name = VALUES(name)",
      [values],
    );
    const [rows] = await db.query(
      "SELECT restaurant_id, google_place_id, name FROM restaurants WHERE google_place_id IN (?)",
      [places.map((p) => p.id)],
    );
    const verifications = await approvedVerifications(db, places.map((p) => p.id));
    // Start preparation for every search result, independent of selected allergy filters.
    const preparations = (await menuSetup) ? menuQueue.enqueue(rows)
      : Object.fromEntries(rows.map((row) => [row.google_place_id, { status: 'setup_required' }]));
    res.json({ restaurants: rows, verifications, preparations });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Database error" });
  }
  };
}

module.exports = { createSearchSyncHandler };
