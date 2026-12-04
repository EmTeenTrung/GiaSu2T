export function isValidEmail(email) {
  if (!email) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim());
}

export function isValidPhone(phone) {
  if (!phone) return false;
  // Khớp ràng buộc CHECK chk_users_phone / chk_leads_phone trong SQL
  return /^(0|\+84)[0-9]{9}$/.test(String(phone).trim());
}

export function isValidGrade(grade) {
  const num = Number(grade);
  return Number.isInteger(num) && num >= 1 && num <= 12;
}

export function isPositiveNumber(value) {
  const num = Number(value);
  return !Number.isNaN(num) && num > 0;
}

export function validateRequired(value) {
  return String(value ?? '').trim().length > 0;
}