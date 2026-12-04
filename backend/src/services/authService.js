import jwt from "jsonwebtoken";
import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { pool, transaction } from "../models/database.js";
import * as users from "../models/authModel.js";
import { audit } from "../models/auditModel.js";
import { assert, choice, id, jsonArray, permit, profileContact, sqlMs, text } from "../utils/apiUtils.js";
import { requireObject } from "../utils/validation.js";
import { saveTutorProfile } from "./tutorsService.js";

const derivePasswordKey = promisify(scrypt);
const fallbackSalt = randomBytes(16).toString("hex");
const MAX_FAILED_LOGINS = 5;
const LOGIN_LOCK_SECONDS = 15 * 60;

export async function hashPassword(password) {
  assert(
    typeof password === "string" && password.length >= 6 && password.length <= 128,
    "Mật khẩu phải dài từ 6 đến 128 ký tự",
  );
  const salt = randomBytes(16).toString("hex");
  const passwordKey = await derivePasswordKey(password, salt, 64);
  return "scrypt$" + salt + "$" + passwordKey.toString("hex");
}

async function verifyPassword(password, storedHash) {
  const parsedHash = /^scrypt\$([0-9a-f]{32})\$([0-9a-f]{128})$/.exec(storedHash ?? "");
  // Vẫn chạy scrypt khi không tìm thấy tài khoản để giảm khác biệt thời gian trả lời.
  const candidateKey = await derivePasswordKey(password, parsedHash?.[1] ?? fallbackSalt, 64);
  if (!parsedHash) return false;
  const storedKey = Buffer.from(parsedHash[2], "hex");
  return timingSafeEqual(candidateKey, storedKey);
}

function jwtSecret() {
  const secret = process.env.JWT_SECRET;
  assert(secret?.length >= 32, "Thiếu cấu hình xác thực", 503, "UNAVAILABLE");
  return secret;
}

function email(value) {
  const address = text(value, "email", 190).toLowerCase();
  assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address), "Email không hợp lệ");
  return address;
}

function publicUser(account) {
  const { id, email, full_name, phone, avatar_url, role, must_change_password } = account;
  return {
    id: String(id),
    email,
    full_name,
    phone,
    avatar_url,
    role,
    status: account.status,
    created_at: account.created_at,
    must_change_password: Boolean(must_change_password),
  };
}

function canUseAccount(account) {
  if (!account || account.deleted_at || account.status !== "active") return false;
  return !account.locked_until || sqlMs(account.locked_until) <= Date.now();
}

export async function login({ body }) {
  const address = email(body.email);
  const password = body.password;
  assert(
    typeof password === "string" && password.length <= 128,
    "Thông tin đăng nhập không hợp lệ",
    401,
    "INVALID_LOGIN",
  );
  const secret = jwtSecret();
  const accountSnapshot = await users.findByEmail(pool, address);
  const passwordMatches = await verifyPassword(password, accountSnapshot?.password_hash);
  // Tính hash trước khi giữ khóa. Đọc lại sau khi khóa để không đăng nhập bằng mật khẩu vừa bị đổi.
  const account = await transaction(async (conn) => {
    const lockedAccount = await users.findByEmail(conn, address, true);
    if (!canUseAccount(lockedAccount) || lockedAccount.password_hash !== accountSnapshot?.password_hash) {
      return null;
    }
    if (!passwordMatches) {
      const failedAttempts = (lockedAccount.locked_until ? 0 : lockedAccount.failed_logins) + 1;
      const lockSeconds = failedAttempts >= MAX_FAILED_LOGINS ? LOGIN_LOCK_SECONDS : 0;
      await users.recordLoginFailure(conn, lockedAccount.id, failedAttempts, lockSeconds);
      // Trả null để transaction ghi lượt sai. Lỗi HTTP được tạo sau khi commit.
      return null;
    }
    await users.recordLoginSuccess(conn, lockedAccount.id);
    return lockedAccount;
  });
  assert(account, "Thông tin đăng nhập không hợp lệ", 401, "INVALID_LOGIN");
  const token = jwt.sign({ issued_ms: Date.now() }, secret, {
    algorithm: "HS256",
    issuer: "giasu2t-final",
    subject: String(account.id),
    jwtid: randomUUID(),
    expiresIn: "20m",
  });
  return { token, user: publicUser(account) };
}

