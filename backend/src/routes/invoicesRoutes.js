import { Router } from "express";
import { endpoint } from "../controllers/httpController.js";
import { auth } from "../middlewares/authMiddleware.js";
import * as invoices from "../services/invoicesService.js";

const router = Router();
const member = auth();

router.get(["/invoices", "/classes/:id/invoices"], member, endpoint(invoices.listInvoices));
router.get("/invoices/:id", member, endpoint(invoices.getInvoice));
router.post("/admin/invoices", member, endpoint(invoices.issueInvoice, 201));
router.post("/admin/invoices/:id/void", member, endpoint(invoices.voidInvoice));
router.post("/admin/invoices/:id/payments", member, endpoint(invoices.recordPayment, 201));
router.post("/admin/payments/:id/void", member, endpoint(invoices.voidPayment));

export default router;
