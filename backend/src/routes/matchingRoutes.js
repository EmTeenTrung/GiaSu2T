import express from "express";

import {
  recommendTutors,
  getRequestRecommendations,
  approveTutorRecommendation,
  rejectTutorRecommendation,
} from "../controllers/matchingController.js";

import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";

const router = express.Router();

// Chạy Matching Engine tạo danh sách đề xuất gia sư cho learning request
router.post(
  "/learning-requests/:requestId/recommend",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  recommendTutors,
);

// Lấy danh sách đề xuất gia sư của learning request
router.get(
  "/learning-requests/:requestId/recommendations",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  getRequestRecommendations,
);

// Duyệt một đề xuất gia sư
router.patch(
  "/recommendations/:recommendationId/approve",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  approveTutorRecommendation,
);

// Từ chối một đề xuất gia sư
router.patch(
  "/recommendations/:recommendationId/reject",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  rejectTutorRecommendation,
);

export default router;
