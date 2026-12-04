import { sqlPage } from './sqlPage.js';

import { classAccessParams } from "./classesModel.js";

export async function getRules(conn, classId, rules) {
  if (rules) {
    await conn.execute(
      `
        DELETE FROM schedule_rules
        WHERE
          class_id = ?
      `,
      [classId],
    );
    for (const rule of rules)
      await conn.execute(
        `
          INSERT INTO schedule_rules (class_id, weekday, start_time, duration_min)
          VALUES (?, ?, ?, ?)
        `,
        [classId, ...rule],
      );
  }
  const [rows] = await conn.execute(
    `
      SELECT
        id,
        class_id,
        weekday,
        start_time,
        duration_min
      FROM schedule_rules
      WHERE
        class_id = ?
      ORDER BY weekday,
        start_time
    `,
    [classId],
  );

  return rows;
}

export async function lockResources(conn, tutorId, studentId) {
  // Các luồng ghi lịch dùng cùng thứ tự khóa gia sư rồi học sinh.
  await conn.execute(
    `
      SELECT id
      FROM tutors
      WHERE
        id = ?
      FOR UPDATE
    `,
    [tutorId],
  );
  await conn.execute(
    `
      SELECT id
      FROM students
      WHERE
        id = ?
      FOR UPDATE
    `,
    [studentId],
  );
}

export async function session(conn, id, lock = false) {
  const [[row]] = await conn.execute(
    `
      SELECT
        *
      FROM sessions
      WHERE
        id = ?
      ${lock ? "FOR UPDATE" : ""}
    `,
    [id],
  );

  return row;
}

export async function findSessions(conn, actor, page, filters) {
  const where = `
    FROM sessions s
      JOIN classes c ON c.id = s.class_id
      JOIN tutors t ON t.id = s.tutor_id
      LEFT JOIN parent_student ps ON ps.student_id = s.student_id
    WHERE
      c.deleted_at IS NULL
      AND (
        ? = 'admin'
        OR (
          ? = 'parent'
          AND ps.parent_user_id = ?
        )
        OR (
          ? = 'tutor'
          AND t.user_id = ?
        )
      )
      AND (
        ? IS NULL
        OR s.class_id = ?
      )
      AND (
        ? IS NULL
        OR s.start_at >= ?
      )
      AND (
        ? IS NULL
        OR s.start_at < ?
      )
  `;
  const args = [
    ...classAccessParams(actor.role, actor.id),
    filters.classId,
    filters.classId,
    filters.from,
    filters.from,
    filters.to,
    filters.to,
  ];
  const [[{ total }]] = await conn.execute(
    `
      SELECT
        COUNT(*) total ${where}
    `,
    args,
  );

  const [rows] = await conn.execute(
    `
      SELECT
        s.* ${where}
      ORDER BY s.start_at,
        s.id
      ${sqlPage(page)}
    `,
    [...args],
  );

  return { rows, total };
}

export async function conflicts(conn, classroom, proposedStart, proposedEnd, ignoredSessionId = null) {
  // Hai khoảng giao nhau khi mỗi khoảng bắt đầu trước lúc khoảng kia kết thúc.
  // Cùng lớp còn bị giới hạn một buổi chưa hủy mỗi ngày, kể cả hai giờ không giao nhau.
  const [rows] = await conn.execute(
    `
      SELECT
        id,
        class_id,
        start_at,
        end_at
      FROM sessions
      WHERE
        status <> 'cancelled'
        AND (
          ? IS NULL
          OR id <> ?
        )
        AND (
          (
            class_id = ?
            AND class_active_day = DATE(?)
          )
          OR (
            (
              tutor_id = ?
              OR student_id = ?
            )
            AND start_at < ?
            AND end_at > ?
          )
        )
      ORDER BY id
    `,
    [
      ignoredSessionId,
      ignoredSessionId,
      classroom.id,
      proposedStart,
      classroom.tutor_id,
      classroom.student_id,
      proposedEnd,
      proposedStart,
    ],
  );

  return rows;
}

export async function createSession(conn, classroom, start, end, makeupOfSessionId = null) {
  const [result] = await conn.execute(
    `
      INSERT INTO sessions (
          class_id,
          tutor_id,
          student_id,
          start_at,
          end_at,
          makeup_of_session_id
        )
      VALUES (?, ?, ?, ?, ?, ?)
    `,
    [classroom.id, classroom.tutor_id, classroom.student_id, start, end, makeupOfSessionId],
  );

  return String(result.insertId);
}

export async function completeSession(conn, id, bullets, attendance, note) {
  await conn.execute(
    `
      UPDATE sessions
      SET
        status = 'done',
        done_at = NOW(),
        content_bullets = ?,
        attendance_status = ?,
        attendance_note = ?
      WHERE
        id = ?
    `,
    [bullets, attendance, note, id],
  );
}

export async function moveSession(conn, id, start, end) {
  await conn.execute(
    `
      UPDATE sessions
      SET
        start_at = ?,
        end_at = ?
      WHERE
        id = ?
    `,
    [start, end, id],
  );
}

export async function cancelSession(conn, id, role, reason) {
  await conn.execute(
    `
      UPDATE sessions
      SET
        status = 'cancelled',
        cancel_reason = ?,
        cancelled_by = ?,
        cancelled_at = NOW()
      WHERE
        id = ?
    `,
    [reason, role, id],
  );
}

export async function activeMakeup(conn, source) {
  const [[row]] = await conn.execute(
    `
      SELECT id
      FROM sessions
      WHERE
        active_makeup_of_session_id = ?
    `,
    [source],
  );

  return row;
}

export async function lockedPayrollForDate(conn, start) {
  const [[row]] = await conn.execute(
    `
      SELECT status
      FROM payroll_periods
      WHERE
        period_month = ?
      FOR UPDATE
    `,
    [start.slice(0, 7) + "-01"],
  );

  return row?.status === "locked";
}
