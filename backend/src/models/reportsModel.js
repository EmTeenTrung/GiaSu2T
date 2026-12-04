import { sqlPage } from './sqlPage.js';

export async function report(conn, id, actor, lock = false) {
  const [[row]] = await conn.execute(
    `
      SELECT
        r.*,
        s.start_at,
        s.end_at,
        u.full_name tutor_name
      FROM session_reports r
        JOIN sessions s ON s.id = r.session_id
        JOIN tutors t ON t.id = r.tutor_id
        JOIN users u ON u.id = t.user_id
        LEFT JOIN parent_student ps ON ps.student_id = r.student_id
      WHERE
        r.id = ?
        AND (
          ? = 'admin'
          OR (
            ? = 'tutor'
            AND t.user_id = ?
          )
          OR (
            ? = 'parent'
            AND ps.parent_user_id = ?
            AND r.status = 'sent'
          )
        )
      ${lock ? "FOR UPDATE" : ""}
    `,
    [id, actor.role, actor.role, actor.id, actor.role, actor.id],
  );

  return row;
}

export async function reports(conn, actor, page, studentId, classId) {
  const from = `
    FROM session_reports r
      JOIN sessions s ON s.id = r.session_id
      JOIN tutors t ON t.id = r.tutor_id
      JOIN users u ON u.id = t.user_id
      LEFT JOIN parent_student ps ON ps.student_id = r.student_id
    WHERE
      (
        ? = 'admin'
        OR (
          ? = 'tutor'
          AND t.user_id = ?
        )
        OR (
          ? = 'parent'
          AND ps.parent_user_id = ?
          AND r.status = 'sent'
        )
      )
      AND (
        ? IS NULL
        OR r.student_id = ?
      )
      AND (
        ? IS NULL
        OR s.class_id = ?
      )
  `;
  const args = [
    actor.role,
    actor.role,
    actor.id,
    actor.role,
    actor.id,
    studentId,
    studentId,
    classId,
    classId,
  ];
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
        r.*,
        s.start_at,
        s.end_at,
        u.full_name tutor_name ${from}
      ORDER BY s.start_at DESC,
        r.id DESC
      ${sqlPage(page)}
    `,
    [...args],
  );

  return { rows, total };
}

export async function createReport(conn, s, bullets, finalText) {
  const [result] = await conn.execute(
    `
      INSERT INTO session_reports (session_id, student_id, tutor_id, bullets, final_text)
      VALUES (?, ?, ?, ?, ?)
    `,
    [s.id, s.student_id, s.tutor_id, bullets, finalText],
  );

  return String(result.insertId);
}

export async function updateReport(conn, id, bullets, finalText, changedBullets) {
  await conn.execute(
    `
      UPDATE session_reports
      SET
        bullets = ?,
        final_text = ?,
        status = 'draft',
        approved_at = NULL,
        approved_by = NULL,
        ai_draft = IF(?, NULL, ai_draft)
      WHERE
        id = ?
    `,
    [bullets, finalText, changedBullets, id],
  );
}

export async function storeAiDraft(conn, id, draft, aiMode) {
  await conn.execute(
    `
      UPDATE session_reports
      SET
        ai_draft = ?,
        ai_mode = ?
      WHERE
        id = ?
    `,
    [draft, aiMode, id],
  );
}

export async function approveReport(conn, id, adminId) {
  await conn.execute(
    `
      UPDATE session_reports
      SET
        status = 'approved',
        approved_by = ?,
        approved_at = NOW()
      WHERE
        id = ?
    `,
    [adminId, id],
  );
}

export async function sendReport(conn, id) {
  await conn.execute(
    `
      UPDATE session_reports
      SET
        status = 'sent',
        sent_at = NOW()
      WHERE
        id = ?
    `,
    [id],
  );
}
