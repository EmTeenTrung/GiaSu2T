import { Router } from "express";
import { endpoint } from "../controllers/httpController.js";
import { auth } from "../middlewares/authMiddleware.js";
import * as matching from "../services/matchingService.js";

const router = Router();
const member = auth();

router.get("/match-requests", member, endpoint(matching.listRequests));
router.post("/match-requests", member, endpoint(matching.createRequest, 201));
router.get("/match-requests/:id", member, endpoint(matching.getRequest));
router.post("/admin/match-requests/:id/generate", member, endpoint(matching.generate));
for (const action of ["approve", "reject", "select", "confirm"]) {
  const prefix = ["approve", "reject"].includes(action) ? "/admin" : "";
  router.post(prefix + "/match-suggestions/:id/" + action, member, endpoint(matching.moveSuggestion(action)));
}

export default router;
