import express from "express";

import {
  getTutors,
  getTutor,
  createNewTutor,
  updateTutorController,
  deleteTutorController,
} from "../controllers/tutorController.js";

import {
  getTutorSubjects,
  updateTutorSubjects,
  deleteTutorSubject,
} from "../controllers/tutorSubjectController.js";

import {
  getTutorAvailabilities,
  updateTutorAvailabilities,
  deleteTutorAvailability,
} from "../controllers/tutorAvailabilityController.js";

import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";

const router = express.Router();

// Lấy danh sách gia sư
router.get("/", authMiddleware, roleMiddleware("MANAGER", "STAFF"), getTutors);

// Lấy gia sư theo ID
router.get(
  "/:id",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  getTutor,
);

// Thêm gia sư
router.post(
  "/",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  createNewTutor,
);

// Cập nhật thông tin gia sư
router.put(
  "/:id",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  updateTutorController,
);

// Xóa gia sư (Soft Delete)
router.delete(
  "/:id",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  deleteTutorController,
);

// Quản lý môn học của gia sư (tutor_subjects)
router.get(
  "/:id/subjects",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  getTutorSubjects,
);

router.put(
  "/:id/subjects",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  updateTutorSubjects,
);

router.delete(
  "/:id/subjects/:subjectId",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  deleteTutorSubject,
);

// Quản lý lịch rảnh của gia sư (tutor_availabilities)
router.get(
  "/:id/availabilities",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  getTutorAvailabilities,
);

router.put(
  "/:id/availabilities",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  updateTutorAvailabilities,
);

router.delete(
  "/:id/availabilities/:availabilityId",
  authMiddleware,
  roleMiddleware("MANAGER", "STAFF"),
  deleteTutorAvailability,
);

export default router;
