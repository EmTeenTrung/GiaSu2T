import { Router } from "express";
import { endpoint } from "../controllers/httpController.js";
import { auth } from "../middlewares/authMiddleware.js";
import * as community from "../services/communityService.js";

const router = Router();
const member = auth();

router.get("/notifications", member, endpoint(community.notifications));
router.post("/notifications/:id/read", member, endpoint(community.readNotification));

export default router;
