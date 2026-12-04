import { Router } from "express";
import { endpoint } from "../controllers/httpController.js";
import { auth } from "../middlewares/authMiddleware.js";
import * as classes from "../services/classesService.js";

const router = Router();
const member = auth();

router.get("/classes", member, endpoint(classes.listClasses));
router.get("/classes/:id", member, endpoint(classes.getClass));
router.post("/admin/classes", member, endpoint(classes.createClass, 201));
router.post("/admin/classes/:id/activate", member, endpoint(classes.activate));
router.post("/admin/classes/:id/complete", member, endpoint(classes.closeClass("completed")));
router.post("/admin/classes/:id/cancel", member, endpoint(classes.closeClass("cancelled")));

export default router;
