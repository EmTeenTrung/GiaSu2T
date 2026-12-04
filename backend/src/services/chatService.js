import { randomBytes } from "node:crypto";
import { pool, transaction } from "../models/database.js";
import * as model from "../models/chatModel.js";
import { aiReply, aiKey, reserveAi } from "./aiService.js";
import { assert, found, id, text, pagination, listed } from "../utils/apiUtils.js";

export async function createChat({ actor }) {
  const token = actor ? null : randomBytes(32).toString("hex");
  const chatId = await model.createChat(pool, actor?.id ?? null, token);
  return { id: chatId, guest_token: token };
}
const guestToken = (actor, headers) => {
  if (actor) return null;
  const token = headers["x-guest-token"];
  assert(
    typeof token === "string" && /^[a-f0-9]{64}$/.test(token),
    "Thiếu mã phiên khách",
    401,
    "UNAUTHENTICATED",
  );
  return token;
};

export async function listChat({ actor, params, headers, query }) {
  const chatId = id(params.id),
    token = guestToken(actor, headers),
    page = pagination(query);
  found(await model.chat(pool, chatId, actor?.id ?? null, token));
  const { rows, total } = await model.chatMessages(pool, chatId, page);
  return listed(rows, page, total);
}

export async function chatMessage({ actor, params, headers, body }) {
  const chatId = id(params.id),
    token = guestToken(actor, headers),
    key = aiKey(headers),
    content = text(body.content, "content", 500);
  const context = await transaction(async (conn) => {
    found(await model.chat(conn, chatId, actor?.id ?? null, token, true));
    await reserveAi(conn, actor, token, "chat", "chat_session", chatId, key);
    return (await model.chatMessages(conn, chatId, { page_size: 6, offset: 0 })).rows
      .reverse()
      .map(({ role, content }) => ({ role, content }));
  });
  const reply = await aiReply("chat", JSON.stringify({ context, question: content }));
  return transaction(async (conn) => {
    found(await model.chat(conn, chatId, actor?.id ?? null, token, true));
    await model.insertChatMessages(conn, chatId, content, reply.text, reply.mode);
    return { reply: reply.text, ai_mode: reply.mode };
  });
}
