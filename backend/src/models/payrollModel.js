export async function period(conn, id, lock = false) {
  const [[row]] = await conn.execute(
    `
      SELECT
        *
      FROM payroll_periods
      WHERE
        id = ?
      ${lock ? "FOR UPDATE" : ""}
    `,
    [id],
  );
  return row;
}

export async function periods(conn, page) {
  const [[{ total }]] = await conn.execute(`
    SELECT
      COUNT(*) total
    FROM payroll_periods
  `);
  const [rows] = await conn.execute(
    `
      SELECT
        *
      FROM payroll_periods
      ORDER BY period_month DESC
      LIMIT ?
      OFFSET ?
    `,
    [page.page_size, page.offset],
  );

  return { rows, total };
}

export async function createPeriod(conn, month) {
  const [result] = await conn.execute(
    `
      INSERT INTO payroll_periods (period_month)
      VALUES (?)
    `,
    [month],
  );
  return String(result.insertId);
}

export async function eligiblePayrollSessions(conn, month) {
  const [rows] = await conn.execute(
    `
      SELECT
        s.id,
        s.tutor_id,
        TIMESTAMPDIFF(MINUTE, s.start_at, s.end_at) AS minutes,
        t.pay_rate_per_hour AS rate,
        d.id AS detail_id,
        i.tutor_id AS detail_tutor_id,
        p.period_month AS detail_month
      FROM sessions s
        JOIN tutors t ON t.id = s.tutor_id
        LEFT JOIN payroll_item_details d ON d.session_id = s.id
        LEFT JOIN payroll_items i ON i.id = d.payroll_item_id
        LEFT JOIN payroll_periods p ON p.id = i.period_id
      WHERE
        s.status = 'done'
        AND s.attendance_status IN ('present', 'late')
        AND s.start_at >= ?
        AND s.start_at < DATE_ADD(?, INTERVAL 1 MONTH)
      ORDER BY s.tutor_id,
        s.id
    `,
    [month, month],
  );

  return rows;
}

export async function createPayrollItem(conn, periodId, tutorId, rate) {
  await conn.execute(
    `
      INSERT INTO payroll_items (period_id, tutor_id, rate)
      VALUES (?, ?, ?)
      ON DUPLICATE KEY UPDATE
        id = id
    `,
    [periodId, tutorId, rate],
  );

  const [[row]] = await conn.execute(
    `
      SELECT
        id,
        payment_status
      FROM payroll_items
      WHERE
        period_id = ?
        AND tutor_id = ?
      FOR UPDATE
    `,
    [periodId, tutorId],
  );

  return row;
}

export async function addPayrollDetail(conn, itemId, session, amount) {
  await conn.execute(
    `
      INSERT INTO payroll_item_details (payroll_item_id, session_id, earning_type, minutes, rate, amount)
      VALUES (?, ?, 'completed', ?, ?, ?)
    `,
    [itemId, session.id, session.minutes, session.rate, amount],
  );
}

export async function payrollTotals(conn, itemId) {
  const [[row]] = await conn.execute(
    `
      SELECT
        COUNT(*) sessions_count,
        COALESCE(SUM(minutes), 0) total_minutes,
        COALESCE(SUM(amount), 0) gross
      FROM payroll_item_details
      WHERE
        payroll_item_id = ?
    `,
    [itemId],
  );

  return row;
}

export async function updatePayrollTotals(conn, itemId, totals) {
  await conn.execute(
    `
      UPDATE payroll_items
      SET
        sessions_count = ?,
        total_minutes = ?,
        gross = ?
      WHERE
        id = ?
    `,
    [totals.sessions_count, totals.total_minutes, totals.gross, itemId],
  );
}

export async function payrollItems(conn, actor, page, periodId = null) {
  const from = `
    FROM payroll_items i
      JOIN tutors t ON t.id = i.tutor_id
      JOIN payroll_periods p ON p.id = i.period_id
    WHERE
      (
        ? = 'admin'
        OR t.user_id = ?
      )
      AND (
        ? IS NULL
        OR i.period_id = ?
      )
  `;
  const args = [actor.role, actor.id, periodId, periodId];
  const [[{ total }]] = await conn.execute(
    `
      SELECT
        COUNT(*) total ${from}
    `,
    args,
  );
  const [rows] = await conn.execute(
    `
      SELECT
        i.*,
        p.period_month,
        p.status period_status ${from}
      ORDER BY p.period_month DESC,
        i.id
      LIMIT ?
      OFFSET ?
    `,
    [...args, page.page_size, page.offset],
  );

  return { rows, total };
}

export async function payrollItem(conn, actor, id, lock = false) {
  const [[row]] = await conn.execute(
    `
      SELECT
        i.*,
        p.period_month,
        p.status period_status
      FROM payroll_items i
        JOIN tutors t ON t.id = i.tutor_id
        JOIN payroll_periods p ON p.id = i.period_id
      WHERE
        i.id = ?
        AND (
          ? = 'admin'
          OR t.user_id = ?
        )
      ${lock ? "FOR UPDATE" : ""}
    `,
    [id, actor.role, actor.id],
  );

  return row;
}

export async function payrollDetails(conn, itemId) {
  const [rows] = await conn.execute(
    `
      SELECT
        *
      FROM payroll_item_details
      WHERE
        payroll_item_id = ?
      ORDER BY session_id
    `,
    [itemId],
  );

  return rows;
}

export async function invalidPayrollDetail(conn, periodId) {
  const [[row]] = await conn.execute(
    `
      SELECT d.id
      FROM payroll_item_details d
        JOIN payroll_items i ON i.id = d.payroll_item_id
        JOIN payroll_periods p ON p.id = i.period_id
        JOIN sessions s ON s.id = d.session_id
      WHERE
        p.id = ?
        AND (
          s.tutor_id <> i.tutor_id
          OR s.start_at < p.period_month
          OR s.start_at >= DATE_ADD(p.period_month, INTERVAL 1 MONTH)
          OR d.earning_type <> 'completed'
          OR s.status <> 'done'
          OR s.attendance_status NOT IN('present', 'late')
        )
      LIMIT 1
    `,
    [periodId],
  );

  return row;
}

export async function lockPayrollPeriod(conn, periodId, adminId) {
  await conn.execute(
    `
      UPDATE payroll_periods
      SET
        status = 'locked',
        locked_at = NOW(),
        locked_by = ?
      WHERE
        id = ?
    `,
    [adminId, periodId],
  );
}

export async function adjustPayroll(conn, itemId, adjustments, note) {
  await conn.execute(
    `
      UPDATE payroll_items
      SET
        adjustments = ?,
        note = ?
      WHERE
        id = ?
    `,
    [adjustments, note, itemId],
  );
}

export async function payPayroll(conn, itemId, method, reference, adminId) {
  await conn.execute(
    `
      UPDATE payroll_items
      SET
        payment_status = 'paid',
        paid_at = NOW(),
        paid_by = ?,
        payment_method = ?,
        payment_reference = ?
      WHERE
        id = ?
    `,
    [adminId, method, reference, itemId],
  );
}
