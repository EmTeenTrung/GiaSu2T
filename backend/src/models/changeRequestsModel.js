import { sqlPage } from './sqlPage.js';

import { classAccessParams } from "./classesModel.js";

export async function createChange(conn, values) {
  const [result] = await conn.execute(
    `
      INSERT INTO change_requests (session_id, requested_by_user_id, type, proposed_start_at, reason)
      VALUES (?, ?, ?, ?, ?)
    `,
    values,
  );

  return String(result.insertId);
}

export async function change(conn, id, lock = false) {
  const [[row]] = await conn.execute(
    `
      SELECT
        r.*,
        u.role requester_role
      FROM change_requests r
        JOIN users u ON u.id = r.requested_by_user_id
      WHERE
        r.id = ?
      ${lock ? "FOR UPDATE" : ""}
    `,
    [id],
  );

  return row;
}

export async function listChanges(conn, actor, page) {
  const from = `
    FROM change_requests r
      JOIN sessions s ON s.id = r.session_id
      JOIN tutors t ON t.id = s.tutor_id
      LEFT JOIN parent_student ps ON ps.student_id = s.student_id
    WHERE
      (
        ? = 'admin'
        OR (
          ? = 'parent'
          AND ps.parent_user_id = ?
        )
        OR (
          ? = 'tutor'
          AND t.user_id = ?
        )
      )
  `;
  const args = classAccessParams(actor.role, actor.id);
  const [[{ total }]] = await conn.execute(
    `
      SELECT
        COUNT(*) total ${from}
    `,
    args,
  );

  const [rows] = await conn.execute(
    `
      SELECT
        r.* ${from}
      ORDER BY r.id DESC
      ${sqlPage(page)}
    `,
    [...args],
  );

  return { rows, total };
}

export async function handleChange(conn, id, approved, adminId, note) {
  await conn.execute(
    `
      UPDATE change_requests
      SET
        status = ?,
        handled_by = ?,
        handled_note = ?,
        handled_at = NOW()
      WHERE
        id = ?
    `,
    [approved ? "approved" : "rejected", adminId, note, id],
  );
}
