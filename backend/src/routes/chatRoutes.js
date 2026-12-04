import { Router } from "express";
import { endpoint } from "../controllers/httpController.js";
import { auth, rateLimit } from "../middlewares/authMiddleware.js";
import * as chat from "../services/chatService.js";

const router = Router();
const optionalAccount = auth(false, true);

router.post("/chat-sessions", optionalAccount, rateLimit(25, 3600000), endpoint(chat.createChat, 201));
router.get("/chat-sessions/:id/messages", optionalAccount, endpoint(chat.listChat));
router.post(
  "/chat-sessions/:id/messages",
  optionalAccount,
  rateLimit(60, 3600000),
  endpoint(chat.chatMessage, 201),
);

export default router;
