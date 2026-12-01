import db from "../config/database.js";

const checkActiveTutor = async (conn, tutorId) => {
  const [rows] = await conn.execute(
    `
      SELECT t.tutor_id
      FROM tutors t
      JOIN users u ON t.user_id = u.user_id
      WHERE t.tutor_id = ?
        AND t.deleted_at IS NULL
        AND u.deleted_at IS NULL
      LIMIT 1
    `,
    [tutorId],
  );
  return rows.length > 0;
};

// Lấy danh sách lịch rảnh của gia sư
const getAvailabilitiesByTutorId = async (tutorId) => {
  const exists = await checkActiveTutor(db, tutorId);
  if (!exists) {
    return { tutorFound: false, availabilities: [] };
  }

  const [rows] = await db.execute(
    `
      SELECT
        availability_id AS availabilityId,
        day_of_week AS dayOfWeek,
        start_time AS startTime,
        end_time AS endTime
      FROM tutor_availabilities
      WHERE tutor_id = ?
      ORDER BY day_of_week ASC, start_time ASC
    `,
    [tutorId],
  );

  return { tutorFound: true, availabilities: rows };
};

// Cập nhật toàn bộ lịch rảnh của gia sư (transaction)
const replaceTutorAvailabilities = async (tutorId, availabilities) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const tutorExists = await checkActiveTutor(connection, tutorId);
    if (!tutorExists) {
      await connection.rollback();
      return { status: "TUTOR_NOT_FOUND" };
    }

    await connection.execute(
      `
        DELETE FROM tutor_availabilities
        WHERE tutor_id = ?
      `,
      [tutorId],
    );

    for (const item of availabilities) {
      await connection.execute(
        `
          INSERT INTO tutor_availabilities (
            tutor_id,
            day_of_week,
            start_time,
            end_time
          )
          VALUES (?, ?, ?, ?)
        `,
        [tutorId, item.dayOfWeek, item.startTime, item.endTime],
      );
    }

    await connection.commit();

    const { availabilities: updated } = await getAvailabilitiesByTutorId(tutorId);
    return { status: "UPDATED", data: updated };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Xóa một khung giờ rảnh cụ thể thuộc gia sư
const removeTutorAvailability = async (tutorId, availabilityId) => {
  const tutorExists = await checkActiveTutor(db, tutorId);
  if (!tutorExists) {
    return { status: "TUTOR_NOT_FOUND" };
  }

  const [result] = await db.execute(
    `
      DELETE FROM tutor_availabilities
      WHERE availability_id = ?
        AND tutor_id = ?
    `,
    [availabilityId, tutorId],
  );

  if (result.affectedRows === 0) {
    return { status: "NOT_FOUND" };
  }

  return { status: "DELETED" };
};

export {
  getAvailabilitiesByTutorId,
  replaceTutorAvailabilities,
  removeTutorAvailability,
};

export default {
  getAvailabilitiesByTutorId,
  replaceTutorAvailabilities,
  removeTutorAvailability,
};
