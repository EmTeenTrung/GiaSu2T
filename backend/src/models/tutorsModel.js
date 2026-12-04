const publicTutorFields = `t.id,u.full_name,u.avatar_url,t.bio,t.education,t.years_experience,t.grade_levels,t.district_id,t.ward_id,
  t.hourly_rate,t.teaching_modes,t.gender,t.rating_avg,t.rating_count`;

export async function publicTutors(conn, filters, page, tutorId = null) {
  const { subject, grade, mode, district } = filters;
  const where = `
    FROM tutors t
      JOIN users u ON u.id = t.user_id
    WHERE
      t.deleted_at IS NULL
      AND t.status = 'approved'
      AND u.status = 'active'
      AND u.deleted_at IS NULL
      AND (
        ? IS NULL
        OR t.id = ?
      )
      AND (
        ? IS NULL
        OR EXISTS (
          SELECT
            1
          FROM tutor_subjects ts
            JOIN subjects subj ON subj.id = ts.subject_id
          WHERE
            ts.tutor_id = t.id
            AND ts.subject_id = ?
            AND subj.active = 1
        )
      )
      AND (
        ? IS NULL
        OR JSON_CONTAINS(t.grade_levels, CAST(? AS JSON))
      )
      AND (
        ? IS NULL
        OR JSON_CONTAINS(t.teaching_modes, JSON_QUOTE(?))
      )
      AND (
        ? IS NULL
        OR EXISTS (
          SELECT
            1
          FROM tutor_service_areas a
          WHERE
            a.tutor_id = t.id
            AND a.district_id = ?
        )
      )
  `;
  const inputs = [
    tutorId,
    tutorId,
    subject,
    subject,
    grade,
    grade == null ? null : String(grade),
    mode,
    mode,
    district,
    district,
  ];
  const [[{ total }]] = await conn.execute(
    `
      SELECT
        COUNT(*) total ${where}
    `,
    inputs,
  );
  const [rows] = await conn.execute(
    `
      SELECT
        ${publicTutorFields} ${where}
      ORDER BY t.rating_avg DESC,
        t.id
      LIMIT ?
      OFFSET ?
    `,
    [...inputs, page.page_size, page.offset],
  );

  return { rows, total };
}

export async function tutorProfile(conn, userId, lock = false) {
  const [[row]] = await conn.execute(
    `
      SELECT
        *
      FROM tutors
      WHERE
        user_id = ?
        AND deleted_at IS NULL
      ${lock ? "FOR UPDATE" : ""}
    `,
    [userId],
  );

  return row;
}

