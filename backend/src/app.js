const express = require("express");
const cors = require("cors");
const db = require("./config/database");

const app = express();

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
  res.json({
    message: "Welcome to TutorFlow API!",
    status: "Running",
  });
});

// Kiểm tra kết nối MySQL
app.get("/api/health/db", async (req, res) => {
  try {
    const [rows] = await db.query("SELECT DATABASE() AS database_name");

    res.json({
      status: "Connected",
      database: rows[0].database_name,
    });
  } catch (error) {
    res.status(500).json({
      status: "Disconnected",
      message: error.message,
    });
  }
});

module.exports = app;
