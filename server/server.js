require("dotenv").config();

const express = require("express");
const cors = require("cors");
const db = require("./db");

const { createAuthRouter } = require("./auth");
const app = express();
const origin = process.env.APP_ORIGIN || "http://localhost:3000";
app.disable("x-powered-by");

app.use(cors({ origin, credentials: true }));
app.use(express.json({ limit: "16kb" }));
app.use("/api/auth", createAuthRouter(db, { origin, production: process.env.NODE_ENV === "production" }));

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

app.use((error, req, res, next) => {
  console.error('API request failed:', error.code || error.type || 'internal error');
  const status = error.status === 400 || error.status === 413 ? error.status : 500;
  res.status(status).json({ message: status === 500 ? 'Something went wrong. Please try again.' : 'Invalid request body.' });
});

const PORT = process.env.PORT || 5001;

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});