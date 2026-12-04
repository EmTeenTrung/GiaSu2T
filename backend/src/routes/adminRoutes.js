import { Router } from "express";
import { endpoint } from "../controllers/httpController.js";
import { auth, rateLimit } from "../middlewares/authMiddleware.js";
import * as admin from "../services/adminService.js";

const router = Router();
const member = auth();

router.post("/leads", rateLimit(15, 3600000), endpoint(admin.createLead, 201));
router.get("/admin/leads", member, endpoint(admin.adminList("leads")));
router.patch("/admin/leads/:id", member, endpoint(admin.updateLead));
router.get("/admin/alert-contacts", member, endpoint(admin.adminList("alerts")));
router.post("/admin/alert-contacts", member, endpoint(admin.createAlert, 201));
router.get("/admin/audit-logs", member, endpoint(admin.adminList("audit")));
router.get("/admin/ai-usage", member, endpoint(admin.adminList("ai")));
router.get("/admin/settings", member, endpoint(admin.adminList("settings")));
router.put("/admin/settings/:key", member, endpoint(admin.saveSetting));

export default router;
