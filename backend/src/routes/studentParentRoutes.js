import express from "express";

import {
  createStudentParentLink,
  getStudentParent,
  getParentStudents,
  deleteStudentParentLink,
} from "../controllers/studentParentController.js";

import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";

const router = express.Router();

// Liên kết phụ huynh với học sinh
router.post(
  "/",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  createStudentParentLink,
);

// Xem phụ huynh của một học sinh
router.get(
  "/student/:studentId",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  getStudentParent,
);

// Xem danh sách học sinh của một phụ huynh
router.get(
  "/parent/:parentId",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  getParentStudents,
);

// Gỡ liên kết phụ huynh khỏi học sinh
router.delete(
  "/:studentId",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  deleteStudentParentLink,
);

export default router;
