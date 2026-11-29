const express = require('express');
const { createRequireSession } = require('./auth');
const { ensureFavoritesTable } = require('./account-schema');

const MAX_FAVORITES = 200;
const MAX_IMPORT = 20;
const PLACE_ID_RE = /^[A-Za-z0-9_-]{1,255}$/; // Google place IDs

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const number = (value, min, max) => (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null);

// Restaurants come live from Google, so a favorite is a small snapshot of the place: just what the
// Favorites page draws. Returns null when the place can't be saved.
function sanitizeFavorite(place, now = Date.now()) {
  if (!place || typeof place !== 'object' || typeof place.id !== 'string' || !PLACE_ID_RE.test(place.id)) return null;
  const name = text(place.name, 200);
  if (!name) return null;
  let verification = null;
  if (place.verification && typeof place.verification === 'object') {
    const json = JSON.stringify(place.verification);
    if (json.length <= 4000) verification = JSON.parse(json);
  }
  return {
    id: place.id,
    name,
    cuisine: text(place.cuisine, 100),
    price: text(place.price, 20) || null,
    rating: number(place.rating, 0, 5),
    reviewCount: Number.isSafeInteger(place.reviewCount) && place.reviewCount >= 0 ? place.reviewCount : 0,
    address: text(place.address, 300),
    lat: number(place.lat, -90, 90),
    lng: number(place.lng, -180, 180),
    verification,
    savedAt: Number.isSafeInteger(place.savedAt) && place.savedAt > 0 && place.savedAt <= now ? place.savedAt : now,
  };
}

const fromRow = row => (typeof row.snapshot === 'string' ? JSON.parse(row.snapshot) : row.snapshot);
const toRow = (userId, favorite) => [userId, favorite.id, JSON.stringify(favorite), new Date(favorite.savedAt)];

// Saved restaurants for the logged-in account: GET lists them newest first, PUT /:placeId saves
// one, DELETE /:placeId removes one, and POST /import moves favorites saved in the browser to the account.
function createFavoritesRouter(db, { origin = 'http://localhost:3000' } = {}) {
  const router = express.Router();
  const setup = ensureFavoritesTable(db).then(() => true).catch(error => {
    console.error('Favorites storage setup failed:', error.code || 'database error');
    return false;
  });
  router.use(async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'GET' && ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site')) {
      return res.status(403).json({ message: 'Request origin is not allowed.' });
    }
    if (['POST', 'PUT'].includes(req.method) && !req.is('application/json')) return res.status(415).json({ message: 'Send JSON data.' });
    if (!await setup) return res.status(503).json({ message: 'Favorites are not available right now. Please try again later.' });
    next();
  });
  router.use(createRequireSession(db));

  router.get('/', async (req, res) => {
    const [rows] = await db.execute('SELECT snapshot FROM user_favorites WHERE user_id = ? ORDER BY saved_at DESC', [req.user.user_id]);
    res.json({ favorites: rows.map(fromRow) });
  });

  router.put('/:placeId', async (req, res) => {
    const favorite = sanitizeFavorite(req.body);
    if (!favorite || favorite.id !== req.params.placeId) return res.status(400).json({ message: 'Invalid restaurant.' });
    const [[counts]] = await db.execute(
      'SELECT COUNT(*) AS total, COALESCE(SUM(google_place_id = ?), 0) AS existing FROM user_favorites WHERE user_id = ?',
      [favorite.id, req.user.user_id]);
    if (!Number(counts.existing) && Number(counts.total) >= MAX_FAVORITES) {
      return res.status(409).json({ message: `You can save up to ${MAX_FAVORITES} favorites. Remove one to add another.` });
    }
    await db.execute(
      'INSERT INTO user_favorites (user_id, google_place_id, snapshot, saved_at) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE snapshot = VALUES(snapshot)',
      toRow(req.user.user_id, favorite));
    res.json({ favorite });
  });

  router.delete('/:placeId', async (req, res) => {
    if (!PLACE_ID_RE.test(req.params.placeId)) return res.status(400).json({ message: 'Invalid restaurant.' });
    await db.execute('DELETE FROM user_favorites WHERE user_id = ? AND google_place_id = ?', [req.user.user_id, req.params.placeId]);
    res.status(204).end();
  });

  router.post('/import', async (req, res) => {
    const list = req.body?.favorites;
    if (!Array.isArray(list) || list.length > MAX_IMPORT) {
      return res.status(400).json({ message: `Send up to ${MAX_IMPORT} favorites at a time.` });
    }
    const favorites = list.map(place => sanitizeFavorite(place)).filter(Boolean);
    const [[counts]] = await db.execute('SELECT COUNT(*) AS total FROM user_favorites WHERE user_id = ?', [req.user.user_id]);
    const room = Math.max(0, MAX_FAVORITES - Number(counts.total));
    const rows = favorites.slice(0, room).map(favorite => toRow(req.user.user_id, favorite));
    // Places already saved are skipped, so importing twice is harmless.
    if (rows.length) await db.query('INSERT IGNORE INTO user_favorites (user_id, google_place_id, snapshot, saved_at) VALUES ?', [rows]);
    res.json({ imported: rows.length });
  });

  return router;
}

module.exports = { createFavoritesRouter, sanitizeFavorite, MAX_FAVORITES, MAX_IMPORT };
