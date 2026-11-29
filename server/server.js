require("dotenv").config();

const express = require("express");
const cors = require("cors");
const db = require("./db");
const { listAllergens } = require("./allergens");
const { createSearchSyncHandler } = require('./restaurant-search');
const { menuForPlace } = require("./menus");
const { publicAllergyInfo, startCrawlSchedule, createAutoCrawler } = require("./crawl-routes");

const { createAuthRouter, createRequireSession, sessionUser } = require("./auth");
const { startSessionCleanup } = require("./session-cleanup");
const { createMenuQueue } = require('./menu-queue');
const { ensureMenuAnalysisTable } = require('./menu-preparation');
const { createMenuSourceCache } = require('./menu-source-cache');
const menuQueue = createMenuQueue(db);
const menuSetup = Promise.all([ensureMenuAnalysisTable(db), createMenuSourceCache(db).ensure()]).then(() => true).catch((error) => {
  console.error('Menu analysis storage setup failed:', error.code || 'database error');
  return false;
});
const app = express();
const origin = process.env.APP_ORIGIN || "http://localhost:3000";
app.disable("x-powered-by");

app.use(cors({ origin, credentials: true }));
app.use(express.json({ limit: "16kb" }));
app.use("/api/auth", createAuthRouter(db, { origin, production: process.env.NODE_ENV === "production" }));

app.use("/api/favorites", require("./favorites").createFavoritesRouter(db, { origin }));
app.use("/api/restaurants", require("./reviews").createReviewsRouter(db, { origin }));
app.use("/api/restaurant-verifications", require("./verification-submissions").createVerificationRouter(db, { origin }));
app.use("/api/admin/restaurant-verifications", require("./admin-verifications").createAdminVerificationsRouter(db, { origin }));

// The supported allergies, from the allergens table: [{ id: "nuts", allergenId: 4, label: "Nuts" }].
app.get("/api/allergens", async (req, res) => {
  try {
    res.json({ allergens: await listAllergens(db) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Database error" });
  }
});

// Saves the restaurants from a map search: body is { places: [{ id, name }] }, where id is the
// Google place ID. New places get a row; ones already stored just get their name refreshed.
// Queues background Firecrawl/Gemini preparation for all results and returns its status.
// Returns each place's restaurant_id so allergen reports can point at it, plus the allergen safety
// of any of them that restaurants have verified (approved verifications only).
app.post("/api/restaurants/sync", createRequireSession(db),
  createSearchSyncHandler(db, { origin, menuQueue, menuSetup }));

// A restaurant's scraped menu (or where to find it), for the "View menu" button: { menu } where
// menu is null when the menu scraper hasn't looked at this restaurant.
app.get("/api/restaurants/:placeId/menu", async (req, res) => {
  if (req.params.placeId.length > 255) return res.status(400).json({ message: "Invalid restaurant." });
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ menu: await menuForPlace(db, req.params.placeId), preparation: (await menuSetup) ? menuQueue.status(req.params.placeId) : { status: 'setup_required' } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Database error" });
  }
});

// A restaurant's allergy information from the site crawler: saved, admin-approved findings only.
// Read from the database; opening a restaurant never starts a crawl. { allergyInfo } is null when
// the restaurant is unknown.
// When a logged-in user opens a restaurant that was never crawled, or whose crawl is 30+ days old,
// a crawl starts in the background (see createAutoCrawler for the limits). `checking` tells the panel
// to look again in a little while.
const autoCrawl = createAutoCrawler(db);
app.get("/api/restaurants/:placeId/allergy-info", async (req, res) => {
  if (req.params.placeId.length > 255) return res.status(400).json({ message: "Invalid restaurant." });
  try {
    let checking = false;
    if (await sessionUser(db, req)) {
      try { ({ checking } = await autoCrawl(req.params.placeId)); }
      catch (error) { console.error('[crawl] auto-crawl check failed:', error.code || error.message); }
    }
    res.set('Cache-Control', 'no-store');
    res.json({ allergyInfo: await publicAllergyInfo(db, req.params.placeId), checking });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Database error" });
  }
});

app.use((error, req, res, next) => {
  console.error('API request failed:', error.code || error.type || 'internal error');
  const status = error.status === 400 || error.status === 413 ? error.status : 500;
  res.status(status).json({ message: status === 500 ? 'Something went wrong. Please try again.' : 'Invalid request body.' });
});

const PORT = process.env.PORT || 5001;

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  startCrawlSchedule(db); // does nothing unless CRAWL_SCHEDULE_HOURS is set
  startSessionCleanup(db); // removes expired logins and email links every hour
});
