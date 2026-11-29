// The site crawler (server/crawler) as the app uses it:
//   - publicAllergyInfo: the allergy statements quoted from a restaurant's website, for
//     GET /api/restaurants/:placeId/allergy-info (wired up in server.js)
//   - createAutoCrawler: crawls a restaurant automatically when a logged-in user opens it and it's due
//   - startCrawlSchedule: optional timed refresh (CRAWL_SCHEDULE_HOURS)
// Crawls can also be run by hand from the command line: npm run crawl (scripts/crawlSite.js).
const { crawlRestaurant, resolveRestaurant } = require('./crawler/crawl');
const store = require('./crawler/store');
const { recordMenuOutcome } = require('./restaurant-website');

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

// GET /api/restaurants/:placeId/allergy-info: the allergy statements quoted from the restaurant's
// website (exact words, each checked to be on the page), with just the fields the restaurant panel
// shows. Menu-item findings stay in the database (npm run crawl -- --show prints them) but aren't shown.
async function publicAllergyInfo(db, placeId) {
  try {
    const info = await store.allergyInfoForPlace(db, placeId, { review: 'public' });
    if (!info) return null;
    return {
      placeId: info.placeId,
      websiteUrl: info.websiteUrl,
      checkedAt: info.crawl?.lastSuccessAt ?? null,
      statements: info.statements.map((s) => ({
        statementId: s.statementId, allergen: s.allergen, category: s.category, statement: s.statement, scope: s.scope,
        sourceUrl: s.sourceUrl,
      })),
    };
  } catch (error) {
    if (error.code === 'ER_NO_SUCH_TABLE') return null; // crawler tables not created yet (sql/2026-11-15_site_crawler.sql)
    throw error;
  }
}

// Automatic crawls: when a logged-in user opens a restaurant, crawl it if it has never been crawled
// or its saved results are due (restaurant_crawl.next_refresh_at: 30 days after a successful crawl,
// CRAWL_REFRESH_DAYS; longer after each failure). Limits, since every crawl spends Firecrawl credits:
//   CRAWL_AUTO=off             turns it off
//   CRAWL_AUTO_DAILY_LIMIT     crawls started per day (default 10; counted since the server started)
//   the crawler itself stops while Firecrawl has 50 or fewer credits left (CREDIT_RESERVE)
// Returns a function placeId -> { checking, reason }: `checking` is true while a crawl is queued or running.
function createAutoCrawler(db, {
  enabled = process.env.CRAWL_AUTO !== 'off',
  dailyLimit = Math.max(0, Number(process.env.CRAWL_AUTO_DAILY_LIMIT ?? 10) || 0),
  enqueue = (restaurant) => enqueueCrawl(db, restaurant),
  isQueued = (placeId) => waiting.has(placeId),
  resolve = (placeId) => resolveRestaurant(db, placeId),
  recordNoWebsite = (placeId) => recordMenuOutcome(db, placeId, 'unavailable', { reason: 'no_website' }),
  now = () => new Date(),
  log = (line) => console.log(`[crawl] ${line}`),
} = {}) {
  let day = '';
  let started = 0;
  return async function autoCrawl(placeId) {
    if (isQueued(placeId)) return { checking: true, reason: 'queued' };
    if (!enabled) return { checking: false, reason: 'disabled' };
    const [[row]] = await db.query(
      `SELECT r.restaurant_id, r.menu_status, r.website_override, c.status, c.started_at, c.next_refresh_at
         FROM restaurants r LEFT JOIN restaurant_crawl c ON c.restaurant_id = r.restaurant_id WHERE r.google_place_id = ?`,
      [placeId],
    );
    if (!row) return { checking: false, reason: 'not_saved' }; // only restaurants from our own searches
    const time = now();
    if (row.status === 'running' && row.started_at && time - new Date(row.started_at) < 15 * 60 * 1000) return { checking: true, reason: 'running' };
    if (row.next_refresh_at && new Date(row.next_refresh_at) > time) return { checking: false, reason: 'fresh' };
    // Known to have no usable website: don't ask Google again on every open (an admin can set one).
    if (row.menu_status === 'no_website' && !row.website_override) return { checking: false, reason: 'no_website' };
    const today = time.toISOString().slice(0, 10);
    if (today !== day) { day = today; started = 0; }
    if (started >= dailyLimit) return { checking: false, reason: 'daily_limit' };
    let restaurant;
    try {
      restaurant = await resolve(placeId);
    } catch (error) {
      if (error.code === 'NO_WEBSITE') {
        await recordNoWebsite(placeId).catch(() => {});
        return { checking: false, reason: 'no_website' };
      }
      if (error.code === 'NOT_FOUND') return { checking: false, reason: 'not_found' };
      throw error;
    }
    if (!enqueue(restaurant)) return { checking: true, reason: 'queued' };
    started += 1;
    log(`auto: ${restaurant.name} opened by a user, ${row.next_refresh_at ? 'saved results are due for a refresh' : 'never crawled'} (${started}/${dailyLimit} today)`);
    return { checking: true, reason: 'started' };
  };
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

module.exports = { publicAllergyInfo, startCrawlSchedule, createAutoCrawler };
