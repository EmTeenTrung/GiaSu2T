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

// Lấy danh sách môn học của gia sư
const getSubjectsByTutorId = async (tutorId) => {
  const exists = await checkActiveTutor(db, tutorId);
  if (!exists) {
    return { tutorFound: false, subjects: [] };
  }

  const [rows] = await db.execute(
    `
      SELECT
        ts.subject_id AS subjectId,
        s.subject_name AS subjectName,
        ts.proficiency_level AS proficiencyLevel
      FROM tutor_subjects ts
      JOIN subjects s ON ts.subject_id = s.subject_id
      WHERE ts.tutor_id = ?
      ORDER BY s.subject_id ASC
    `,
    [tutorId],
  );

  return { tutorFound: true, subjects: rows };
};

// Cập nhật toàn bộ danh sách môn học của gia sư (transaction)
const replaceTutorSubjects = async (tutorId, subjects) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const tutorExists = await checkActiveTutor(connection, tutorId);
    if (!tutorExists) {
      await connection.rollback();
      return { status: "TUTOR_NOT_FOUND" };
    }

    if (subjects.length > 0) {
      const subjectIds = subjects.map((s) => s.subjectId);
      const placeholders = subjectIds.map(() => "?").join(", ");

      const [validSubjects] = await connection.execute(
        `
          SELECT subject_id
          FROM subjects
          WHERE subject_id IN (${placeholders})
            AND is_active = 1
        `,
        subjectIds,
      );

      if (validSubjects.length !== subjectIds.length) {
        await connection.rollback();
        return { status: "SUBJECT_NOT_FOUND" };
      }
    }

    await connection.execute(
      `
        DELETE FROM tutor_subjects
        WHERE tutor_id = ?
      `,
      [tutorId],
    );

    for (const item of subjects) {
      await connection.execute(
        `
          INSERT INTO tutor_subjects (
            tutor_id,
            subject_id,
            proficiency_level
          )
          VALUES (?, ?, ?)
        `,
        [tutorId, item.subjectId, item.proficiencyLevel ?? null],
      );
    }

    await connection.commit();

    const { subjects: updated } = await getSubjectsByTutorId(tutorId);
    return { status: "UPDATED", data: updated };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Xóa một môn học khỏi gia sư
const removeTutorSubject = async (tutorId, subjectId) => {
  const tutorExists = await checkActiveTutor(db, tutorId);
  if (!tutorExists) {
    return { status: "TUTOR_NOT_FOUND" };
  }

  const [result] = await db.execute(
    `
      DELETE FROM tutor_subjects
      WHERE tutor_id = ?
        AND subject_id = ?
    `,
    [tutorId, subjectId],
  );

  if (result.affectedRows === 0) {
    return { status: "NOT_ASSIGNED" };
  }

  return { status: "DELETED" };
};

export { getSubjectsByTutorId, replaceTutorSubjects, removeTutorSubject };

export default {
  getSubjectsByTutorId,
  replaceTutorSubjects,
  removeTutorSubject,
};
