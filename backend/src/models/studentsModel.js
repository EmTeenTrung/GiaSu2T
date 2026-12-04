import { sqlPage } from './sqlPage.js';

export async function archiveStudent(conn, studentId) {
  await conn.execute(
    `
      UPDATE students
      SET
        status = 'dropped',
        deleted_at = NOW()
      WHERE
        id = ?
    `,
    [studentId],
  );
}

export async function student(conn, studentId, admin, parentId, lock = false) {
  const [[row]] = await conn.execute(
    `
      SELECT
        s.*,
        ps.parent_user_id,
        ps.relation
      FROM students s
        JOIN parent_student ps ON ps.student_id = s.id
      WHERE
        s.id = ?
        AND s.deleted_at IS NULL
        AND (
          ?
          OR ps.parent_user_id = ?
        )
      ${lock ? "FOR UPDATE" : ""}
    `,
    [studentId, admin, parentId],
  );

  return row;
}

export async function listStudents(conn, admin, parentId, page) {
  const filter = `
    FROM students s
      JOIN parent_student ps ON ps.student_id = s.id
    WHERE
      s.deleted_at IS NULL
      AND (
        ?
        OR ps.parent_user_id = ?
      )
  `;
  const [[{ total }]] = await conn.execute(
    `
      SELECT
        COUNT(*) total ${filter}
    `,
    [admin, parentId],
  );
  const [rows] = await conn.execute(
    `
      SELECT
        s.*,
        ps.parent_user_id,
        ps.relation ${filter}
      ORDER BY s.id DESC
      ${sqlPage(page)}
    `,
    [admin, parentId],
  );

  return { rows, total };
}

export async function saveStudent(conn, studentId, values, parentId, relation) {
  if (studentId) {
    await conn.execute(
      `
        UPDATE students
        SET
          full_name = ?,
          birth_year = ?,
          grade = ?,
          school = ?,
          district_id = ?,
          ward_id = ?,
          address = ?,
          goal_tags = ?,
          notes = ?,
          status = ?
        WHERE
          id = ?
      `,
      [...values, studentId],
    );
    await conn.execute(
      `
        UPDATE parent_student
        SET
          relation = ?
        WHERE
          student_id = ?
      `,
      [relation, studentId],
    );
    return studentId;
  }
  const [result] = await conn.execute(
    `
      INSERT INTO students (
          full_name,
          birth_year,
          grade,
          school,
          district_id,
          ward_id,
          address,
          goal_tags,
          notes,
          status
        )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    values,
  );
  await conn.execute(
    `
      INSERT INTO parent_student (parent_user_id, student_id, relation)
      VALUES (?, ?, ?)
    `,
    [parentId, result.insertId, relation],
  );
  return String(result.insertId);
}

export async function validParent(conn, parentId) {
  const [[row]] = await conn.execute(
    `
      SELECT id
      FROM users
      WHERE
        id = ?
        AND role = 'parent'
        AND status = 'active'
        AND deleted_at IS NULL
    `,
    [parentId],
  );

  return row;
}
