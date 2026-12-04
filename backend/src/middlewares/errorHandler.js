import { ValidationError } from "../utils/validation.js";

export function handleError(error, req, res, next) {
  if (res.headersSent) return next(error);
  const reply = (status, code, message) => res.status(status).json({ error: { code, message } });
  if (error instanceof ValidationError) return reply(error.status, error.code, error.message);
  if (error.type === "entity.parse.failed") return reply(400, "INVALID_JSON", "JSON không hợp lệ");
  if (error.type === "entity.too.large") return reply(413, "PAYLOAD_TOO_LARGE", "Dữ liệu quá lớn");
  if (
    ["ER_DUP_ENTRY", "ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT", "ER_ROW_IS_REFERENCED_2"].includes(
      error.code,
    )
  )
    return reply(409, "CONFLICT", "Dữ liệu bị trùng, đang được dùng hoặc đang được cập nhật");
  if (
    [
      "ER_NO_REFERENCED_ROW_2",
      "ER_CHECK_CONSTRAINT_VIOLATED",
      "ER_DATA_TOO_LONG",
      "ER_WARN_DATA_OUT_OF_RANGE",
    ].includes(error.code)
  )
    return reply(400, "INVALID_INPUT", "Dữ liệu ngoài phạm vi cho phép");
  if (
    [
      "ECONNREFUSED",
      "ETIMEDOUT",
      "ER_ACCESS_DENIED_ERROR",
      "ENOTFOUND",
      "ER_NO_SUCH_TABLE",
      "ER_BAD_FIELD_ERROR",
    ].includes(error.code)
  )
    return reply(503, "UNAVAILABLE", "Database chưa sẵn sàng hoặc chưa khớp schema Final");
  console.error("API internal error", { method: req.method, code: error.code ?? "UNEXPECTED" });
  return reply(500, "INTERNAL_ERROR", "Không thể xử lý yêu cầu");
}
