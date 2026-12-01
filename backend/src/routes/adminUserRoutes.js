import express from "express";

import {
  createStaff,
  getUsers,
  patchUserStatus,
  putUserRoles,
} from "../controllers/adminUserController.js";

import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";

const router = express.Router();

router.post("/staff", authMiddleware, roleMiddleware("MANAGER"), createStaff);
router.get("/users", authMiddleware, roleMiddleware("MANAGER"), getUsers);
router.patch(
  "/users/:id/status",
  authMiddleware,
  roleMiddleware("MANAGER"),
  patchUserStatus,
);
router.put(
  "/users/:id/roles",
  authMiddleware,
  roleMiddleware("MANAGER"),
  putUserRoles,
);

export default router;
