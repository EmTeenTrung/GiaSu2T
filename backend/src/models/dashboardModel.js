import db from "../config/database.js";

const getManagerDashboardStats = async () => {
  const [[parentRow]] = await db.execute(
    "SELECT COUNT(*) AS totalParents FROM parent_profiles",
  );
  const [[studentRow]] = await db.execute(
    "SELECT COUNT(*) AS totalStudents FROM students WHERE status <> 'ARCHIVED'",
  );
  const [[tutorRow]] = await db.execute(
    "SELECT COUNT(*) AS totalTutors FROM tutor_profiles",
  );
  const [[userRow]] = await db.execute(
    "SELECT COUNT(*) AS totalUsers FROM users",
  );

  return {
    totalParents: Number(parentRow.totalParents || 0),
    totalStudents: Number(studentRow.totalStudents || 0),
    totalTutors: Number(tutorRow.totalTutors || 0),
    totalUsers: Number(userRow.totalUsers || 0),
  };
};

const getParentDashboardData = async (userId) => {
  const [parentRows] = await db.execute(
    "SELECT parent_id FROM parent_profiles WHERE user_id = ? LIMIT 1",
    [userId],
  );

  if (parentRows.length === 0) {
    return null;
  }

  const parentId = parentRows[0].parent_id;

  const [students] = await db.execute(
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
        sg.relationship
      FROM student_guardians sg
      JOIN students s ON sg.student_id = s.student_id
      WHERE sg.parent_id = ?
        AND s.status <> 'ARCHIVED'
      ORDER BY s.student_id DESC
    `,
    [parentId],
  );

  const [classes] = await db.execute(
    `
      SELECT
        c.class_id,
        c.class_name,
        c.class_type,
        c.teaching_mode,
        c.status AS class_status,
        c.start_date,
        c.end_date,
        sub.subject_name,
        s.student_id,
        s.full_name AS student_name,
        u.full_name AS tutor_name
      FROM student_guardians sg
      JOIN students s ON sg.student_id = s.student_id
      JOIN class_students cs ON s.student_id = cs.student_id
      JOIN classes c ON cs.class_id = c.class_id
      JOIN subjects sub ON c.subject_id = sub.subject_id
      JOIN tutor_profiles tp ON c.tutor_id = tp.tutor_id
      JOIN users u ON tp.user_id = u.user_id
      WHERE sg.parent_id = ?
        AND cs.status = 'ACTIVE'
        AND c.status IN ('READY', 'ACTIVE', 'PAUSED')
      ORDER BY c.class_id DESC
    `,
    [parentId],
  );

  return {
    parentId,
    totalStudents: students.length,
    students,
    totalClasses: classes.length,
    classes,
  };
};

export { getManagerDashboardStats, getParentDashboardData };

export default {
  getManagerDashboardStats,
  getParentDashboardData,
};
