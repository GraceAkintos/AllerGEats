require("dotenv").config();

const express = require("express");
const cors = require("cors");
const db = require("./db");

const app = express();

app.use(cors());
app.use(express.json());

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

const PORT = process.env.PORT || 5001;

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});