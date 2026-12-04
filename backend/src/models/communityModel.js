export async function lockReviewTutor(conn, tutorId) {
  const [[row]] = await conn.execute(
    `
      SELECT id
      FROM tutors
      WHERE
        id = ?
        AND deleted_at IS NULL
      FOR UPDATE
    `,
    [tutorId],
  );

  return row;
}

export async function eligibleReviewSession(conn, student, tutor, month, session) {
  const [[row]] = await conn.execute(
    `
      SELECT id
      FROM sessions
      WHERE
        student_id = ?
        AND tutor_id = ?
        AND status = 'done'
        AND attendance_status IN ('present', 'late')
        AND start_at >= ?
        AND start_at < DATE_ADD(?, INTERVAL 1 MONTH)
        AND (
          ? IS NULL
          OR id = ?
        )
      LIMIT 1
    `,
    [student, tutor, month, month, session, session],
  );

  return row;
}

export async function addReview(conn, values) {
  const [result] = await conn.execute(
    `
      INSERT INTO reviews (
          tutor_id,
          parent_user_id,
          student_id,
          session_id,
          rating,
          comment,
          period_month
        )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    values,
  );
  await conn.execute(
    `
      UPDATE tutors
      SET
        rating_avg = (
          SELECT
            ROUND(AVG(rating), 2)
          FROM reviews
          WHERE
            tutor_id = ?
        ),
        rating_count = (
          SELECT
            COUNT(*)
          FROM reviews
          WHERE
            tutor_id = ?
        )
      WHERE
        id = ?
    `,
    [values[0], values[0], values[0]],
  );

  return String(result.insertId);
}

export async function reviews(conn, tutorId, page) {
  const where = `
    FROM reviews r
      JOIN tutors t ON t.id = r.tutor_id
      JOIN users u ON u.id = t.user_id
    WHERE
      t.id = ?
      AND t.status = 'approved'
      AND t.deleted_at IS NULL
      AND u.status = 'active'
      AND u.deleted_at IS NULL
  `;
  const [[{ total }]] = await conn.execute(
    `
      SELECT
        COUNT(*) total ${where}
    `,
    [tutorId],
  );
  const [rows] = await conn.execute(
    `
      SELECT
        r.id,
        r.rating,
        r.comment,
        r.period_month ${where}
      ORDER BY r.id DESC
      LIMIT ?
      OFFSET ?
    `,
    [tutorId, page.page_size, page.offset],
  );

  return { rows, total };
}

export async function scopedReviews(conn, parentId, page) {
  const [[{ total }]] = await conn.execute(
    `
      SELECT COUNT(*) AS total
      FROM reviews
      WHERE (? IS NULL OR parent_user_id = ?)
    `,
    [parentId, parentId],
  );
  const [rows] = await conn.execute(
    `
      SELECT r.*, student.full_name AS student_name,
        tutor_user.full_name AS tutor_name, parent_user.full_name AS parent_name
      FROM reviews AS r
      JOIN students AS student ON student.id = r.student_id
      JOIN tutors AS tutor ON tutor.id = r.tutor_id
      JOIN users AS tutor_user ON tutor_user.id = tutor.user_id
      JOIN users AS parent_user ON parent_user.id = r.parent_user_id
      WHERE (? IS NULL OR r.parent_user_id = ?)
      ORDER BY r.id DESC
      LIMIT ? OFFSET ?
    `,
    [parentId, parentId, page.page_size, page.offset],
  );
  return { rows, total };
}

export async function notifications(conn, userId, page) {
  const [[{ total }]] = await conn.execute(
    `
      SELECT
        COUNT(*) total
      FROM notifications
      WHERE
        user_id = ?
    `,
    [userId],
  );

  const [rows] = await conn.execute(
    `
      SELECT
        *
      FROM notifications
      WHERE
        user_id = ?
      ORDER BY id DESC
      LIMIT ?
      OFFSET ?
    `,
    [userId, page.page_size, page.offset],
  );

  return { rows, total };
}

export async function readNotification(conn, userId, id) {
  const [result] = await conn.execute(
    `
      UPDATE notifications
      SET
        read_at = COALESCE(read_at, NOW())
      WHERE
        user_id = ?
        AND id = ?
    `,
    [userId, id],
  );

  return result.affectedRows;
}
