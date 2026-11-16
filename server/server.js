require("dotenv").config();

const express = require("express");
const cors = require("cors");
const db = require("./db");
const { listAllergens } = require("./allergens");
const { approvedVerifications } = require("./verifications");
const { menuForPlace } = require("./menus");
const { createAdminCrawlRouter, publicAllergyInfo, startCrawlSchedule } = require("./crawl-routes");

const { createAuthRouter } = require("./auth");
const app = express();
const origin = process.env.APP_ORIGIN || "http://localhost:3000";
app.disable("x-powered-by");

app.use(cors({ origin, credentials: true }));
app.use(express.json({ limit: "16kb" }));
app.use("/api/auth", createAuthRouter(db, { origin, production: process.env.NODE_ENV === "production" }));

app.use("/api/restaurants", require("./reviews").createReviewsRouter(db, { origin }));
app.use("/api/restaurant-verifications", require("./verification-submissions").createVerificationRouter(db, { origin }));
app.use("/api/admin/restaurant-verifications", require("./admin-verifications").createAdminVerificationsRouter(db, { origin }));
// Site crawler: admins start crawls and review findings here (see crawl-routes.js).
app.use("/api/admin/crawl", createAdminCrawlRouter(db, { origin }));

app.get("/api/test", (req, res) => {
  res.json({ message: "AllerG Eats backend is working!" });
});

app.get("/api/restaurants", async (req, res) => {
  try {
    const [rows] = await db.query("SELECT * FROM restaurants");
    res.json(rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({
      message: "Database error",
    });
  }
});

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
// Returns each place's restaurant_id so allergen reports can point at it, plus the allergen safety
// of any of them that restaurants have verified (approved verifications only).
app.post("/api/restaurants/sync", async (req, res) => {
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
      "SELECT restaurant_id, google_place_id FROM restaurants WHERE google_place_id IN (?)",
      [places.map((p) => p.id)],
    );
    const verifications = await approvedVerifications(db, places.map((p) => p.id));
    res.json({ restaurants: rows, verifications });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Database error" });
  }
});

// A restaurant's scraped menu (or where to find it), for the "View menu" button: { menu } where
// menu is null when the menu scraper hasn't looked at this restaurant.
app.get("/api/restaurants/:placeId/menu", async (req, res) => {
  if (req.params.placeId.length > 255) return res.status(400).json({ message: "Invalid restaurant." });
  try {
    res.json({ menu: await menuForPlace(db, req.params.placeId) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Database error" });
  }
});

// A restaurant's allergy information from the site crawler: saved, admin-approved findings only.
// Read from the database; opening a restaurant never starts a crawl. { allergyInfo } is null when
// the restaurant is unknown.
app.get("/api/restaurants/:placeId/allergy-info", async (req, res) => {
  if (req.params.placeId.length > 255) return res.status(400).json({ message: "Invalid restaurant." });
  try {
    res.json({ allergyInfo: await publicAllergyInfo(db, req.params.placeId) });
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
});
