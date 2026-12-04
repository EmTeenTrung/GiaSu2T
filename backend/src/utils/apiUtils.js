import { randomBytes } from "node:crypto";
import { failValidation, optionalTrimmedString, requireNonEmptyString, requirePositiveInt, requireIsoDate } from "./validation.js";

export {
  requireEnum as choice,
  requireNonEmptyString as text,
  optionalTrimmedString as optional,
  requireClockTime as clock,
  requirePositiveInt as integer,
  requireIsoDate as date,
} from "./validation.js";

export function assert(ok, message, status = 400, code = "INVALID_INPUT") {
  if (!ok) failValidation(message, code, status);
}

export function profileContact(body) {
  const fullName = requireNonEmptyString(body.full_name, "full_name", 150);
  const phone = optionalTrimmedString(body.phone, "phone", 15);
  assert(!phone || /^(0|\+84)[0-9]{9}$/.test(phone), "Số điện thoại không hợp lệ");
  return { fullName, phone };
}

export function found(row) {
  assert(row, "Không tìm thấy dữ liệu", 404, "NOT_FOUND");
  return row;
}

export function permit(actor, ...roles) {
  assert(actor, "Cần đăng nhập", 401, "UNAUTHENTICATED");
  assert(roles.includes(actor.role), "Không đủ quyền", 403, "FORBIDDEN");
}

export function id(value) {
  const string = String(value ?? "");
  assert(
    /^[1-9]\d{0,18}$/.test(string) &&
      BigInt(string) <= 9223372036854775807n &&
      (typeof value !== "number" || Number.isSafeInteger(value)),
    "ID không hợp lệ",
  );
  return string;
}

export const nullableId = (value) => (value == null ? null : id(value));

export const same = (a, b) => a != null && b != null && String(a) === String(b);

export const code = (prefix) => prefix + "-" + randomBytes(9).toString("hex");

export function pagination(query) {
  const page = requirePositiveInt(query.page ?? 1, "page", 1000000);
  const page_size = requirePositiveInt(query.page_size ?? 20, "page_size", 100);
  return { page, page_size, offset: (page - 1) * page_size };
}

export function listed(rows, { page, page_size }, total = rows.length) {
  return { data: rows, meta: { page, page_size, total: Number(total) } };
}

export function jsonArray(value, validate, limit = 50, min = 0) {
  assert(Array.isArray(value) && value.length >= min && value.length <= limit, "Danh sách không hợp lệ");
  return value.map(validate);
}

export function cents(value, scale = 12, signed = false) {
  const s = String(value ?? "");
  const re = new RegExp((signed ? "^-?" : "^") + "\\d{1," + (scale - 2) + "}(?:\\.\\d{1,2})?$");
  assert(re.test(s), "Số tiền không hợp lệ");
  const [whole, fraction = ""] = s.replace(/^-/, "").split(".");
  const result = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  return s.startsWith("-") ? -result : result;
}

export function decimal(value) {
  const sign = value < 0n ? "-" : "";
  const absolute = value < 0n ? -value : value;
  return sign + absolute / 100n + "." + String(absolute % 100n).padStart(2, "0");
}

export function month(value) {
  const day = requireIsoDate(value, "period_month");
  assert(day.endsWith("-01"), "Kỳ phải bắt đầu ngày đầu tháng");
  return day;
}

export function dateTime(value) {
  assert(
    typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d)$/.test(value),
    "Dùng thời điểm ISO 8601 kèm múi giờ",
  );
  requireIsoDate(value.slice(0, 10), "Ngày");
  assert(
    +value.slice(11, 13) < 24 && +value.slice(14, 16) < 60 && +value.slice(17, 19) < 60,
    "Giờ không hợp lệ",
  );
  const timestamp = Date.parse(value);
  assert(Number.isFinite(timestamp), "Thời điểm không hợp lệ");
  return localSql(timestamp);
}

export const localSql = (timestamp) =>
  new Date(timestamp + 25200000).toISOString().slice(0, 19).replace("T", " ");

export const sqlMs = (value) => Date.parse(value.replace(" ", "T") + "+07:00");

export const timeDto = (value) =>
  typeof value === "string" && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value)
    ? value.replace(" ", "T") + "+07:00"
    : value;
