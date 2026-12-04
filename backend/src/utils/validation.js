export class ValidationError extends Error {
  constructor(message, code = "INVALID_INPUT", status = 400) {
    super(message);
    this.name = "ValidationError";
    this.code = code;
    this.status = status;
  }
}

export function failValidation(message, code = "INVALID_INPUT", status = 400) {
  throw new ValidationError(message, code, status);
}

export function requireObject(body, message = "Dữ liệu gửi lên không hợp lệ") {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    failValidation(message);
  }
  return body;
}

export function requireNonEmptyString(value, fieldLabel, maxLen = 255) {
  if (typeof value !== "string" || !value.trim()) {
    failValidation(`${fieldLabel} không được để trống`);
  }
  const trimmed = value.trim();
  if ([...trimmed].length > maxLen) {
    failValidation(`${fieldLabel} không được vượt quá ${maxLen} ký tự`);
  }
  return trimmed;
}

export function optionalTrimmedString(value, fieldLabel, maxLen = 255) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") {
    failValidation(`${fieldLabel} phải là chuỗi ký tự`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    failValidation(`${fieldLabel} không được chỉ chứa khoảng trắng`);
  }
  if ([...trimmed].length > maxLen) {
    failValidation(`${fieldLabel} không được vượt quá ${maxLen} ký tự`);
  }
  return trimmed;
}

export function requirePositiveInt(value, fieldLabel, max = Number.MAX_SAFE_INTEGER) {
  const num = typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value;
  if (!Number.isSafeInteger(num) || num < 1 || num > max) {
    failValidation(`${fieldLabel} không hợp lệ`);
  }
  return num;
}

export function requireEnum(value, allowed, fieldLabel) {
  if (!allowed.includes(value)) {
    failValidation(`${fieldLabel} không hợp lệ`);
  }
  return value;
}

export function requireClockTime(value, fieldLabel = "Giờ") {
  if (typeof value !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)) {
    failValidation(`${fieldLabel} không hợp lệ (định dạng HH:MM)`);
  }
  return value.length === 5 ? `${value}:00` : value;
}

export function timeToSeconds(hhmmss) {
  const [h, m, s = "0"] = String(hhmmss).split(":");
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

export function requireIsoDate(value, fieldLabel = "Ngày") {
  if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) {
    failValidation(`${fieldLabel} không hợp lệ (định dạng YYYY-MM-DD)`);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    failValidation(`${fieldLabel} không tồn tại`);
  }
  return value;
}
