import { Router } from "express";
import { endpoint } from "../controllers/httpController.js";
import { auth } from "../middlewares/authMiddleware.js";
import * as sessions from "../services/sessionsService.js";

const router = Router();
const member = auth();

router.get("/classes/:id/schedule-rules", member, endpoint(sessions.rules));
router.put("/admin/classes/:id/schedule-rules", member, endpoint(sessions.saveRules));
router.post("/admin/classes/:id/generate-sessions", member, endpoint(sessions.generateSessions));
router.post("/admin/classes/:id/sessions", member, endpoint(sessions.addSession, 201));
router.post("/admin/sessions/:id/cancel", member, endpoint(sessions.cancelSession));
router.get(["/sessions", "/classes/:id/sessions"], member, endpoint(sessions.listSessions));
router.get("/sessions/:id", member, endpoint(sessions.getSession));
router.post("/sessions/:id/complete", member, endpoint(sessions.complete));

export default router;
