import { Router } from "express";
import { endpoint } from "../controllers/httpController.js";
import { auth } from "../middlewares/authMiddleware.js";
import * as tutors from "../services/tutorsService.js";
import * as community from "../services/communityService.js";

const router = Router();
const member = auth();

router.get("/tutors", endpoint(tutors.listTutors));
router.get("/tutors/:id", endpoint(tutors.listTutors));
router.get("/tutors/:id/reviews", endpoint(community.reviews));
router.get("/tutor/profile", member, endpoint(tutors.getTutor));
router.patch("/tutor/profile", member, endpoint(tutors.saveTutor));
router.post("/tutor/profile/resubmit", member, endpoint(tutors.resubmitTutor));
for (const resource of ["subjects", "service-areas", "availability"]) {
  router.get("/tutor/" + resource, member, endpoint(tutors.tutorResources(resource, false)));
  router.put("/tutor/" + resource, member, endpoint(tutors.tutorResources(resource, true)));
}
router.get("/admin/tutors", member, endpoint(tutors.listTutorApplications));
for (const [action, status] of [
  ["approve", "approved"],
  ["reject", "rejected"],
])
  router.post("/admin/tutors/:id/" + action, member, endpoint(tutors.reviewTutor(status)));
router.patch("/admin/tutors/:id/pay-rate", member, endpoint(tutors.reviewTutor(null)));

export default router;
