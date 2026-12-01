import db from "../config/database.js";

const getParentIdByUserId = async (conn, userId) => {
  const [rows] = await conn.execute(
    "SELECT parent_id FROM parent_profiles WHERE user_id = ? LIMIT 1",
    [userId],
  );
  return rows[0]?.parent_id || null;
};

// Lấy danh sách học sinh (MANAGER/STAFF xem toàn bộ, PARENT chỉ xem con của mình)
const getStudents = async ({ isStaffOrManager, userId }) => {
  if (isStaffOrManager) {
    const [rows] = await db.execute(
      `
        SELECT
          s.student_id,
          s.full_name,
          s.date_of_birth,
          s.gender,
          s.school_name,
          s.grade_level,
          s.general_level,
          s.status,
          s.created_at,
          sg.parent_id,
          sg.relationship,
          u.full_name AS parent_name
        FROM students s
        LEFT JOIN student_guardians sg ON s.student_id = sg.student_id
        LEFT JOIN parent_profiles pp ON sg.parent_id = pp.parent_id
        LEFT JOIN users u ON pp.user_id = u.user_id
        WHERE s.status <> 'ARCHIVED'
        ORDER BY s.student_id DESC
      `,
    );
    return rows;
  }

  const parentId = await getParentIdByUserId(db, userId);
  if (!parentId) return [];

  const [rows] = await db.execute(
    `
      SELECT
        s.student_id,
        s.full_name,
        s.date_of_birth,
        s.gender,
        s.school_name,
        s.grade_level,
        s.general_level,
        s.status,
        s.created_at,
        sg.parent_id,
        sg.relationship,
        u.full_name AS parent_name
      FROM student_guardians sg
      JOIN students s ON sg.student_id = s.student_id
      JOIN parent_profiles pp ON sg.parent_id = pp.parent_id
      JOIN users u ON pp.user_id = u.user_id
      WHERE sg.parent_id = ?
        AND s.status <> 'ARCHIVED'
      ORDER BY s.student_id DESC
    `,
    [parentId],
  );

  return rows;
};

// Kiểm tra quyền sở hữu và lấy chi tiết học sinh kèm trình độ theo môn
const getStudentById = async ({ studentId, isStaffOrManager, userId }) => {
  let parentFilterSql = "";
  const params = [studentId];

  if (!isStaffOrManager) {
    const parentId = await getParentIdByUserId(db, userId);
    if (!parentId) return null;
    parentFilterSql = "AND sg.parent_id = ?";
    params.push(parentId);
  }

  const [rows] = await db.execute(
    `
      SELECT
        s.student_id,
        s.full_name,
        s.date_of_birth,
        s.gender,
        s.school_name,
        s.grade_level,
        s.general_level,
        s.learning_goals,
        s.notes,
        s.status,
        s.created_at,
        s.updated_at,
        sg.parent_id,
        sg.relationship,
        u.full_name AS parent_name
      FROM students s
      LEFT JOIN student_guardians sg ON s.student_id = sg.student_id
      LEFT JOIN parent_profiles pp ON sg.parent_id = pp.parent_id
      LEFT JOIN users u ON pp.user_id = u.user_id
      WHERE s.student_id = ?
        AND s.status <> 'ARCHIVED'
        ${parentFilterSql}
      LIMIT 1
    `,
    params,
  );

  if (rows.length === 0) return null;

  const [subjectProfiles] = await db.execute(
    `
      SELECT
        ssp.profile_id,
        ssp.subject_id,
        sub.subject_name,
        ssp.current_level,
        ssp.target_level,
        ssp.notes,
        ssp.updated_at
      FROM student_subject_profiles ssp
      JOIN subjects sub ON ssp.subject_id = sub.subject_id
      WHERE ssp.student_id = ?
      ORDER BY sub.subject_name ASC
    `,
    [studentId],
  );

  return {
    ...rows[0],
    subjectProfiles,
  };
};

