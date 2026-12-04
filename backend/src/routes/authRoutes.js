import { Router } from "express";
import { endpoint } from "../controllers/httpController.js";
import { auth, rateLimit } from "../middlewares/authMiddleware.js";
import * as account from "../services/authService.js";
import * as admin from "../services/adminService.js";

const router = Router();
const member = auth();
const allowPasswordChange = auth(true);

router.post("/auth/login", rateLimit(30, 900000), endpoint(account.login));
router.post("/auth/register", rateLimit(20, 900000), endpoint(account.register, 201));
router.get("/auth/me", allowPasswordChange, endpoint(account.me));
router.patch("/auth/me", member, endpoint(account.updateProfile));
router.post("/auth/logout", allowPasswordChange, endpoint(account.logout));
router.post("/auth/change-password", allowPasswordChange, endpoint(account.changePassword));
router.post("/admin/users", member, endpoint(account.createAccount, 201));
router.get("/admin/users", member, endpoint(admin.adminList("users")));
router.patch("/admin/users/:id", member, endpoint(admin.updateUser));

export default router;
