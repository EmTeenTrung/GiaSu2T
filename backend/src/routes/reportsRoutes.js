import { Router } from "express";
import { endpoint } from "../controllers/httpController.js";
import { auth } from "../middlewares/authMiddleware.js";
import * as reports from "../services/reportsService.js";

const router = Router();
const member = auth();

router.get("/session-reports", member, endpoint(reports.listReports));
router.get("/session-reports/:id", member, endpoint(reports.getReport));
router.post("/sessions/:id/report", member, endpoint(reports.createReport, 201));
router.patch("/session-reports/:id", member, endpoint(reports.updateReport));
router.post("/session-reports/:id/generate", member, endpoint(reports.generateReport));
router.post("/admin/session-reports/:id/approve", member, endpoint(reports.handleReport("approve")));
router.post("/admin/session-reports/:id/send", member, endpoint(reports.handleReport("send")));

export default router;
