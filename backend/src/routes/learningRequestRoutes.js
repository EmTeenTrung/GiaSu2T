import express from "express";

import {
  createLearningRequest,
  getMyLearningRequests,
  getMyLearningRequestDetail,
  cancelMyLearningRequest,
  getAllLearningRequests,
  getLearningRequestDetail,
  updateLearningRequestStatus,
} from "../controllers/learningRequestController.js";

import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";

const router = express.Router();

// PARENT routes (đặt /my trước /:id)
router.post(
  "/",
  authMiddleware,
  roleMiddleware("PARENT"),
  createLearningRequest,
);

router.get(
  "/my",
  authMiddleware,
  roleMiddleware("PARENT"),
  getMyLearningRequests,
);

router.get(
  "/my/:id",
  authMiddleware,
  roleMiddleware("PARENT"),
  getMyLearningRequestDetail,
);

router.patch(
  "/:id/cancel",
  authMiddleware,
  roleMiddleware("PARENT"),
  cancelMyLearningRequest,
);

// MANAGER & STAFF routes
router.get(
  "/",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  getAllLearningRequests,
);

router.get(
  "/:id",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  getLearningRequestDetail,
);

router.patch(
  "/:id/status",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  updateLearningRequestStatus,
);

export default router;
