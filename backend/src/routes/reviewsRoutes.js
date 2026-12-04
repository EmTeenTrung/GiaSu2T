import { Router } from "express";
import { endpoint } from "../controllers/httpController.js";
import { auth } from "../middlewares/authMiddleware.js";
import * as community from "../services/communityService.js";

const router = Router();
const member = auth();

router.get("/reviews", member, endpoint(community.scopedReviews));
router.post("/reviews", member, endpoint(community.createReview, 201));

export default router;
