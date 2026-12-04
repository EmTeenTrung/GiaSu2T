import { sqlPage } from './sqlPage.js';

export async function createLead(conn, values) {
  const [result] = await conn.execute(
    `
      INSERT INTO leads (name, phone, email, need_text, subject_id, grade, source)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    values,
  );

  return String(result.insertId);
}

export async function updateLead(conn, id, status, note, userId) {
  const [result] = await conn.execute(
    `
      UPDATE leads
      SET
        status = ?,
        note = ?,
        converted_user_id = ?
      WHERE
        id = ?
    `,
    [status, note, userId, id],
  );

  return result.affectedRows;
}

export async function addAlert(conn, values) {
  const [result] = await conn.execute(
    `
      INSERT INTO alert_contacts (
          student_id,
          parent_user_id,
          contacted_by,
          risk_score,
          risk_level,
          contact_method,
          note
        )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    values,
  );

  return String(result.insertId);
}
const adminLists = {
  users: {
    table: "users",
    fields: "id,email,full_name,phone,role,status,must_change_password,last_login_at,deleted_at",
    order: "id DESC",
  },
  leads: { table: "leads", fields: "*", order: "id DESC" },
  alerts: { table: "alert_contacts", fields: "*", order: "id DESC" },
  audit: {
    table: "audit_logs",
    fields: "id,user_id,action,entity,entity_id,created_at",
    order: "id DESC",
  },
  ai: {
    table: "ai_usage",
    fields: "id,user_id,feature,usage_date,used_count,(anon_token IS NOT NULL) AS guest",
    order: "id DESC",
  },
  settings: {
    table: "settings",
    fields: "setting_key,setting_value,updated_at",
    order: "setting_key",
  },
};

export async function listAdmin(conn, key, page, filters = {}) {
  const { table, fields, order } = adminLists[key];
  const clauses = {
    users: [
      "(? IS NULL OR email LIKE ? OR full_name LIKE ?)",
      [filters.search, filters.search, filters.search],
    ],
    leads: ["(? IS NULL OR status=?)", [filters.status, filters.status]],
    alerts: ["(? IS NULL OR student_id=?)", [filters.student, filters.student]],
    audit: [
      "(? IS NULL OR entity=?) AND (? IS NULL OR action=?)",
      [filters.entity, filters.entity, filters.action, filters.action],
    ],
    ai: [
      "(? IS NULL OR feature=?) AND (? IS NULL OR usage_date=?)",
      [filters.feature, filters.feature, filters.day, filters.day],
    ],
    settings: ["setting_key IN ('ai_daily_limit','center_name')", []],
  };
  const [filter, values] = clauses[key];
  const [[{ total }]] = await conn.execute(
    `
      SELECT
        COUNT(*) total
      FROM ${table}
      WHERE
        ${filter}
    `,
    values,
  );

  const [rows] = await conn.execute(
    `
      SELECT
        ${fields}
      FROM ${table}
      WHERE
        ${filter}
      ORDER BY ${order}
      ${sqlPage(page)}
    `,
    [...values],
  );

  return { rows, total };
}

export async function saveSetting(conn, key, value) {
  await conn.execute(
    `
      INSERT INTO settings (setting_key, setting_value)
      VALUES (?, ?)
      ON DUPLICATE KEY UPDATE
        setting_value = VALUES(setting_value)
    `,
    [key, JSON.stringify(value)],
  );
}

export async function getSetting(conn, key) {
  const [[row]] = await conn.execute(
    `
      SELECT setting_value
      FROM settings
      WHERE
        setting_key = ?
    `,
    [key],
  );

  return row?.setting_value;
}

export async function updateUserState(conn, id, status, mustChange) {
  const [result] = await conn.execute(
    `
      UPDATE users
      SET
        status = ?,
        must_change_password = ?,
        locked_until = NULL,
        failed_logins = 0
      WHERE
        id = ?
        AND role <> 'admin'
        AND deleted_at IS NULL
    `,
    [status, mustChange, id],
  );

  return result.affectedRows;
}
