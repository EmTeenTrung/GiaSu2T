import { Router } from "express";
import { endpoint } from "../controllers/httpController.js";
import { auth, requireAdmin } from "../middlewares/authMiddleware.js";
import * as payroll from "../services/payrollService.js";

const router = Router();
const member = auth();

router.get("/admin/payroll-periods", member, endpoint(payroll.listPeriods));
router.post("/admin/payroll-periods", member, endpoint(payroll.createPeriod, 201));
router.get("/admin/payroll-periods/:id/items", member, endpoint(payroll.listPayroll));
router.post("/admin/payroll-periods/:id/calculate", member, endpoint(payroll.calculate));
router.post("/admin/payroll-periods/:id/lock", member, endpoint(payroll.lockPeriod));
router.get("/admin/payroll-items/:id", member, requireAdmin, endpoint(payroll.getPayroll));
router.patch("/admin/payroll-items/:id", member, endpoint(payroll.updatePayroll(false)));
router.post("/admin/payroll-items/:id/pay", member, endpoint(payroll.updatePayroll(true)));
router.get("/tutor/payroll-items", member, endpoint(payroll.listPayroll));
router.get("/tutor/payroll-items/:id", member, endpoint(payroll.getPayroll));

export default router;
