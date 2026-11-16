// API for the site crawler (server/crawler).
//
// Admin only, under /api/admin/crawl:
//   GET  /                         crawls so far, with how many findings await review
//   POST /:placeId                 start crawling one restaurant (body: { "force": true } to re-extract unchanged pages)
//   GET  /:placeId                 everything saved for it: crawl status, pages, items, findings (any review status)
//   POST /findings/:id/review      approve or reject a menu-item finding   (body: { "decision": "approved" | "rejected" })
//   POST /statements/:id/review    approve or reject an allergy statement  (same body)
//
// Public (wired up in server.js): GET /api/restaurants/:placeId/allergy-info returns only what an
// admin approved, straight from the database. Nothing here crawls when a user opens a restaurant.
const express = require('express');
const { createRequireSession } = require('./auth');
const { crawlRestaurant, resolveRestaurant } = require('./crawler/crawl');
const store = require('./crawler/store');

// Crawls run one at a time in this process, in the order they were asked for (Firecrawl's rate
// limit is shared, and one crawl at a time keeps the cost easy to follow).
let queue = Promise.resolve();
const waiting = new Set();
function enqueueCrawl(db, restaurant, options = {}) {
  if (waiting.has(restaurant.placeId)) return false;
  waiting.add(restaurant.placeId);
  queue = queue
    .then(() => crawlRestaurant(db, restaurant, { ...options, log: (line) => console.log(`[crawl] ${line}`) }))
    .then((report) => console.log(`[crawl] ${restaurant.name}: ${report.status}, ${report.pagesScraped} pages read, ${report.pagesExtracted} extracted, `
      + `${report.pagesUnchanged} unchanged, ${report.saved?.items ?? 0} items and ${report.saved?.findings ?? 0} findings saved, ~${report.credits.used} credits`))
    .catch((error) => console.error(`[crawl] ${restaurant.name} failed:`, error.sqlMessage ?? error.message))
    .finally(() => waiting.delete(restaurant.placeId));
  return true;
}

function createAdminCrawlRouter(db, { origin = 'http://localhost:3000' } = {}) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(createRequireSession(db));
  router.use((req, res, next) => {
    if (req.user.user_role !== 1) {
      return res.status(403).json({ code: 'ADMIN_REQUIRED', message: 'Administrator access is required to run the crawler.' });
    }
    if (req.method === 'POST' && ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site')) {
      return res.status(403).json({ message: 'Request origin is not allowed.' });
    }
    next();
  });

  router.get('/', async (req, res) => {
    res.json({ crawls: await store.crawlList(db) });
  });

  router.get('/:placeId', async (req, res) => {
    if (req.params.placeId.length > 255) return res.status(400).json({ message: 'Invalid restaurant.' });
    const info = await store.allergyInfoForPlace(db, req.params.placeId, { review: 'all' });
    if (!info) return res.status(404).json({ message: 'That restaurant is not in our database.' });
    res.json({ allergyInfo: info, queued: waiting.has(req.params.placeId) });
  });

  router.post('/:placeId', async (req, res) => {
    if (req.params.placeId.length > 255) return res.status(400).json({ message: 'Invalid restaurant.' });
    let restaurant;
    try {
      restaurant = await resolveRestaurant(db, req.params.placeId);
    } catch (error) {
      if (error.code === 'NOT_FOUND') return res.status(404).json({ message: error.message });
      if (error.code === 'NO_WEBSITE') return res.status(422).json({ message: error.message });
      throw error;
    }
    if (!enqueueCrawl(db, restaurant, { force: req.body?.force === true })) {
      return res.status(409).json({ message: 'A crawl of this restaurant is already queued or running.' });
    }
    res.status(202).json({
      message: 'Crawl started. Check its progress with GET on this same address.',
      placeId: restaurant.placeId, name: restaurant.name, websiteUrl: restaurant.website,
    });
  });

  const review = (kind) => async (req, res) => {
    const id = Number(req.params.id);
    const decision = req.body?.decision;
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(id) || !store.REVIEW_DECISIONS.includes(decision)) {
      return res.status(400).json({ message: 'Choose a valid finding and an approved or rejected decision.' });
    }
    if (!(await store.reviewFinding(db, kind, id, decision, req.user.user_id))) {
      return res.status(404).json({ message: 'That finding no longer exists (the page may have been crawled again).' });
    }
    res.json({ id, kind, reviewStatus: decision });
  };
  router.post('/findings/:id/review', review('item'));
  router.post('/statements/:id/review', review('statement'));
  return router;
}

// GET /api/restaurants/:placeId/allergy-info: the approved, saved information only.
async function publicAllergyInfo(db, placeId) {
  try {
    return await store.allergyInfoForPlace(db, placeId, { review: 'approved' });
  } catch (error) {
    if (error.code === 'ER_NO_SUCH_TABLE') return null; // crawler tables not created yet (sql/2026-11-15_site_crawler.sql)
    throw error;
  }
}

// Scheduled refresh, off unless CRAWL_SCHEDULE_HOURS is set: every that many hours, queue the
// CRAWL_BATCH_SIZE (default 3) restaurants whose saved data is most overdue.
function startCrawlSchedule(db) {
  const hours = Number(process.env.CRAWL_SCHEDULE_HOURS);
  if (!Number.isFinite(hours) || hours <= 0) return null;
  const batch = Math.max(1, Math.min(20, Number(process.env.CRAWL_BATCH_SIZE) || 3));
  const run = async () => {
    try {
      for (const row of await store.dueRestaurants(db, batch)) {
        enqueueCrawl(db, { restaurantId: row.restaurant_id, name: row.name, placeId: row.google_place_id, website: row.website_url });
      }
    } catch (error) {
      console.error('[crawl] scheduled refresh failed:', error.sqlMessage ?? error.message);
    }
  };
  console.log(`[crawl] scheduled refresh on: every ${hours}h, ${batch} restaurants at a time`);
  return setInterval(run, hours * 3600 * 1000).unref();
}

module.exports = { createAdminCrawlRouter, publicAllergyInfo, startCrawlSchedule };
