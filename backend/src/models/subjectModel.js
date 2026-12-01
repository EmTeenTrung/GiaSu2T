import db from "../config/database.js";

const getActiveSubjects = async () => {
  const [rows] = await db.execute(
    `
      SELECT
        subject_id AS subjectId,
        subject_name AS subjectName,
        description,
        status
      FROM subjects
      WHERE status = 'ACTIVE'
      ORDER BY subject_name ASC
    `,
  );
  return rows;
};

const createSubject = async ({ subjectName, description }) => {
  const [result] = await db.execute(
    `
      INSERT INTO subjects (subject_name, description, status)
      VALUES (?, ?, 'ACTIVE')
    `,
    [subjectName, description || null],
  );
  return result.insertId;
};

export { getActiveSubjects, createSubject };

export default {
  getActiveSubjects,
  createSubject,
};
