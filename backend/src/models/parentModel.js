import db from "../config/database.js";

// Lấy danh sách phụ huynh
const getAllParents = async () => {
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
        p.created_at
      FROM parent_profiles p
      JOIN users u ON p.user_id = u.user_id
      WHERE u.status <> 'INACTIVE'
      ORDER BY p.parent_id DESC
    `,
  );

  return rows;
};

// Lấy thông tin phụ huynh theo ID
const getParentById = async (parentId) => {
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
        p.created_at,
        p.updated_at
      FROM parent_profiles p
      JOIN users u ON p.user_id = u.user_id
      WHERE p.parent_id = ?
      LIMIT 1
    `,
    [parentId],
  );

  return rows[0] || null;
};

// Thêm phụ huynh (users + user_roles PARENT + parent_profiles trong transaction)
const createParent = async (parentData) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [roleRows] = await connection.execute(
      "SELECT role_id FROM roles WHERE role_name = 'PARENT' LIMIT 1",
    );
    if (roleRows.length === 0) {
      throw new Error("Role PARENT chưa tồn tại trong bảng roles");
    }

    const [userResult] = await connection.execute(
      `
        INSERT INTO users (
          username,
          password_hash,
          full_name,
          email,
          phone,
          status,
          must_change_password
        )
        VALUES (?, ?, ?, ?, ?, 'ACTIVE', FALSE)
      `,
      [
        parentData.username,
        parentData.passwordHash,
        parentData.fullName,
        parentData.email || null,
        parentData.phone || null,
      ],
    );

    const userId = userResult.insertId;

    await connection.execute(
      "INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)",
      [userId, roleRows[0].role_id, parentData.assignedBy ?? null],
    );

    const [parentResult] = await connection.execute(
      `
        INSERT INTO parent_profiles (
          user_id,
          occupation,
          address
        )
        VALUES (?, ?, ?)
      `,
      [userId, parentData.occupation || null, parentData.address || null],
    );

    await connection.commit();

    return parentResult.insertId;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Cập nhật thông tin phụ huynh
const updateParent = async (parentId, parentData) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    await connection.execute(
      `
        UPDATE users u
        JOIN parent_profiles p ON u.user_id = p.user_id
        SET
          u.full_name = COALESCE(?, u.full_name),
          u.email = COALESCE(?, u.email),
          u.phone = COALESCE(?, u.phone)
        WHERE p.parent_id = ?
      `,
      [
        parentData.fullName ?? null,
        parentData.email ?? null,
        parentData.phone ?? null,
        parentId,
      ],
    );

    await connection.execute(
      `
        UPDATE parent_profiles
        SET
          occupation = COALESCE(?, occupation),
          address = COALESCE(?, address)
        WHERE parent_id = ?
      `,
      [parentData.occupation ?? null, parentData.address ?? null, parentId],
    );

    await connection.commit();

    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Vô hiệu hóa tài khoản phụ huynh (kiểm tra liên kết học sinh trong student_guardians)
const deleteParent = async (parentId) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      `
        SELECT p.user_id
        FROM parent_profiles p
        JOIN users u ON p.user_id = u.user_id
        WHERE p.parent_id = ?
          AND u.status <> 'INACTIVE'
        LIMIT 1
      `,
      [parentId],
    );

    if (rows.length === 0) {
      await connection.rollback();
      return { found: false, hasLinkedStudents: false };
    }

    const userId = rows[0].user_id;

    const [linkRows] = await connection.execute(
      `
        SELECT COUNT(*) AS link_count
        FROM student_guardians sg
        JOIN students s ON sg.student_id = s.student_id
        WHERE sg.parent_id = ?
          AND s.status <> 'ARCHIVED'
      `,
      [parentId],
    );

    if (linkRows[0].link_count > 0) {
      await connection.rollback();
      return {
        found: true,
        hasLinkedStudents: true,
        linkCount: linkRows[0].link_count,
      };
    }

    await connection.execute(
      `
        UPDATE users
        SET status = 'INACTIVE'
        WHERE user_id = ?
      `,
      [userId],
    );

    await connection.commit();

    return { found: true, hasLinkedStudents: false };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Lấy parent_id từ user_id của phụ huynh đang đăng nhập
const getParentIdByUserId = async (userId) => {
  const [rows] = await db.execute(
    `
      SELECT p.parent_id
      FROM parent_profiles p
      JOIN users u ON p.user_id = u.user_id
      WHERE p.user_id = ?
        AND u.status = 'ACTIVE'
      LIMIT 1
    `,
    [userId],
  );

  return rows[0]?.parent_id || null;
};

// Lấy danh sách học sinh của phụ huynh đang đăng nhập
const getStudentsOfParent = async (parentId) => {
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
        sg.relationship,
        sg.created_at AS linked_at
      FROM student_guardians sg
      JOIN students s ON sg.student_id = s.student_id
      WHERE sg.parent_id = ?
        AND s.status <> 'ARCHIVED'
      ORDER BY s.student_id DESC
    `,
    [parentId],
  );

  return rows;
};

// Lấy chi tiết một học sinh thuộc phụ huynh đang đăng nhập
const getStudentDetailOfParent = async (parentId, studentId) => {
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
        sg.relationship,
        sg.created_at AS linked_at
      FROM student_guardians sg
      JOIN students s ON sg.student_id = s.student_id
      WHERE sg.parent_id = ?
        AND s.student_id = ?
        AND s.status <> 'ARCHIVED'
      LIMIT 1
    `,
    [parentId, studentId],
  );

  return rows[0] || null;
};

export {
  getAllParents,
  getParentById,
  createParent,
  updateParent,
  deleteParent,
  getParentIdByUserId,
  getStudentsOfParent,
  getStudentDetailOfParent,
};

export default {
  getAllParents,
  getParentById,
  createParent,
  updateParent,
  deleteParent,
  getParentIdByUserId,
  getStudentsOfParent,
  getStudentDetailOfParent,
};
