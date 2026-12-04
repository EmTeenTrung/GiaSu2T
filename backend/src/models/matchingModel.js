import { sqlPage } from './sqlPage.js';

export async function matchRequest(conn, requestId, lock = false) {
  const [[row]] = await conn.execute(
    `
      SELECT
        match_requests.*,
        (SELECT full_name FROM students WHERE id = match_requests.student_id) AS student_name
      FROM match_requests
      WHERE
        id = ?
      ${lock ? "FOR UPDATE" : ""}
    `,
    [requestId],
  );
  return row;
}

export async function listRequests(conn, role, userId, page) {
  const filter = `
    FROM match_requests r
    WHERE
      (
        ? = 'admin'
        OR (
          ? = 'parent'
          AND r.parent_user_id = ?
        )
        OR (
          ? = 'tutor'
          AND EXISTS (
            SELECT
              1
            FROM match_suggestions g
              JOIN tutors t ON t.id = g.tutor_id
            WHERE
              g.request_id = r.id
              AND g.selected_at IS NOT NULL
              AND t.user_id = ?
          )
        )
      )
  `;
  const values = [role, role, userId, role, userId];
  const [[{ total }]] = await conn.execute(
    `
      SELECT
        COUNT(*) total ${filter}
    `,
    values,
  );
  const [rows] = await conn.execute(
    `
      SELECT
        r.* ${filter}
      ORDER BY r.id DESC
      ${sqlPage(page)}
    `,
    [...values],
  );
  return { rows, total };
}

export async function insertRequest(conn, values) {
  const [result] = await conn.execute(
    `
      INSERT INTO match_requests (
          created_by_user_id,
          parent_user_id,
          student_id,
          subject_id,
          grade,
          district_id,
          ward_id,
          mode,
          preferred_slots,
          sessions_per_week,
          budget_per_hour,
          goal_tags,
          extras
        )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    values,
  );

  return String(result.insertId);
}

export async function candidates(conn, r, tutorId = null) {
  const [rows] = await conn.execute(
    `
      SELECT
        t.id,
        t.user_id,
        t.hourly_rate,
        t.rating_avg,
        t.rating_count,
        t.years_experience
      FROM tutors t
        JOIN users u ON u.id = t.user_id
        JOIN tutor_subjects ts ON ts.tutor_id = t.id
        JOIN subjects s ON s.id = ts.subject_id
      WHERE
        t.status = 'approved'
        AND t.deleted_at IS NULL
        AND u.status = 'active'
        AND u.deleted_at IS NULL
        AND s.active = 1
        AND ts.subject_id = ?
        AND JSON_CONTAINS(t.grade_levels, CAST(? AS JSON))
        AND JSON_CONTAINS(t.teaching_modes, JSON_QUOTE(?))
        AND t.hourly_rate <= CAST(? AS DECIMAL(12, 2)) * 1.10
        AND (
          ? = 'online'
          OR EXISTS (
            SELECT
              1
            FROM tutor_service_areas a
            WHERE
              a.tutor_id = t.id
              AND a.district_id = ?
              AND (
                a.ward_id IS NULL
                OR a.ward_id = ?
              )
          )
        )
        AND (
          ? IS NULL
          OR t.id = ?
        )
      ORDER BY t.id
    `,
    [
      r.subject_id,
      String(r.grade),
      r.mode,
      r.budget_per_hour,
      r.mode,
      r.district_id,
      r.ward_id,
      tutorId,
      tutorId,
    ],
  );

  return rows;
}

export async function availability(conn, tutorId) {
  const [rows] = await conn.execute(
    `
      SELECT
        weekday,
        start_time,
        end_time
      FROM tutor_availability
      WHERE
        tutor_id = ?
    `,
    [tutorId],
  );

  return rows;
}

export async function suggestions(conn, requestId) {
  const [rows] = await conn.execute(
    `
      SELECT
        g.id,
        g.request_id,
        g.tutor_id,
        g.rank_no,
        g.total_score,
        g.breakdown,
        g.ai_explanation,
        g.ai_mode,
        g.status,
        g.selected_at,
        g.confirmed_at,
        u.full_name,
        t.user_id AS tutor_user_id
      FROM match_suggestions g
        JOIN tutors t ON t.id = g.tutor_id
        JOIN users u ON u.id = t.user_id
      WHERE
        g.request_id = ?
      ORDER BY g.rank_no
    `,
    [requestId],
  );

  return rows;
}

export async function suggestion(conn, id, lock = false) {
  const [[row]] = await conn.execute(
    `
      SELECT
        g.*,
        t.user_id tutor_user_id
      FROM match_suggestions g
        JOIN tutors t ON t.id = g.tutor_id
      WHERE
        g.id = ?
      ${lock ? "FOR UPDATE" : ""}
    `,
    [id],
  );

  return row;
}

export async function replaceSuggestions(conn, requestId, rows, aiMode) {
  await conn.execute(
    `
      DELETE FROM match_suggestions
      WHERE
        request_id = ?
    `,
    [requestId],
  );
  for (const [index, row] of rows.entries())
    await conn.execute(
      `
        INSERT INTO match_suggestions (
            request_id,
            tutor_id,
            rank_no,
            total_score,
            breakdown,
            ai_explanation,
            ai_mode
          )
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      [requestId, row.id, index + 1, row.score, JSON.stringify(row.breakdown), row.explanation, aiMode],
    );
}

export async function setRequestStatus(conn, id, status) {
  await conn.execute(
    `
      UPDATE match_requests
      SET
        status = ?
      WHERE
        id = ?
    `,
    [status, id],
  );
}

export async function reviewSuggestion(conn, id, actor, status) {
  await conn.execute(
    `
      UPDATE match_suggestions
      SET
        status = ?,
        reviewed_at = NOW(),
        reviewed_by = ?
      WHERE
        id = ?
    `,
    [status, actor, id],
  );
}

export async function selectSuggestion(conn, id) {
  await conn.execute(
    `
      UPDATE match_suggestions
      SET
        selected_at = NOW()
      WHERE
        id = ?
    `,
    [id],
  );
}

export async function confirmSuggestion(conn, id, actor) {
  await conn.execute(
    `
      UPDATE match_suggestions
      SET
        confirmed_at = NOW(),
        confirmed_by = ?
      WHERE
        id = ?
    `,
    [actor, id],
  );
}
