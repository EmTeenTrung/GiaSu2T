import express from "express";
import {
  getManagerDashboard,
  getParentDashboard,
} from "../controllers/dashboardController.js";
import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";

const router = express.Router();

router.get(
  "/manager",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  getManagerDashboard,
);

router.get(
  "/parent",
  authMiddleware,
  roleMiddleware("PARENT"),
  getParentDashboard,
);

export default router;