export async function saveTutor(conn, userId, values, tutorId) {
  if (tutorId) {
    await conn.execute(
      `
        UPDATE tutors
        SET
          bio = ?,
          education = ?,
          years_experience = ?,
          grade_levels = ?,
          district_id = ?,
          ward_id = ?,
          hourly_rate = ?,
          teaching_modes = ?,
          gender = ?
        WHERE
          id = ?
      `,
      [...values, tutorId],
    );

    return tutorId;
  }
  const [result] = await conn.execute(
    `
      INSERT INTO tutors (
          bio,
          education,
          years_experience,
          grade_levels,
          district_id,
          ward_id,
          hourly_rate,
          teaching_modes,
          gender,
          user_id
        )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [...values, userId],
  );

  return String(result.insertId);
}
const resources = {
  subjects: { table: "tutor_subjects", columns: ["subject_id"] },
  "service-areas": { table: "tutor_service_areas", columns: ["district_id", "ward_id"] },
  availability: { table: "tutor_availability", columns: ["weekday", "start_time", "end_time"] },
};

export async function tutorResource(conn, tutorId, key, items) {
  const { table, columns } = resources[key];
  if (items) {
    await conn.execute(
      `
        DELETE FROM ${table}
        WHERE
          tutor_id = ?
      `,
      [tutorId],
    );
    for (const values of items)
      await conn.execute(
        `
          INSERT INTO ${table} (tutor_id, ${columns.join(",")})
          VALUES (${[tutorId, ...values].map(() => "?").join(",")})
        `,
        [tutorId, ...values],
      );
  }
  const [rows] = await conn.execute(
    `
      SELECT
        ${columns.join(",")}
      FROM ${table}
      WHERE
        tutor_id = ?
      ORDER BY ${columns.join(",")}
    `,
    [tutorId],
  );

  return rows;
}

export async function withSubjects(conn, tutors) {
  if (!tutors.length) return tutors;
  const tutorIds = tutors.map((tutor) => tutor.id);
  const ids = tutorIds.map(() => "?").join(", ");
  const [rows] = await conn.execute(
    `
      SELECT tutor_id, subject_id
      FROM tutor_subjects
      WHERE tutor_id IN (${ids})
      ORDER BY subject_id
    `,
    tutorIds,
  );
  const subjects = new Map(tutorIds.map((id) => [id, []]));
  for (const { tutor_id, subject_id } of rows) subjects.get(tutor_id)?.push({ subject_id });
  return tutors.map((tutor) => ({ ...tutor, subjects: subjects.get(tutor.id) }));
}

export async function withPublicResources(conn, tutors) {
  const rows = await withSubjects(conn, tutors);
  if (!rows.length) return rows;
  const ids = rows.map((row) => row.id);
  const placeholders = ids.map(() => "?").join(", ");
  const [areas] = await conn.execute(
    `
      SELECT tutor_id, district_id, ward_id
      FROM tutor_service_areas
      WHERE tutor_id IN (${placeholders})
      ORDER BY id
    `,
    ids,
  );
  const areasByTutor = new Map(ids.map((id) => [id, []]));
  for (const { tutor_id, district_id, ward_id } of areas) {
    areasByTutor.get(tutor_id)?.push({ district_id, ward_id });
  }
  return rows.map((row) => ({ ...row, service_areas: areasByTutor.get(row.id) }));
}

export async function listTutorApplications(conn, status, page) {
  const values = [status, status];
  const [[{ total }]] = await conn.execute(
    `
      SELECT
        COUNT(*) total
      FROM tutors
      WHERE
        deleted_at IS NULL
        AND (
          ? IS NULL
          OR status = ?
        )
    `,
    values,
  );

  const [rows] = await conn.execute(
    `
      SELECT
        t.*,
        u.full_name,
        u.email,
        u.phone,
        u.status AS user_status
      FROM tutors t
        JOIN users u ON u.id = t.user_id
      WHERE
        t.deleted_at IS NULL
        AND (
          ? IS NULL
          OR t.status = ?
        )
      ORDER BY t.id DESC
      LIMIT ?
      OFFSET ?
    `,
    [...values, page.page_size, page.offset],
  );

  return { rows: await withSubjects(conn, rows), total };
}

export async function lockTutorReview(conn, tutorId) {
  const [rows] = await conn.execute(`
    SELECT id, user_id, status, rejection_reason, pay_rate_per_hour
    FROM tutors
    WHERE id = ? AND deleted_at IS NULL
    FOR UPDATE
  `, [tutorId]);
  return rows[0];
}

export async function notifyTutorReview(conn, userId, status, reason) {
  const approved = status === 'approved';
  await conn.execute(`
    INSERT INTO notifications (user_id, type, title, body, link)
    VALUES (?, 'tutor_review', ?, ?, 'pages/tutor/profile.html')
  `, [userId,
    approved ? 'Hồ sơ gia sư đã được duyệt' : 'Hồ sơ gia sư bị từ chối',
    approved ? 'Bạn có thể xem hồ sơ và tiếp tục nhận đề xuất lớp.'
      : 'Lý do: ' + reason + '. Hãy sửa hồ sơ, lưu thay đổi rồi bấm Gửi hồ sơ duyệt lại.',
  ]);
}

export async function adminTutor(conn, tutorId, status, reason, payRate) {
  const [result] = await conn.execute(
    `
      UPDATE tutors
      SET
        status = COALESCE(?, status),
        rejection_reason = IF(? IS NULL, rejection_reason, ?),
        pay_rate_per_hour = COALESCE(?, pay_rate_per_hour)
      WHERE
        id = ?
        AND deleted_at IS NULL
    `,
    [status, status, reason, payRate, tutorId],
  );

  return result.affectedRows;
}

export async function resubmitTutor(conn, tutorId) {
  const [result] = await conn.execute(
    `
      UPDATE tutors
      SET
        status = 'pending',
        rejection_reason = NULL
      WHERE
        id = ?
        AND status = 'rejected'
    `,
    [tutorId],
  );

  return result.affectedRows;
}
