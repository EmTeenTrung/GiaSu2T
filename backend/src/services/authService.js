import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import db from "../config/database.js";
import userModel, { writeAuditLog } from "../models/userModel.js";

const VALID_USER_STATUSES = ["ACTIVE", "LOCKED", "INACTIVE"];
const VALID_ROLE_NAMES = ["MANAGER", "STAFF", "PARENT", "TUTOR"];
const RESET_TOKEN_TTL_MINUTES = 15;
const RESET_RATE_LIMIT_MAX = 3;

const signAccessToken = (user) => {
  return jwt.sign(
    {
      userId: user.user_id,
      roles: user.roles,
      issuedAtMs: Date.now(),
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || "1d",
    },
  );
};

// Đăng ký công khai dành cho PARENT (transaction: users + user_roles + parent_profiles)
const registerParent = async ({
  username,
  password,
  fullName,
  email,
  phone,
  occupation,
  address,
  meta,
}) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [roleRows] = await connection.execute(
      "SELECT role_id FROM roles WHERE role_name = 'PARENT' LIMIT 1",
    );
    if (roleRows.length === 0) {
      throw new Error("Role PARENT chưa được khởi tạo trong database");
    }
    const parentRoleId = roleRows[0].role_id;

    const passwordHash = await bcrypt.hash(password, 10);

    const [userRes] = await connection.execute(
      `
        INSERT INTO users (
          username,
          email,
          phone,
          password_hash,
          full_name,
          status,
          must_change_password
        )
        VALUES (?, ?, ?, ?, ?, 'ACTIVE', FALSE)
      `,
      [username, email || null, phone || null, passwordHash, fullName],
    );

    const userId = userRes.insertId;

    await connection.execute(
      `
        INSERT INTO user_roles (user_id, role_id, assigned_by)
        VALUES (?, ?, NULL)
      `,
      [userId, parentRoleId],
    );

    const [parentRes] = await connection.execute(
      `
        INSERT INTO parent_profiles (user_id, occupation, address)
        VALUES (?, ?, ?)
      `,
      [userId, occupation || null, address || null],
    );

    await writeAuditLog(connection, {
      userId,
      action: "REGISTER_PARENT",
      entityType: "USER",
      entityId: userId,
      newValues: { username, roles: ["PARENT"], parentId: parentRes.insertId },
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    await connection.commit();

    return {
      userId,
      parentId: parentRes.insertId,
      username,
      fullName,
      roles: ["PARENT"],
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Đăng nhập
const loginUser = async ({ username, password }) => {
  const user = await userModel.findByUsername(username);

  if (!user) {
    return { status: "INVALID_CREDENTIALS" };
  }

  if (user.status === "LOCKED") {
    return { status: "ACCOUNT_LOCKED" };
  }

  if (user.status !== "ACTIVE") {
    return { status: "ACCOUNT_INACTIVE" };
  }

  if (!user.roles || user.roles.length === 0) {
    return { status: "NO_ROLES" };
  }

  const isMatch = await bcrypt.compare(password, user.password_hash);
  if (!isMatch) {
    return { status: "INVALID_CREDENTIALS" };
  }

  await db.execute("UPDATE users SET last_login_at = NOW() WHERE user_id = ?", [
    user.user_id,
  ]);

  const token = signAccessToken(user);

  return {
    status: "OK",
    token,
    user: {
      userId: user.user_id,
      username: user.username,
      fullName: user.full_name,
      email: user.email,
      phone: user.phone,
      roles: user.roles,
      permissions: user.permissions,
      mustChangePassword: user.must_change_password,
    },
  };
};

// Đăng xuất: thu hồi các JWT đã cấp trước thời điểm hiện tại
const logoutUser = async (userId, meta) => {
  await writeAuditLog(db, {
    userId,
    action: "LOGOUT",
    entityType: "USER_SESSION",
    entityId: userId,
    newValues: { revokedAfterMs: Date.now() },
    ipAddress: meta?.ipAddress,
    userAgent: meta?.userAgent,
  });
};

// Lấy thông tin đầy đủ tài khoản hiện tại
const getCurrentUserProfile = async (userId) => {
  const user = await userModel.findById(userId);
  if (!user) return null;

  let staffProfile = null;
  if (user.roles.includes("STAFF")) {
    const [sRows] = await db.execute(
      `
        SELECT staff_id, employee_code, position, hired_at
        FROM staff_profiles
        WHERE user_id = ?
        LIMIT 1
      `,
      [userId],
    );
    staffProfile = sRows[0] || null;
  }

  let parentProfile = null;
  if (user.roles.includes("PARENT")) {
    const [pRows] = await db.execute(
      `
        SELECT parent_id, occupation, address
        FROM parent_profiles
        WHERE user_id = ?
        LIMIT 1
      `,
      [userId],
    );
    parentProfile = pRows[0] || null;
  }

  return {
    userId: user.user_id,
    username: user.username,
    fullName: user.full_name,
    email: user.email,
    phone: user.phone,
    avatarUrl: user.avatar_url,
    status: user.status,
    mustChangePassword: user.must_change_password,
    roles: user.roles,
    permissions: user.permissions,
    lastLoginAt: user.last_login_at,
    staffProfile,
    parentProfile,
  };
};

// Đổi mật khẩu (vô hiệu hóa các phiên cũ)
const changeUserPassword = async ({ userId, currentPassword, newPassword, meta }) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      "SELECT user_id, password_hash, status FROM users WHERE user_id = ? LIMIT 1 FOR UPDATE",
      [userId],
    );

    if (rows.length === 0) {
      await connection.rollback();
      return { status: "NOT_FOUND" };
    }

    const user = rows[0];
    if (user.status !== "ACTIVE") {
      await connection.rollback();
      return { status: "ACCOUNT_NOT_ACTIVE" };
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password_hash);
    if (!isMatch) {
      await connection.rollback();
      return { status: "WRONG_CURRENT_PASSWORD" };
    }

    const newHash = await bcrypt.hash(newPassword, 10);

    await connection.execute(
      `
        UPDATE users
        SET password_hash = ?,
            must_change_password = FALSE
        WHERE user_id = ?
      `,
      [newHash, userId],
    );

    await writeAuditLog(connection, {
      userId,
      action: "PASSWORD_CHANGED",
      entityType: "USER_SESSION",
      entityId: userId,
      newValues: { revokedAfterMs: Date.now() },
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    await connection.commit();
    return { status: "OK" };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Yêu cầu reset mật khẩu (không tiết lộ tài khoản tồn tại hay không)
const requestPasswordReset = async ({ identifier, meta }) => {
  const [rows] = await db.execute(
    `
      SELECT user_id, status
      FROM users
      WHERE username = ? OR email = ?
      LIMIT 1
    `,
    [identifier, identifier],
  );

  if (rows.length === 0 || rows[0].status !== "ACTIVE") {
    return { issued: false };
  }

  const userId = rows[0].user_id;

  // Giới hạn số lần yêu cầu reset trong 15 phút gần nhất
  const [rateRows] = await db.execute(
    `
      SELECT COUNT(*) AS recent_count
      FROM password_reset_tokens
      WHERE user_id = ?
        AND created_at >= DATE_SUB(NOW(), INTERVAL ? MINUTE)
    `,
    [userId, RESET_TOKEN_TTL_MINUTES],
  );

  if (rateRows[0].recent_count >= RESET_RATE_LIMIT_MAX) {
    return { issued: false, rateLimited: true };
  }

  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

  await db.execute(
    `
      INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
      VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))
    `,
    [userId, tokenHash, RESET_TOKEN_TTL_MINUTES],
  );

  await writeAuditLog(db, {
    userId,
    action: "PASSWORD_RESET_REQUESTED",
    entityType: "USER",
    entityId: userId,
    ipAddress: meta?.ipAddress,
    userAgent: meta?.userAgent,
  });

  // Không trả token thật trong response
  return { issued: true };
};

// Đặt lại mật khẩu bằng token một lần (vô hiệu hóa các phiên cũ)
const resetUserPassword = async ({ token, newPassword, meta }) => {
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [tokenRows] = await connection.execute(
      `
        SELECT
          token_id,
          user_id,
          used_at,
          (expires_at <= NOW()) AS is_expired
        FROM password_reset_tokens
        WHERE token_hash = ?
        LIMIT 1
        FOR UPDATE
      `,
      [tokenHash],
    );

    if (tokenRows.length === 0) {
      await connection.rollback();
      return { status: "INVALID_TOKEN" };
    }

    const tokenRecord = tokenRows[0];
    if (tokenRecord.used_at !== null || Boolean(tokenRecord.is_expired)) {
      await connection.rollback();
      return { status: "EXPIRED_OR_USED" };
    }

    const newHash = await bcrypt.hash(newPassword, 10);

    await connection.execute(
      `
        UPDATE users
        SET password_hash = ?,
            must_change_password = FALSE
        WHERE user_id = ?
      `,
      [newHash, tokenRecord.user_id],
    );

    await connection.execute(
      "UPDATE password_reset_tokens SET used_at = NOW() WHERE token_id = ?",
      [tokenRecord.token_id],
    );

    await writeAuditLog(connection, {
      userId: tokenRecord.user_id,
      action: "PASSWORD_RESET",
      entityType: "USER_SESSION",
      entityId: tokenRecord.user_id,
      newValues: { revokedAfterMs: Date.now() },
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    await connection.commit();
    return { status: "OK" };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// MANAGER tạo tài khoản STAFF (must_change_password = TRUE)
const createStaffAccount = async ({
  managerUserId,
  username,
  password,
  fullName,
  email,
  phone,
  employeeCode,
  position,
  hiredAt,
  meta,
}) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [roleRows] = await connection.execute(
      "SELECT role_id FROM roles WHERE role_name = 'STAFF' LIMIT 1",
    );
    if (roleRows.length === 0) {
      throw new Error("Role STAFF chưa được khởi tạo trong database");
    }
    const staffRoleId = roleRows[0].role_id;

    const passwordHash = await bcrypt.hash(password, 10);

    const [userRes] = await connection.execute(
      `
        INSERT INTO users (
          username,
          email,
          phone,
          password_hash,
          full_name,
          status,
          must_change_password
        )
        VALUES (?, ?, ?, ?, ?, 'ACTIVE', TRUE)
      `,
      [username, email || null, phone || null, passwordHash, fullName],
    );

    const userId = userRes.insertId;

    await connection.execute(
      `
        INSERT INTO user_roles (user_id, role_id, assigned_by)
        VALUES (?, ?, ?)
      `,
      [userId, staffRoleId, managerUserId],
    );

    const [staffRes] = await connection.execute(
      `
        INSERT INTO staff_profiles (user_id, employee_code, position, hired_at)
        VALUES (?, ?, ?, ?)
      `,
      [userId, employeeCode, position || null, hiredAt || null],
    );

    await writeAuditLog(connection, {
      userId: managerUserId,
      action: "CREATE_STAFF",
      entityType: "USER",
      entityId: userId,
      newValues: {
        username,
        employeeCode,
        position: position || null,
        roles: ["STAFF"],
      },
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    await connection.commit();

    return {
      userId,
      staffId: staffRes.insertId,
      username,
      fullName,
      employeeCode,
      roles: ["STAFF"],
      mustChangePassword: true,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// MANAGER xem danh sách user
const listUsers = async ({ role, status, page, limit }) => {
  const conditions = [];
  const params = [];

  if (status) {
    conditions.push("u.status = ?");
    params.push(status);
  }
  if (role) {
    conditions.push(
      "EXISTS (SELECT 1 FROM user_roles ur2 JOIN roles r2 ON ur2.role_id = r2.role_id WHERE ur2.user_id = u.user_id AND r2.role_name = ?)",
    );
    params.push(role);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const offset = (page - 1) * limit;

  const [countRows] = await db.query(
    `SELECT COUNT(*) AS total FROM users u ${whereClause}`,
    params,
  );
  const total = countRows[0].total;

  const [rows] = await db.query(
    `
      SELECT
        u.user_id AS userId,
        u.username,
        u.full_name AS fullName,
        u.email,
        u.phone,
        u.status,
        u.must_change_password AS mustChangePassword,
        u.last_login_at AS lastLoginAt,
        u.created_at AS createdAt,
        GROUP_CONCAT(r.role_name ORDER BY r.role_id SEPARATOR ',') AS rolesCsv
      FROM users u
      LEFT JOIN user_roles ur ON u.user_id = ur.user_id
      LEFT JOIN roles r ON ur.role_id = r.role_id
      ${whereClause}
      GROUP BY u.user_id
      ORDER BY u.user_id DESC
      LIMIT ? OFFSET ?
    `,
    [...params, limit, offset],
  );

  const data = rows.map((row) => ({
    userId: row.userId,
    username: row.username,
    fullName: row.fullName,
    email: row.email,
    phone: row.phone,
    status: row.status,
    mustChangePassword: Boolean(row.mustChangePassword),
    lastLoginAt: row.lastLoginAt,
    createdAt: row.createdAt,
    roles: row.rolesCsv ? row.rolesCsv.split(",") : [],
  }));

  return { total, data };
};

// Kiểm tra số lượng MANAGER đang ACTIVE khác ngoài targetUserId
const countOtherActiveManagers = async (conn, excludeUserId) => {
  const [rows] = await conn.execute(
    `
      SELECT COUNT(DISTINCT u.user_id) AS cnt
      FROM users u
      JOIN user_roles ur ON u.user_id = ur.user_id
      JOIN roles r ON ur.role_id = r.role_id
      WHERE r.role_name = 'MANAGER'
        AND u.status = 'ACTIVE'
        AND u.user_id <> ?
      FOR UPDATE
    `,
    [excludeUserId],
  );
  return rows[0].cnt;
};

// MANAGER cập nhật trạng thái user (bảo vệ MANAGER cuối cùng)
const updateUserStatus = async ({ managerUserId, targetUserId, nextStatus, meta }) => {
  if (!VALID_USER_STATUSES.includes(nextStatus)) {
    return { status: "INVALID_STATUS" };
  }

  if (Number(managerUserId) === Number(targetUserId) && nextStatus !== "ACTIVE") {
    return { status: "CANNOT_LOCK_SELF" };
  }

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [userRows] = await connection.execute(
      "SELECT user_id, status FROM users WHERE user_id = ? LIMIT 1 FOR UPDATE",
      [targetUserId],
    );
    if (userRows.length === 0) {
      await connection.rollback();
      return { status: "NOT_FOUND" };
    }

    const oldStatus = userRows[0].status;
    const { roles } = await userModel.getRolesAndPermissionsByUserId(
      connection,
      targetUserId,
    );

    if (roles.includes("MANAGER") && nextStatus !== "ACTIVE") {
      const otherManagers = await countOtherActiveManagers(connection, targetUserId);
      if (otherManagers === 0) {
        await connection.rollback();
        return { status: "LAST_MANAGER_PROTECTED" };
      }
    }

    await connection.execute("UPDATE users SET status = ? WHERE user_id = ?", [
      nextStatus,
      targetUserId,
    ]);

    await writeAuditLog(connection, {
      userId: managerUserId,
      action: "UPDATE_USER_STATUS",
      entityType: "USER",
      entityId: targetUserId,
      oldValues: { status: oldStatus },
      newValues: { status: nextStatus },
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    if (nextStatus !== "ACTIVE") {
      await writeAuditLog(connection, {
        userId: managerUserId,
        action: "SESSION_REVOKED",
        entityType: "USER_SESSION",
        entityId: targetUserId,
        newValues: { revokedAfterMs: Date.now(), reason: `STATUS_${nextStatus}` },
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
      });
    }

    await connection.commit();
    return { status: "OK", oldStatus, nextStatus };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// MANAGER cập nhật roles[] cho user (transaction, bảo vệ MANAGER cuối cùng)
const updateUserRoles = async ({ managerUserId, targetUserId, nextRoles, meta }) => {
  const uniqueRoles = [...new Set(nextRoles.map((r) => String(r).trim().toUpperCase()))];
  if (
    uniqueRoles.length === 0 ||
    uniqueRoles.some((r) => !VALID_ROLE_NAMES.includes(r))
  ) {
    return { status: "INVALID_ROLES" };
  }

  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [userRows] = await connection.execute(
      "SELECT user_id, status FROM users WHERE user_id = ? LIMIT 1 FOR UPDATE",
      [targetUserId],
    );
    if (userRows.length === 0) {
      await connection.rollback();
      return { status: "NOT_FOUND" };
    }

    const { roles: oldRoles } = await userModel.getRolesAndPermissionsByUserId(
      connection,
      targetUserId,
    );

    if (oldRoles.includes("MANAGER") && !uniqueRoles.includes("MANAGER")) {
      const otherManagers = await countOtherActiveManagers(connection, targetUserId);
      if (otherManagers === 0) {
        await connection.rollback();
        return { status: "LAST_MANAGER_PROTECTED" };
      }
    }

    const placeholders = uniqueRoles.map(() => "?").join(", ");
    const [roleRows] = await connection.execute(
      `SELECT role_id, role_name FROM roles WHERE role_name IN (${placeholders})`,
      uniqueRoles,
    );
    if (roleRows.length !== uniqueRoles.length) {
      await connection.rollback();
      return { status: "INVALID_ROLES" };
    }

    await connection.execute("DELETE FROM user_roles WHERE user_id = ?", [
      targetUserId,
    ]);

    for (const roleRow of roleRows) {
      await connection.execute(
        "INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)",
        [targetUserId, roleRow.role_id, managerUserId],
      );
    }

    await writeAuditLog(connection, {
      userId: managerUserId,
      action: "UPDATE_USER_ROLES",
      entityType: "USER",
      entityId: targetUserId,
      oldValues: { roles: oldRoles },
      newValues: { roles: uniqueRoles },
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    await writeAuditLog(connection, {
      userId: managerUserId,
      action: "SESSION_REVOKED",
      entityType: "USER_SESSION",
      entityId: targetUserId,
      newValues: { revokedAfterMs: Date.now(), reason: "ROLES_UPDATED" },
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    await connection.commit();
    return { status: "OK", roles: uniqueRoles };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export {
  VALID_USER_STATUSES,
  VALID_ROLE_NAMES,
  registerParent,
  loginUser,
  logoutUser,
  getCurrentUserProfile,
  changeUserPassword,
  requestPasswordReset,
  resetUserPassword,
  createStaffAccount,
  listUsers,
  updateUserStatus,
  updateUserRoles,
};
