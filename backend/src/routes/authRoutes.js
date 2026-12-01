import express from "express";
const router = express.Router();

import {
  register,
  login,
  logout,
  getMe,
  changePassword,
  forgotPassword,
  resetPassword,
} from "../controllers/authController.js";
import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";

router.post("/register", register);
router.post("/login", login);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);

router.post("/logout", authMiddleware, logout);
router.get("/me", authMiddleware, getMe);
router.patch("/change-password", authMiddleware, changePassword);

router.get(
  "/manager-only",
  authMiddleware,
  roleMiddleware("MANAGER"),
  (req, res) => {
    res.json({
      message: "Chào quản lý! Bạn có quyền truy cập.",
    });
  },
);

export default router;
