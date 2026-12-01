import db from "../config/database.js";

const serializePreferredSchedule = (preferredSchedule) => {
  if (preferredSchedule === undefined || preferredSchedule === null) {
    return null;
  }
  return typeof preferredSchedule === "string"
    ? JSON.stringify(JSON.parse(preferredSchedule))
    : JSON.stringify(preferredSchedule);
};

// Tạo yêu cầu tìm gia sư (chỉ cho phép phụ huynh tạo cho con đã liên kết)
const createLearningRequest = async ({
  userId,
  studentId,
  subjectId,
  gradeLevel,
  learningGoal,
  budget,
  learningMode,
  preferredSchedule,
  location,
  districtId,
  additionalRequirements,
}) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    // Lấy parent_id từ user_id đang đăng nhập
    const [parentRows] = await connection.execute(
      `
        SELECT p.parent_id
        FROM parents p
        JOIN users u ON p.user_id = u.user_id
        WHERE p.user_id = ?
          AND u.deleted_at IS NULL
        LIMIT 1
      `,
      [userId],
    );

    if (parentRows.length === 0) {
      await connection.rollback();
      return { errorStatus: "PARENT_NOT_FOUND" };
    }

    const parentId = parentRows[0].parent_id;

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
      return { errorStatus: "STUDENT_NOT_FOUND" };
    }

    // Kiểm tra phụ huynh có liên kết với học sinh này không
    const [linkRows] = await connection.execute(
      `
        SELECT student_id
        FROM student_parents
        WHERE student_id = ?
          AND parent_id = ?
        LIMIT 1
      `,
      [studentId, parentId],
    );

    if (linkRows.length === 0) {
      await connection.rollback();
      return { errorStatus: "NOT_LINKED_PARENT" };
    }

    // Kiểm tra môn học tồn tại và đang hoạt động
    const [subjectRows] = await connection.execute(
      `
        SELECT subject_id
        FROM subjects
        WHERE subject_id = ?
          AND is_active = 1
        LIMIT 1
      `,
      [subjectId],
    );

    if (subjectRows.length === 0) {
      await connection.rollback();
      return { errorStatus: "SUBJECT_NOT_FOUND" };
    }

    // Kiểm tra quận/huyện nếu được cung cấp
    if (districtId !== null && districtId !== undefined) {
      const [districtRows] = await connection.execute(
        `
          SELECT district_id
          FROM districts
          WHERE district_id = ?
          LIMIT 1
        `,
        [districtId],
      );

      if (districtRows.length === 0) {
        await connection.rollback();
        return { errorStatus: "DISTRICT_NOT_FOUND" };
      }
    }

    const [insertResult] = await connection.execute(
      `
        INSERT INTO learning_requests (
          student_id,
          subject_id,
          created_by,
          grade_level,
          learning_goal,
          budget,
          learning_mode,
          preferred_schedule,
          location,
          district_id,
          additional_requirements,
          status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW')
      `,
      [
        studentId,
        subjectId,
        userId,
        gradeLevel || null,
        learningGoal || null,
        budget ?? null,
        learningMode || "OFFLINE",
        serializePreferredSchedule(preferredSchedule),
        location || null,
        districtId ?? null,
        additionalRequirements || null,
      ],
    );

    await connection.commit();

    return {
      errorStatus: null,
      requestId: insertResult.insertId,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Lấy danh sách yêu cầu của phụ huynh đang đăng nhập (chỉ của các con đã liên kết)
const getLearningRequestsByParentUserId = async (userId) => {
  const [rows] = await db.execute(
    `
      SELECT
        lr.request_id,
        lr.student_id,
        s.full_name AS student_name,
        lr.subject_id,
        sub.subject_name,
        lr.grade_level,
        lr.learning_goal,
        lr.budget,
        lr.learning_mode,
        lr.preferred_schedule,
        lr.location,
        lr.district_id,
        d.district_name,
        lr.additional_requirements,
        lr.status,
        lr.created_at,
        lr.updated_at
      FROM learning_requests lr
      JOIN students s ON lr.student_id = s.student_id
      JOIN student_parents sp ON s.student_id = sp.student_id
      JOIN parents p ON sp.parent_id = p.parent_id
      JOIN users u ON p.user_id = u.user_id
      JOIN subjects sub ON lr.subject_id = sub.subject_id
      LEFT JOIN districts d ON lr.district_id = d.district_id
      WHERE p.user_id = ?
        AND u.deleted_at IS NULL
        AND s.deleted_at IS NULL
      ORDER BY lr.request_id DESC
    `,
    [userId],
  );

  return rows;
};

// Lấy chi tiết một yêu cầu thuộc phụ huynh đang đăng nhập
const getLearningRequestByIdForParent = async (requestId, userId) => {
  const [rows] = await db.execute(
    `
      SELECT
        lr.request_id,
        lr.student_id,
        s.full_name AS student_name,
        lr.subject_id,
        sub.subject_name,
        lr.grade_level,
        lr.learning_goal,
        lr.budget,
        lr.learning_mode,
        lr.preferred_schedule,
        lr.location,
        lr.district_id,
        d.district_name,
        lr.additional_requirements,
        lr.status,
        lr.created_at,
        lr.updated_at
      FROM learning_requests lr
      JOIN students s ON lr.student_id = s.student_id
      JOIN student_parents sp ON s.student_id = sp.student_id
      JOIN parents p ON sp.parent_id = p.parent_id
      JOIN users u ON p.user_id = u.user_id
      JOIN subjects sub ON lr.subject_id = sub.subject_id
      LEFT JOIN districts d ON lr.district_id = d.district_id
      WHERE lr.request_id = ?
        AND p.user_id = ?
        AND u.deleted_at IS NULL
        AND s.deleted_at IS NULL
      LIMIT 1
    `,
    [requestId, userId],
  );

  return rows[0] || null;
};

// Phụ huynh hủy yêu cầu của mình (chỉ cho hủy khi NEW hoặc PROCESSING)
const cancelLearningRequestByParent = async (requestId, userId) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      `
        SELECT lr.request_id, lr.status
        FROM learning_requests lr
        JOIN students s ON lr.student_id = s.student_id
        JOIN student_parents sp ON s.student_id = sp.student_id
        JOIN parents p ON sp.parent_id = p.parent_id
        JOIN users u ON p.user_id = u.user_id
        WHERE lr.request_id = ?
          AND p.user_id = ?
          AND u.deleted_at IS NULL
          AND s.deleted_at IS NULL
        LIMIT 1
      `,
      [requestId, userId],
    );

    if (rows.length === 0) {
      await connection.rollback();
      return { status: "NOT_FOUND" };
    }

    const currentStatus = rows[0].status;
    if (currentStatus !== "NEW" && currentStatus !== "PROCESSING") {
      await connection.rollback();
      return { status: "INVALID_STATUS", currentStatus };
    }

    await connection.execute(
      `
        UPDATE learning_requests
        SET status = 'CANCELLED'
        WHERE request_id = ?
      `,
      [requestId],
    );

    await connection.commit();
    return { status: "CANCELLED" };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// MANAGER/STAFF: Lấy danh sách tất cả yêu cầu kèm lọc & phân trang
