import express from "express";
import { listSubjects, addSubject } from "../controllers/subjectController.js";
import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";

const router = express.Router();

router.get("/", authMiddleware, listSubjects);
router.post("/", authMiddleware, roleMiddleware("MANAGER", "STAFF"), addSubject);

export default router;