export async function authenticate(authorization, allowPasswordChange = false) {
  const secret = jwtSecret();
  let claims;
  try {
    claims = jwt.verify(authorization?.match(/^Bearer (\S+)$/)?.[1], secret, {
      algorithms: ["HS256"],
      issuer: "giasu2t-final",
    });
  } catch {
    assert(false, "Phiên đăng nhập không hợp lệ", 401, "UNAUTHENTICATED");
  }
  const account = await users.findById(pool, id(claims.sub));
  assert(
    canUseAccount(account) && !(await users.isRevoked(pool, account.id, claims.jti, claims.issued_ms)),
    "Phiên đăng nhập không hợp lệ",
    401,
    "UNAUTHENTICATED",
  );
  assert(
    allowPasswordChange || !account.must_change_password,
    "Cần đổi mật khẩu trước khi tiếp tục",
    403,
    "PASSWORD_CHANGE_REQUIRED",
  );
  return { ...publicUser(account), session: { jti: claims.jti, exp: claims.exp } };
}

export const me = ({ actor }) => publicUser(actor);

export function updateProfile({ actor, body }) {
  const { fullName, phone } = profileContact(body);
  return transaction(async (conn) => {
    await users.updateProfile(conn, actor.id, fullName, phone);
    await audit(conn, actor, "account.profile_updated", "user", actor.id);
    return publicUser({ ...actor, full_name: fullName, phone });
  });
}

export async function logout({ actor }) {
  await users.revokeToken(pool, actor.id, actor.session.jti, actor.session.exp);
  return { logged_out: true };
}

export async function changePassword({ actor, body }) {
  const oldPassword = body.current_password;
  assert(typeof oldPassword === "string" && oldPassword.length <= 128, "Mật khẩu hiện tại không hợp lệ");
  const account = await users.findByEmail(pool, actor.email);
  assert(
    await verifyPassword(oldPassword, account?.password_hash),
    "Mật khẩu hiện tại không hợp lệ",
    403,
    "INVALID_PASSWORD",
  );
  const hash = await hashPassword(body.new_password);
  return transaction(async (conn) => {
    const latest = await users.findByEmail(conn, actor.email, true);
    assert(latest?.password_hash === account.password_hash, "Mật khẩu đã thay đổi", 409, "CONFLICT");
    await users.replacePassword(conn, actor.id, hash);
    await audit(conn, actor, "password.changed", "user", actor.id, null, { at: Date.now() });
    return { changed: true };
  });
}

export async function createAccount({ actor, body }) {
  permit(actor, "admin");
  const role = choice(body.role, ["parent", "tutor"], "role");
  const hash = await hashPassword(body.password);
  return transaction(async (conn) => {
    const userId = await users.createAccount(
      conn,
      email(body.email),
      hash,
      text(body.full_name, "full_name", 150),
      role,
    );
    await audit(conn, actor, "account.created", "user", userId, null, { role });
    return { id: userId, role };
  });
}

export async function register({ body }) {
  const role = choice(body.role, ["parent", "tutor"], "role");
  const address = email(body.email);
  const { fullName, phone } = profileContact(body);
  let profile = null;
  let subjectIds = null;
  if (role === "tutor") {
    profile = requireObject(body.tutor_profile);
    subjectIds = jsonArray(profile.subject_ids, id, 100, 1);
  }
  const passwordHash = await hashPassword(body.password);
  // Nếu hồ sơ gia sư không hợp lệ thì rollback cả tài khoản vừa tạo.
  return transaction(async (conn) => {
    let userId;
    try {
      userId = await users.createAccount(conn, address, passwordHash, fullName, role, phone);
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") {
        assert(false, "Email đã được đăng ký", 409, "EMAIL_IN_USE");
      }
      throw error;
    }
    if (profile) await saveTutorProfile(conn, userId, profile, subjectIds);
    await audit(conn, { id: userId }, "account.registered", "user", userId, null, { role });
    return { id: userId, role, ...(profile ? { tutor_status: "pending" } : {}) };
  });
}
