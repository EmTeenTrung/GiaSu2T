import db from "../config/database.js";

// Liên kết 1 học sinh với 1 phụ huynh (mỗi học sinh tối đa 1 phụ huynh)
const linkStudentParent = async ({ studentId, parentId, relationship }) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    // Kiểm tra học sinh tồn tại và chưa bị xóa mềm
    const [studentRows] = await connection.execute(
      `
        SELECT student_id
        FROM students
        WHERE student_id = ?
          AND deleted_at IS NULL
        LIMIT 1
      `,
      [studentId],
    );

    if (studentRows.length === 0) {
      await connection.rollback();
      return { status: "STUDENT_NOT_FOUND" };
    }

    // Kiểm tra phụ huynh tồn tại và tài khoản chưa bị xóa mềm
    const [parentRows] = await connection.execute(
      `
        SELECT p.parent_id
        FROM parents p
        JOIN users u ON p.user_id = u.user_id
        WHERE p.parent_id = ?
          AND u.deleted_at IS NULL
        LIMIT 1
      `,
      [parentId],
    );

    if (parentRows.length === 0) {
      await connection.rollback();
      return { status: "PARENT_NOT_FOUND" };
    }

    // Tạo liên kết (UNIQUE KEY uq_student_parents_student sẽ ném ER_DUP_ENTRY nếu học sinh đã có phụ huynh)
    await connection.execute(
      `
        INSERT INTO student_parents (
          student_id,
          parent_id,
          relationship
        )
        VALUES (?, ?, ?)
      `,
      [studentId, parentId, relationship || null],
    );

    await connection.commit();

    return {
      status: "CREATED",
      data: {
        studentId,
        parentId,
        relationship: relationship || null,
      },
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Lấy thông tin phụ huynh đang liên kết với học sinh
const getParentByStudentId = async (studentId) => {
  const [studentRows] = await db.execute(
    `
      SELECT student_id
      FROM students
      WHERE student_id = ?
        AND deleted_at IS NULL
      LIMIT 1
    `,
    [studentId],
  );

  if (studentRows.length === 0) {
    return { studentFound: false, parent: null };
  }

  const [rows] = await db.execute(
    `
      SELECT
        p.parent_id,
        u.user_id,
        u.username,
        u.full_name,
        u.email,
        u.phone,
        u.status,
        p.occupation,
        p.address,
        sp.relationship,
        sp.created_at AS linked_at
      FROM student_parents sp
      JOIN parents p ON sp.parent_id = p.parent_id
      JOIN users u ON p.user_id = u.user_id
      WHERE sp.student_id = ?
        AND u.deleted_at IS NULL
      LIMIT 1
    `,
    [studentId],
  );

  return { studentFound: true, parent: rows[0] || null };
};

// Lấy danh sách học sinh đang liên kết với phụ huynh
const getStudentsByParentId = async (parentId) => {
  const [parentRows] = await db.execute(
    `
      SELECT p.parent_id
      FROM parents p
      JOIN users u ON p.user_id = u.user_id
      WHERE p.parent_id = ?
        AND u.deleted_at IS NULL
      LIMIT 1
    `,
    [parentId],
  );

  if (parentRows.length === 0) {
    return { parentFound: false, students: [] };
  }

  const [rows] = await db.execute(
    `
      SELECT
        s.student_id,
        s.full_name,
        s.date_of_birth,
        s.school_name,
        s.grade_level,
        s.address,
        s.district_id,
        s.status,
        sp.relationship,
        sp.created_at AS linked_at
      FROM student_parents sp
      JOIN students s ON sp.student_id = s.student_id
      WHERE sp.parent_id = ?
        AND s.deleted_at IS NULL
      ORDER BY sp.created_at DESC
    `,
    [parentId],
  );

  return { parentFound: true, students: rows };
};

// Gỡ liên kết phụ huynh khỏi học sinh (chỉ xóa bản ghi trong student_parents)
const unlinkStudentParent = async (studentId) => {
  const [result] = await db.execute(
    `
      DELETE FROM student_parents
      WHERE student_id = ?
    `,
    [studentId],
  );

  return result.affectedRows > 0;
};

export {
  linkStudentParent,
  getParentByStudentId,
  getStudentsByParentId,
  unlinkStudentParent,
};

export default {
  linkStudentParent,
  getParentByStudentId,
  getStudentsByParentId,
  unlinkStudentParent,
};
