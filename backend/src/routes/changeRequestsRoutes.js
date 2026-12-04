import { Router } from "express";
import { endpoint } from "../controllers/httpController.js";
import { auth } from "../middlewares/authMiddleware.js";
import * as changes from "../services/changeRequestsService.js";

const router = Router();
const member = auth();

router.get("/change-requests", member, endpoint(changes.listChanges));
router.post("/change-requests", member, endpoint(changes.createChange, 201));
router.post("/admin/change-requests/:id/approve", member, endpoint(changes.handleChange(true)));
router.post("/admin/change-requests/:id/reject", member, endpoint(changes.handleChange(false)));

export default router;
