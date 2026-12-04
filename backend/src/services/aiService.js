import { assert, text } from "../utils/apiUtils.js";
import * as model from "../models/aiUsageModel.js";
import { getSetting } from "../models/adminModel.js";
import { audit } from "../models/auditModel.js";

export function aiKey(headers) {
  const key = text(headers["idempotency-key"], "Idempotency-Key", 100);
  assert(/^[A-Za-z0-9_-]{8,100}$/.test(key), "Idempotency-Key không hợp lệ");
  return key;
}

// Gọi sau khi khóa báo cáo, nhu cầu hoặc phiên chat. Lượt đã gửi provider vẫn được tính nếu provider lỗi.
export async function reserveAi(conn, actor, token, feature, entity, entityId, key) {
  assert(
    !(await model.priorAiAttempt(conn, actor?.id ?? null, entity, entityId, key)),
    "Yêu cầu AI đã được xử lý hoặc đang chạy",
    409,
    "AI_DUPLICATE",
  );
  const limit = (await getSetting(conn, "ai_daily_limit")) ?? 20;
  assert(
    await model.reserveUsage(conn, actor?.id ?? null, token, feature, limit),
    "Đã hết lượt AI hôm nay",
    429,
    "AI_QUOTA",
  );
  await audit(conn, actor, "ai.reserved", entity, entityId, null, { key, feature });
}

export async function aiReply(feature, input) {
  const mode = process.env.AI_MODE ?? "mock";
  if (mode === "mock") {
    const answer =
      feature === "report"
        ? "[Mô phỏng] Nội dung buổi học: " + input
        : feature === "match"
          ? "[Mô phỏng] Ứng viên đạt các điều kiện lọc và điểm phù hợp đã tính."
          : "[Mô phỏng] Bạn có thể bắt đầu bằng việc chọn môn học, khối lớp và lịch mong muốn để tìm gia sư.";
    return { mode, text: [...answer].slice(0, feature === "chat" ? 2000 : 10000).join("") };
  }
  const { AI_CHAT_URL: url, AI_MODEL: model, AI_API_KEY: key } = process.env;
  assert(
    mode === "live" && url?.startsWith("https://") && model && key,
    "Dịch vụ AI chưa cấu hình",
    503,
    "AI_UNAVAILABLE",
  );
  try {
    const response = await fetch(url, {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({
        model,
        max_tokens: 600,
        messages: [
          {
            role: "system",
            content:
              "Trợ lý Gia sư 2T. Trả lời tiếng Việt, chỉ tư vấn học tập và giải thích dữ liệu được cấp. Không tự thực hiện hành động.",
          },
          { role: "user", content: feature + "\n" + input },
        ],
      }),
    });
    if (!response.ok) throw Error();
    const result = (await response.json()).choices?.[0]?.message?.content?.trim();
    if (typeof result !== "string" || !result) throw Error();
    return { mode, text: [...result].slice(0, feature === "chat" ? 2000 : 10000).join("") };
  } catch {
    assert(false, "Dịch vụ AI chưa trả được kết quả", 503, "AI_UNAVAILABLE");
  }
}
