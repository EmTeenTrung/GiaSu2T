export async function updateProfile(conn, userId, fullName, phone) {
  await conn.execute(
    `
      UPDATE users
      SET full_name = ?, phone = ?
      WHERE id = ?
    `,
    [fullName, phone, userId],
  );
}

export async function findByEmail(conn, email, lock = false) {
  const [rows] = await conn.execute(
    `
      SELECT
        id,
        email,
        full_name,
        phone,
        avatar_url,
        role,
        status,
        created_at,
        deleted_at,
        failed_logins,
        locked_until,
        must_change_password,
        password_hash
      FROM users
      WHERE
        email = ?
      ${lock ? "FOR UPDATE" : ""}
    `,
    [email],
  );

  return rows[0];
}

export async function findById(conn, id) {
  const [rows] = await conn.execute(
    `
      SELECT
        id,
        email,
        full_name,
        phone,
        avatar_url,
        role,
        status,
        created_at,
        deleted_at,
        locked_until,
        must_change_password
      FROM users
      WHERE
        id = ?
    `,
    [id],
  );

  return rows[0];
}

export async function recordLoginFailure(conn, userId, attempts, lockSeconds) {
  await conn.execute(
    `
      UPDATE users
      SET
        failed_logins = ?,
        locked_until = IF(? = 0, NULL, DATE_ADD(NOW(), INTERVAL ? SECOND))
      WHERE
        id = ?
    `,
    [attempts, lockSeconds, lockSeconds, userId],
  );
}

export async function recordLoginSuccess(conn, userId) {
  await conn.execute(
    `
      UPDATE users
      SET
        failed_logins = 0,
        locked_until = NULL,
        last_login_at = NOW()
      WHERE
        id = ?
    `,
    [userId],
  );
}

export async function replacePassword(conn, userId, passwordHash) {
  await conn.execute(
    `
      UPDATE users
      SET
        password_hash = ?,
        must_change_password = 0
      WHERE
        id = ?
    `,
    [passwordHash, userId],
  );
}

export async function createAccount(conn, email, passwordHash, fullName, role, phone = null) {
  const [result] = await conn.execute(
    `
      INSERT INTO users (email, password_hash, full_name, role, phone)
      VALUES (?, ?, ?, ?, ?)
    `,
    [email, passwordHash, fullName, role, phone],
  );

  return String(result.insertId);
}

export async function findAdmin(conn) {
  const [rows] = await conn.execute(`
    SELECT id
    FROM users
    WHERE
      admin_flag = 1
  `);
  return rows[0];
}

export async function revokeToken(conn, actorId, jti, exp) {
  await conn.execute(
    `
      INSERT INTO audit_logs (user_id, action, entity, entity_id, new_json)
      VALUES (?, 'session.revoked', 'user', ?, ?)
    `,
    [actorId, actorId, JSON.stringify({ jti, exp })],
  );
}

export async function isRevoked(conn, actorId, jti, issuedAt) {
  const [rows] = await conn.execute(
    `
      SELECT id
      FROM audit_logs
      WHERE
        entity = 'user'
        AND entity_id = ?
        AND (
          (
            action = 'session.revoked'
            AND JSON_UNQUOTE(JSON_EXTRACT(new_json, '$.jti')) = ?
          )
          OR (
            action IN ('password.changed', 'user.state_updated')
            AND CAST(JSON_UNQUOTE(JSON_EXTRACT(new_json, '$.at')) AS UNSIGNED) >= ?
          )
        )
      LIMIT 1
    `,
    [actorId, jti, issuedAt],
  );

  return rows.length !== 0;
}
