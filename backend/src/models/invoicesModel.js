import { sqlPage } from './sqlPage.js';

export async function invoice(conn, id, actor, lock = false) {
  const [[row]] = await conn.execute(
    `
      SELECT
        i.*,
        s.full_name student_name
      FROM invoices i
        JOIN students s ON s.id = i.student_id
      WHERE
        i.id = ?
        AND (
          ? = 'admin'
          OR i.parent_user_id = ?
        )
      ${lock ? "FOR UPDATE" : ""}
    `,
    [id, actor.role, actor.id],
  );

  return row;
}
const paidAmount = `COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id=i.id AND p.voided_at IS NULL),0.00)`;

export async function listInvoices(conn, actor, filters, page) {
  const from = `
    FROM invoices i
      JOIN students s ON s.id = i.student_id
    WHERE
      (
        ? = 'admin'
        OR i.parent_user_id = ?
      )
      AND (
        ? IS NULL
        OR i.class_id = ?
      )
      AND (
        ? IS NULL
        OR i.status = ?
      )
  `;
  const args = [actor.role, actor.id, filters.classId, filters.classId, filters.status, filters.status];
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
        s.full_name student_name,
        ${paidAmount} paid_amount,
        IF(i.status = 'void', 0.00, i.amount - ${paidAmount}) remaining_amount ${from}
      ORDER BY i.id DESC
      ${sqlPage(page)}
    `,
    [...args],
  );

  return { rows, total };
}

export async function invoiceDetail(conn, invoice, includeVoided) {
  const [items] = await conn.execute(
    `
      SELECT
        *
      FROM invoice_items
      WHERE
        invoice_id = ?
      ORDER BY id
    `,
    [invoice.id],
  );
  const [payments] = await conn.execute(
    `
      SELECT
        *
      FROM payments
      WHERE
        invoice_id = ?
        AND (
          ?
          OR voided_at IS NULL
        )
      ORDER BY id
    `,
    [invoice.id, includeVoided],
  );

  return { items, payments };
}

export async function paid(conn, invoiceId) {
  const [[row]] = await conn.execute(
    `
      SELECT
        COALESCE(SUM(amount), 0.00) amount
      FROM payments
      WHERE
        invoice_id = ?
        AND voided_at IS NULL
    `,
    [invoiceId],
  );

  return row.amount;
}

export async function activeLine(conn, sessionId) {
  const [[row]] = await conn.execute(
    `
      SELECT id
      FROM invoice_items
      WHERE
        active_session_id = ?
    `,
    [sessionId],
  );
  return row;
}

export async function billedLesson(conn, originalId, classId) {
  const [[row]] = await conn.execute(
    `
      SELECT item.id
      FROM sessions AS session
      JOIN invoice_items AS item ON item.active_session_id = session.id
      WHERE session.class_id = ?
        AND (session.id = ? OR session.makeup_of_session_id = ?)
      LIMIT 1
    `,
    [classId, originalId, originalId],
  );
  return Boolean(row);
}

export async function insertInvoice(conn, values) {
  const [result] = await conn.execute(
    `
      INSERT INTO invoices (
          code,
          student_id,
          parent_user_id,
          class_id,
          description,
          amount,
          issued_date,
          due_date,
          sessions_count
        )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    values,
  );

  return String(result.insertId);
}

export async function insertLine(conn, invoiceId, sessionId, studentId, amount) {
  await conn.execute(
    `
      INSERT INTO invoice_items (invoice_id, session_id, student_id, amount)
      VALUES (?, ?, ?, ?)
    `,
    [invoiceId, sessionId, studentId, amount],
  );
}

export async function paymentRetry(conn, actorId, invoiceId, key) {
  const [[row]] = await conn.execute(
    `
      SELECT new_json
      FROM audit_logs
      WHERE
        user_id = ?
        AND entity = 'invoice'
        AND entity_id = ?
        AND action = 'payment.recorded'
        AND JSON_UNQUOTE(JSON_EXTRACT(new_json, '$.key')) = ?
      ORDER BY id DESC
      LIMIT 1
    `,
    [actorId, invoiceId, key],
  );

  return row?.new_json;
}

export async function insertPayment(conn, invoiceId, amount, method, paidAt, note) {
  const [result] = await conn.execute(
    `
      INSERT INTO payments (invoice_id, amount, method, paid_at, note)
      VALUES (?, ?, ?, ?, ?)
    `,
    [invoiceId, amount, method, paidAt, note],
  );

  return String(result.insertId);
}

export async function setInvoiceStatus(conn, invoiceId, status) {
  await conn.execute(
    `
      UPDATE invoices
      SET
        status = ?
      WHERE
        id = ?
    `,
    [status, invoiceId],
  );
}

export async function payment(conn, paymentId, lock = false) {
  const [[row]] = await conn.execute(
    `
      SELECT
        *
      FROM payments
      WHERE
        id = ?
      ${lock ? "FOR UPDATE" : ""}
    `,
    [paymentId],
  );
  return row;
}

export async function voidPayment(conn, id, reason, adminId) {
  await conn.execute(
    `
      UPDATE payments
      SET
        void_reason = ?,
        voided_at = NOW(),
        voided_by = ?
      WHERE
        id = ?
    `,
    [reason, adminId, id],
  );
}

export async function voidInvoice(conn, id, reason, adminId) {
  await conn.execute(
    `
      UPDATE invoice_items
      SET
        status = 'void',
        void_reason = ?,
        voided_at = NOW(),
        voided_by = ?
      WHERE
        invoice_id = ?
        AND status = 'active'
    `,
    [reason, adminId, id],
  );
  await conn.execute(
    `
      UPDATE invoices
      SET
        status = 'void',
        void_reason = ?,
        voided_at = NOW()
      WHERE
        id = ?
    `,
    [reason, id],
  );
}