const getAllLearningRequests = async ({
  status,
  subjectId,
  studentId,
  page,
  limit,
}) => {
  const conditions = ["s.deleted_at IS NULL"];
  const params = [];

  if (status) {
    conditions.push("lr.status = ?");
    params.push(status);
  }
  if (subjectId) {
    conditions.push("lr.subject_id = ?");
    params.push(subjectId);
  }
  if (studentId) {
    conditions.push("lr.student_id = ?");
    params.push(studentId);
  }

  const whereClause = `WHERE ${conditions.join(" AND ")}`;
  const offset = (page - 1) * limit;

  const [countRows] = await db.query(
    `
      SELECT COUNT(*) AS total
      FROM learning_requests lr
      JOIN students s ON lr.student_id = s.student_id
      ${whereClause}
    `,
    params,
  );

  const total = countRows[0].total;

  const [rows] = await db.query(
    `
      SELECT
        lr.request_id,
        lr.student_id,
        s.full_name AS student_name,
        lr.subject_id,
        sub.subject_name,
        lr.created_by,
        u.full_name AS created_by_name,
        lr.grade_level,
        lr.learning_goal,
        lr.budget,
        lr.learning_mode,
        lr.preferred_schedule,
        lr.location,
        lr.district_id,
        d.district_name,
        lr.additional_requirements,
        lr.status,
        lr.created_at,
        lr.updated_at
      FROM learning_requests lr
      JOIN students s ON lr.student_id = s.student_id
      JOIN subjects sub ON lr.subject_id = sub.subject_id
      JOIN users u ON lr.created_by = u.user_id
      LEFT JOIN districts d ON lr.district_id = d.district_id
      ${whereClause}
      ORDER BY lr.request_id DESC
      LIMIT ? OFFSET ?
    `,
    [...params, limit, offset],
  );

  return { total, rows };
};