// Tạo học sinh và liên kết student_guardians trong transaction
const createStudent = async ({
  isStaffOrManager,
  userId,
  parentIdInput,
  relationship,
  fullName,
  dateOfBirth,
  gender,
  schoolName,
  gradeLevel,
  generalLevel,
  learningGoals,
  notes,
  status,
}) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    let targetParentId = parentIdInput;
    if (!isStaffOrManager) {
      targetParentId = await getParentIdByUserId(connection, userId);
      if (!targetParentId) {
        await connection.rollback();
        return { errorStatus: "PARENT_NOT_FOUND" };
      }
    } else {
      const [pRows] = await connection.execute(
        "SELECT parent_id FROM parent_profiles WHERE parent_id = ? LIMIT 1",
        [targetParentId],
      );
      if (pRows.length === 0) {
        await connection.rollback();
        return { errorStatus: "PARENT_NOT_FOUND" };
      }
    }

    const [studentRes] = await connection.execute(
      `
        INSERT INTO students (
          full_name,
          date_of_birth,
          gender,
          school_name,
          grade_level,
          general_level,
          learning_goals,
          notes,
          status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        fullName,
        dateOfBirth || null,
        gender || "NOT_SPECIFIED",
        schoolName || null,
        gradeLevel || null,
        generalLevel || "NOT_ASSESSED",
        learningGoals || null,
        notes || null,
        status || "ACTIVE",
      ],
    );

    const studentId = studentRes.insertId;

    await connection.execute(
      `
        INSERT INTO student_guardians (student_id, parent_id, relationship)
        VALUES (?, ?, ?)
      `,
      [studentId, targetParentId, relationship || "GUARDIAN"],
    );

    await connection.commit();
    return { errorStatus: null, studentId };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Kiểm tra quyền truy cập học sinh trong transaction
const verifyStudentAccess = async (conn, { studentId, isStaffOrManager, userId }) => {
  let sql = `
    SELECT s.student_id
    FROM students s
    LEFT JOIN student_guardians sg ON s.student_id = sg.student_id
    WHERE s.student_id = ?
      AND s.status <> 'ARCHIVED'
  `;
  const params = [studentId];

  if (!isStaffOrManager) {
    const parentId = await getParentIdByUserId(conn, userId);
    if (!parentId) return false;
    sql += " AND sg.parent_id = ?";
    params.push(parentId);
  }

  sql += " LIMIT 1";
  const [rows] = await conn.execute(sql, params);
  return rows.length > 0;
};

// Cập nhật học sinh
const updateStudent = async ({
  studentId,
  isStaffOrManager,
  userId,
  fullName,
  dateOfBirth,
  gender,
  schoolName,
  gradeLevel,
  generalLevel,
  learningGoals,
  notes,
  status,
  relationship,
}) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const allowed = await verifyStudentAccess(connection, {
      studentId,
      isStaffOrManager,
      userId,
    });
    if (!allowed) {
      await connection.rollback();
      return { status: "NOT_FOUND" };
    }

    await connection.execute(
      `
        UPDATE students
        SET
          full_name = COALESCE(?, full_name),
          date_of_birth = COALESCE(?, date_of_birth),
          gender = COALESCE(?, gender),
          school_name = COALESCE(?, school_name),
          grade_level = COALESCE(?, grade_level),
          general_level = COALESCE(?, general_level),
          learning_goals = COALESCE(?, learning_goals),
          notes = COALESCE(?, notes),
          status = COALESCE(?, status)
        WHERE student_id = ?
      `,
      [
        fullName ?? null,
        dateOfBirth ?? null,
        gender ?? null,
        schoolName ?? null,
        gradeLevel ?? null,
        generalLevel ?? null,
        learningGoals ?? null,
        notes ?? null,
        status ?? null,
        studentId,
      ],
    );

    if (relationship) {
      await connection.execute(
        `
          UPDATE student_guardians
          SET relationship = ?
          WHERE student_id = ?
        `,
        [relationship, studentId],
      );
    }

    await connection.commit();
    return { status: "OK" };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Xóa học sinh nếu đủ điều kiện (không cho xóa học sinh đã từng tham gia lớp học)
const deleteStudent = async ({ studentId, isStaffOrManager, userId }) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const allowed = await verifyStudentAccess(connection, {
      studentId,
      isStaffOrManager,
      userId,
    });
    if (!allowed) {
      await connection.rollback();
      return { status: "NOT_FOUND" };
    }

    // Không cho phép xóa học sinh đã từng tham gia lớp học
    const [classRows] = await connection.execute(
      "SELECT COUNT(*) AS cnt FROM class_students WHERE student_id = ?",
      [studentId],
    );
    if (classRows[0].cnt > 0) {
      await connection.rollback();
      return { status: "HAS_CLASS_HISTORY" };
    }

    // Kiểm tra thêm các bảng nghiệp vụ đang khóa ngoại RESTRICT với students
    const [reqRows] = await connection.execute(
      "SELECT COUNT(*) AS cnt FROM learning_requests WHERE student_id = ?",
      [studentId],
    );
    if (reqRows[0].cnt > 0) {
      await connection.rollback();
      return { status: "HAS_RELATED_RECORDS" };
    }

    await connection.execute(
      "DELETE FROM student_subject_profiles WHERE student_id = ?",
      [studentId],
    );
    await connection.execute(
      "DELETE FROM student_guardians WHERE student_id = ?",
      [studentId],
    );
    await connection.execute("DELETE FROM students WHERE student_id = ?", [
      studentId,
    ]);

    await connection.commit();
    return { status: "DELETED" };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Lấy trình độ theo từng môn của học sinh
const getSubjectProfiles = async ({ studentId, isStaffOrManager, userId }) => {
  const allowed = await verifyStudentAccess(db, {
    studentId,
    isStaffOrManager,
    userId,
  });
  if (!allowed) {
    return { studentFound: false, profiles: [] };
  }

  const [rows] = await db.execute(
    `
      SELECT
        ssp.profile_id,
        ssp.student_id,
        ssp.subject_id,
        sub.subject_name,
        ssp.current_level,
        ssp.target_level,
        ssp.notes,
        ssp.updated_by,
        ssp.updated_at
      FROM student_subject_profiles ssp
      JOIN subjects sub ON ssp.subject_id = sub.subject_id
      WHERE ssp.student_id = ?
      ORDER BY sub.subject_name ASC
    `,
    [studentId],
  );

  return { studentFound: true, profiles: rows };
};

// Thêm hoặc cập nhật trình độ theo môn của học sinh
const upsertSubjectProfile = async ({
  studentId,
  isStaffOrManager,
  userId,
  subjectId,
  currentLevel,
  targetLevel,
  notes,
}) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const allowed = await verifyStudentAccess(connection, {
      studentId,
      isStaffOrManager,
      userId,
    });
    if (!allowed) {
      await connection.rollback();
      return { status: "STUDENT_NOT_FOUND" };
    }

    const [subRows] = await connection.execute(
      "SELECT subject_id FROM subjects WHERE subject_id = ? AND status = 'ACTIVE' LIMIT 1",
      [subjectId],
    );
    if (subRows.length === 0) {
      await connection.rollback();
      return { status: "SUBJECT_NOT_FOUND" };
    }

    await connection.execute(
      `
        INSERT INTO student_subject_profiles (
          student_id,
          subject_id,
          current_level,
          target_level,
          notes,
          updated_by
        )
        VALUES (?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          current_level = VALUES(current_level),
          target_level = VALUES(target_level),
          notes = VALUES(notes),
          updated_by = VALUES(updated_by)
      `,
      [
        studentId,
        subjectId,
        currentLevel || null,
        targetLevel || null,
        notes || null,
        userId,
      ],
    );

    await connection.commit();
    return { status: "OK" };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Xóa trình độ theo môn của học sinh
const removeSubjectProfile = async ({
  studentId,
  subjectId,
  isStaffOrManager,
  userId,
}) => {
  const allowed = await verifyStudentAccess(db, {
    studentId,
    isStaffOrManager,
    userId,
  });
  if (!allowed) {
    return { status: "STUDENT_NOT_FOUND" };
  }

  const [result] = await db.execute(
    "DELETE FROM student_subject_profiles WHERE student_id = ? AND subject_id = ?",
    [studentId, subjectId],
  );

  if (result.affectedRows === 0) {
    return { status: "PROFILE_NOT_FOUND" };
  }

  return { status: "DELETED" };
};

export {
  getStudents,
  getStudentById,
  createStudent,
  updateStudent,
  deleteStudent,
  getSubjectProfiles,
  upsertSubjectProfile,
  removeSubjectProfile,
};

export default {
  getStudents,
  getStudentById,
  createStudent,
  updateStudent,
  deleteStudent,
  getSubjectProfiles,
  upsertSubjectProfile,
  removeSubjectProfile,
};
