import express from "express";

import {
  getParents,
  getParent,
  createNewParent,
  updateParentController,
  deleteParentController,
  getMyStudents,
  getMyStudentDetail,
} from "../controllers/parentController.js";

import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";

const router = express.Router();

// Parent Portal: phụ huynh xem danh sách và chi tiết con của chính mình
router.get(
  "/me/students",
  authMiddleware,
  roleMiddleware("PARENT"),
  getMyStudents,
);

router.get(
  "/me/students/:studentId",
  authMiddleware,
  roleMiddleware("PARENT"),
  getMyStudentDetail,
);

// Lấy danh sách phụ huynh
router.get("/", authMiddleware, roleMiddleware("MANAGER", "STAFF"), getParents);

// Lấy phụ huynh theo ID
router.get(
  "/:id",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  getParent,
);

// Thêm phụ huynh
router.post(
  "/",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  createNewParent,
);

// Cập nhật thông tin phụ huynh
router.put(
  "/:id",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  updateParentController,
);

// Xóa phụ huynh (Soft Delete)
router.delete(
  "/:id",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  deleteParentController,
);

export default router;