// MANAGER/STAFF: Lấy chi tiết một yêu cầu
const getLearningRequestById = async (requestId) => {
  const [rows] = await db.execute(
    `
      SELECT
        lr.request_id,
        lr.student_id,
        s.full_name AS student_name,
        lr.subject_id,
        sub.subject_name,
        lr.created_by,
        u.full_name AS created_by_name,
        lr.grade_level,
        lr.learning_goal,
        lr.budget,
        lr.learning_mode,
        lr.preferred_schedule,
        lr.location,
        lr.district_id,
        d.district_name,
        lr.additional_requirements,
        lr.status,
        lr.created_at,
        lr.updated_at
      FROM learning_requests lr
      JOIN students s ON lr.student_id = s.student_id
      JOIN subjects sub ON lr.subject_id = sub.subject_id
      JOIN users u ON lr.created_by = u.user_id
      LEFT JOIN districts d ON lr.district_id = d.district_id
      WHERE lr.request_id = ?
        AND s.deleted_at IS NULL
      LIMIT 1
    `,
    [requestId],
  );

  return rows[0] || null;
};

// MANAGER/STAFF: Cập nhật trạng thái yêu cầu theo luồng hợp lệ
const ALLOWED_STATUS_TRANSITIONS = {
  NEW: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["FINDING_TUTOR", "CANCELLED"],
  FINDING_TUTOR: ["MATCHED", "CANCELLED"],
  MATCHED: ["CLASS_CREATED", "CANCELLED"],
  CLASS_CREATED: [],
  CANCELLED: [],
};

const updateLearningRequestStatus = async (requestId, nextStatus) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      `
        SELECT lr.request_id, lr.status
        FROM learning_requests lr
        JOIN students s ON lr.student_id = s.student_id
        WHERE lr.request_id = ?
          AND s.deleted_at IS NULL
        LIMIT 1
      `,
      [requestId],
    );

    if (rows.length === 0) {
      await connection.rollback();
      return { status: "NOT_FOUND" };
    }

    const currentStatus = rows[0].status;
    const allowedNext = ALLOWED_STATUS_TRANSITIONS[currentStatus] || [];

    if (!allowedNext.includes(nextStatus)) {
      await connection.rollback();
      return {
        status: "INVALID_TRANSITION",
        currentStatus,
        nextStatus,
      };
    }

    await connection.execute(
      `
        UPDATE learning_requests
        SET status = ?
        WHERE request_id = ?
      `,
      [nextStatus, requestId],
    );

    await connection.commit();

    return {
      status: "UPDATED",
      previousStatus: currentStatus,
      currentStatus: nextStatus,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export {
  createLearningRequest,
  getLearningRequestsByParentUserId,
  getLearningRequestByIdForParent,
  cancelLearningRequestByParent,
  getAllLearningRequests,
  getLearningRequestById,
  updateLearningRequestStatus,
};

export default {
  createLearningRequest,
  getLearningRequestsByParentUserId,
  getLearningRequestByIdForParent,
  cancelLearningRequestByParent,
  getAllLearningRequests,
  getLearningRequestById,
  updateLearningRequestStatus,
};
