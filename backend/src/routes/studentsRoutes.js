import { Router } from "express";
import { endpoint } from "../controllers/httpController.js";
import { auth } from "../middlewares/authMiddleware.js";
import * as students from "../services/studentsService.js";

const router = Router();
const member = auth();

router.get("/students", member, endpoint(students.listStudents));
router.get("/students/:id", member, endpoint(students.getStudent));
router.post("/students", member, endpoint(students.saveStudent, 201));
router.patch("/students/:id", member, endpoint(students.saveStudent));
router.delete("/students/:id", member, endpoint(students.archiveStudent));

export default router;
