import { sqlPage } from './sqlPage.js';

const classScope = `
  FROM classes c
    JOIN students st ON st.id = c.student_id
    JOIN tutors t ON t.id = c.tutor_id
    JOIN users u ON u.id = t.user_id
    JOIN subjects subj ON subj.id = c.subject_id
    LEFT JOIN parent_student ps ON ps.student_id = c.student_id
  WHERE
    c.deleted_at IS NULL
    AND (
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
const classColumns = `
  c.*,
  st.full_name AS student_name,
  subj.name AS subject_name,
  u.full_name AS tutor_name,
  t.user_id AS tutor_user_id,
  ps.parent_user_id,
  IF(c.mode = 'home', st.address, NULL) AS address
`;
export const classAccessParams = (role, user) => [role, role, user, role, user];

export async function getClass(conn, role, user, classId, lock = false) {
  const [[row]] = await conn.execute(
    `
      SELECT
        ${classColumns}
      ${classScope}
        AND c.id = ?
      ${lock ? "FOR UPDATE" : ""}
    `,
    [...classAccessParams(role, user), classId],
  );

  return row;
}

export async function listClasses(conn, role, user, page) {
  const args = classAccessParams(role, user);
  const [[{ total }]] = await conn.execute(
    `
      SELECT
        COUNT(*) total ${classScope}
    `,
    args,
  );

  const [rows] = await conn.execute(
    `
      SELECT
        ${classColumns}
      ${classScope}
      ORDER BY c.id DESC
      ${sqlPage(page)}
    `,
    [...args],
  );

  return { rows, total };
}

export async function validTutor(conn, tutorId, subjectId, grade, mode) {
  const [[row]] = await conn.execute(
    `
      SELECT t.id
      FROM tutors t
        JOIN users u ON u.id = t.user_id
        JOIN tutor_subjects ts ON ts.tutor_id = t.id
        JOIN subjects s ON s.id = ts.subject_id
      WHERE
        t.id = ?
        AND ts.subject_id = ?
        AND s.active = 1
        AND t.status = 'approved'
        AND t.deleted_at IS NULL
        AND u.status = 'active'
        AND u.deleted_at IS NULL
        AND JSON_CONTAINS(t.grade_levels, CAST(? AS JSON))
        AND JSON_CONTAINS(t.teaching_modes, JSON_QUOTE(?))
    `,
    [tutorId, subjectId, String(grade), mode],
  );

  return row;
}

export async function getPlan(conn, planId, lock = false) {
  const [[row]] = await conn.execute(
    `
      SELECT
        id,
        subject_id,
        grade_from,
        grade_to,
        mode,
        kind,
        sessions_count,
        price,
        active
      FROM tuition_plans
      WHERE
        id = ?
      ${lock ? "FOR UPDATE" : ""}
    `,
    [planId],
  );

  return row;
}

export async function insertClass(conn, values) {
  const [result] = await conn.execute(
    `
      INSERT INTO classes (
          code,
          match_suggestion_id,
          name,
          subject_id,
          tutor_id,
          student_id,
          mode,
          meeting_url,
          grade,
          tuition_plan_id,
          price_per_session,
          start_date,
          end_date
        )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    values,
  );

  return String(result.insertId);
}

export async function activate(conn, classId, adminId) {
  await conn.execute(
    `
      UPDATE classes
      SET
        status = 'active',
        confirmed_by = ?,
        confirmed_at = NOW()
      WHERE
        id = ?
    `,
    [adminId, classId],
  );
}

export async function closeClass(conn, classId, status) {
  const [[remaining]] = await conn.execute(
    `
      SELECT id
      FROM sessions
      WHERE
        class_id = ?
        AND status = 'scheduled'
      LIMIT 1
    `,
    [classId],
  );
  if (remaining) return false;
  await conn.execute(
    `
      UPDATE classes
      SET
        status = ?
      WHERE
        id = ?
    `,
    [status, classId],
  );
  return true;
}
