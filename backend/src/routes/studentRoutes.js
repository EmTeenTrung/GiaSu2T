import express from "express";
const router = express.Router();

import studentController from "../controllers/studentController.js";
import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";

const allowedRoles = roleMiddleware("MANAGER", "STAFF", "PARENT");

router.get("/", authMiddleware, allowedRoles, studentController.getAllStudents);
router.get("/:id", authMiddleware, allowedRoles, studentController.getStudentById);
router.post("/", authMiddleware, allowedRoles, studentController.createStudent);
router.put("/:id", authMiddleware, allowedRoles, studentController.updateStudent);
router.delete("/:id", authMiddleware, allowedRoles, studentController.deleteStudent);

// Quản lý trình độ học tập theo từng môn (student_subject_profiles)
router.get(
  "/:id/subject-profiles",
  authMiddleware,
  allowedRoles,
  studentController.getSubjectProfiles,
);
router.put(
  "/:id/subject-profiles",
  authMiddleware,
  allowedRoles,
  studentController.upsertSubjectProfile,
);
router.delete(
  "/:id/subject-profiles/:subjectId",
  authMiddleware,
  allowedRoles,
  studentController.deleteSubjectProfile,
);

export default router;
