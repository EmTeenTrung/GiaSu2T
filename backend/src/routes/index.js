import { Router } from "express";
import { requireObject } from "../utils/validation.js";
import authRoutes from "./authRoutes.js";
import catalogRoutes from "./catalogRoutes.js";
import tutorsRoutes from "./tutorsRoutes.js";
import studentsRoutes from "./studentsRoutes.js";
import matchingRoutes from "./matchingRoutes.js";
import classesRoutes from "./classesRoutes.js";
import sessionsRoutes from "./sessionsRoutes.js";
import changeRequestsRoutes from "./changeRequestsRoutes.js";
import invoicesRoutes from "./invoicesRoutes.js";
import payrollRoutes from "./payrollRoutes.js";
import reportsRoutes from "./reportsRoutes.js";
import reviewsRoutes from "./reviewsRoutes.js";
import chatRoutes from "./chatRoutes.js";
import notificationsRoutes from "./notificationsRoutes.js";
import adminRoutes from "./adminRoutes.js";

const router = Router();

router.use((req, res, next) => {
  if (req.body !== undefined) requireObject(req.body);
  next();
});

router.use(authRoutes);
router.use(catalogRoutes);
router.use(tutorsRoutes);
router.use(studentsRoutes);
router.use(matchingRoutes);
router.use(classesRoutes);
router.use(sessionsRoutes);
router.use(changeRequestsRoutes);
router.use(invoicesRoutes);
router.use(payrollRoutes);
router.use(reportsRoutes);
router.use(reviewsRoutes);
router.use(chatRoutes);
router.use(notificationsRoutes);
router.use(adminRoutes);

export default router;
