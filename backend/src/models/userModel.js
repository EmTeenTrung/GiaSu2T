import db from "../config/database.js";

const getRolesAndPermissionsByUserId = async (conn, userId) => {
  const [roleRows] = await conn.execute(
    `
      SELECT r.role_id, r.role_name
      FROM user_roles ur
      JOIN roles r ON ur.role_id = r.role_id
      WHERE ur.user_id = ?
      ORDER BY r.role_id ASC
    `,
    [userId],
  );

  const [permRows] = await conn.execute(
    `
      SELECT DISTINCT p.permission_code
      FROM user_roles ur
      JOIN role_permissions rp ON ur.role_id = rp.role_id
      JOIN permissions p ON rp.permission_id = p.permission_id
      WHERE ur.user_id = ?
      ORDER BY p.permission_code ASC
    `,
    [userId],
  );

  return {
    roles: roleRows.map((r) => r.role_name),
    permissions: permRows.map((p) => p.permission_code),
  };
};

const findByUsername = async (username) => {
  const [rows] = await db.execute(
    `
      SELECT
        user_id,
        username,
        email,
        phone,
        password_hash,
        full_name,
        avatar_url,
        status,
        must_change_password,
        last_login_at
      FROM users
      WHERE username = ?
      LIMIT 1
    `,
    [username],
  );

  if (rows.length === 0) return null;

  const user = rows[0];
  const { roles, permissions } = await getRolesAndPermissionsByUserId(
    db,
    user.user_id,
  );

  return {
    ...user,
    must_change_password: Boolean(user.must_change_password),
    roles,
    permissions,
  };
};

const findById = async (userId) => {
  const [rows] = await db.execute(
    `
      SELECT
        user_id,
        username,
        email,
        phone,
        password_hash,
        full_name,
        avatar_url,
        status,
        must_change_password,
        email_verified_at,
        phone_verified_at,
        last_login_at,
        created_at,
        updated_at
      FROM users
      WHERE user_id = ?
      LIMIT 1
    `,
    [userId],
  );

  if (rows.length === 0) return null;

  const user = rows[0];
  const { roles, permissions } = await getRolesAndPermissionsByUserId(
    db,
    user.user_id,
  );

  return {
    ...user,
    must_change_password: Boolean(user.must_change_password),
    roles,
    permissions,
  };
};

const findAuthUserById = async (userId) => {
  const [rows] = await db.execute(
    `
      SELECT
        user_id,
        username,
        full_name,
        status,
        must_change_password
      FROM users
      WHERE user_id = ?
      LIMIT 1
    `,
    [userId],
  );

  if (rows.length === 0) return null;

  const user = rows[0];
  const { roles, permissions } = await getRolesAndPermissionsByUserId(
    db,
    user.user_id,
  );

  // Kiểm tra mốc thời gian thu hồi token gần nhất (logout / đổi mật khẩu / reset / khóa tài khoản)
  const [revokeRows] = await db.execute(
    `
      SELECT JSON_UNQUOTE(JSON_EXTRACT(new_values, '$.revokedAfterMs')) AS revoked_after_ms
      FROM audit_logs
      WHERE entity_type = 'USER_SESSION'
        AND entity_id = ?
        AND action IN ('LOGOUT', 'PASSWORD_CHANGED', 'PASSWORD_RESET', 'SESSION_REVOKED')
      ORDER BY audit_log_id DESC
      LIMIT 1
    `,
    [userId],
  );

  const revokedAfterMs = revokeRows[0]?.revoked_after_ms
    ? Number(revokeRows[0].revoked_after_ms)
    : 0;

  return {
    ...user,
    must_change_password: Boolean(user.must_change_password),
    roles,
    permissions,
    revokedAfterMs,
  };
};

const writeAuditLog = async (
  conn,
  { userId, action, entityType, entityId, oldValues, newValues, ipAddress, userAgent },
) => {
  await conn.execute(
    `
      INSERT INTO audit_logs (
        user_id,
        action,
        entity_type,
        entity_id,
        old_values,
        new_values,
        ip_address,
        user_agent
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      userId ?? null,
      action,
      entityType,
      entityId ?? null,
      oldValues !== undefined ? JSON.stringify(oldValues) : null,
      newValues !== undefined ? JSON.stringify(newValues) : null,
      ipAddress ?? null,
      userAgent ?? null,
    ],
  );
};

export {
  getRolesAndPermissionsByUserId,
  findByUsername,
  findById,
  findAuthUserById,
  writeAuditLog,
};

export default {
  getRolesAndPermissionsByUserId,
  findByUsername,
  findById,
  findAuthUserById,
  writeAuditLog,
};
