import express from "express";
import cors from "cors";
import db from "./config/database.js";
import authRoutes from "./routes/authRoutes.js";
import adminUserRoutes from "./routes/adminUserRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import subjectRoutes from "./routes/subjectRoutes.js";
import studentRoutes from "./routes/studentRoutes.js";
import tutorRoutes from "./routes/tutorRoutes.js";
import parentRoutes from "./routes/parentRoutes.js";
import studentParentRoutes from "./routes/studentParentRoutes.js";
import learningRequestRoutes from "./routes/learningRequestRoutes.js";
import matchingRoutes from "./routes/matchingRoutes.js";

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

app.use("/api/auth", authRoutes);

app.use("/api/admin", adminUserRoutes);

app.use("/api/dashboard", dashboardRoutes);

app.use("/api/subjects", subjectRoutes);

app.use("/api/students", studentRoutes);

app.use("/api/tutors", tutorRoutes);

app.use("/api/parents", parentRoutes);

app.use("/api/student-parents", studentParentRoutes);

app.use("/api/learning-requests", learningRequestRoutes);

app.use("/api/matching", matchingRoutes);

export default app;
