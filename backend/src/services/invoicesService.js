import { createHash } from "node:crypto";
import { pool, transaction } from "../models/database.js";
import * as model from "../models/invoicesModel.js";
import { getPlan } from "../models/classesModel.js";
import { session as findSession } from "../models/sessionsModel.js";
import { audit, notify } from "../models/auditModel.js";
import { scopedClass } from "./classesService.js";
import {
  assert,
  found,
  permit,
  id,
  nullableId,
  same,
  text,
  optional,
  choice,
  date,
  dateTime,
  localSql,
  cents,
  decimal,
  jsonArray,
  code,
  pagination,
  listed,
} from "../utils/apiUtils.js";

export async function listInvoices({ actor, query, params }) {
  permit(actor, "admin", "parent");
  const page = pagination(query),
    status =
      query.status == null ? null : choice(query.status, ["unpaid", "partial", "paid", "void"], "status");
  const { rows, total } = await model.listInvoices(
    pool,
    actor,
    { classId: nullableId(params.id ?? query.class_id), status },
    page,
  );
  return listed(rows, page, total);
}

export async function getInvoice({ actor, params }) {
  permit(actor, "admin", "parent");
  const invoice = found(await model.invoice(pool, id(params.id), actor));
  const detail = await model.invoiceDetail(pool, invoice, actor.role === "admin");
  const paid = detail.payments
    .filter((row) => !row.voided_at)
    .reduce((sum, row) => sum + cents(row.amount, 14), 0n);
  return {
    ...invoice,
    ...detail,
    paid_amount: decimal(paid),
    remaining_amount: invoice.status === "void" ? "0.00" : decimal(cents(invoice.amount, 14) - paid),
  };
}

async function findBillableSessions(conn, classroom, sessionIds) {
  const lockedSessions = new Map();
  // Khóa theo ID tăng dần để các yêu cầu lập hóa đơn đồng thời khóa buổi theo cùng thứ tự.
  const lockOrder = [...sessionIds].sort((first, second) => (BigInt(first) < BigInt(second) ? -1 : 1));
  for (const sessionId of lockOrder) {
    const session = found(await findSession(conn, sessionId, true));
    assert(
      same(session.class_id, classroom.id) &&
        session.status !== "cancelled" &&
        !(await model.activeLine(conn, session.id)),
      "Buổi không thuộc lớp, đã hủy hoặc đã có hóa đơn hiệu lực",
      409,
      "SESSION_NOT_BILLABLE",
    );
    lockedSessions.set(sessionId, session);
  }

  const billableIds = [];
  for (const sessionId of sessionIds) {
    const session = lockedSessions.get(sessionId);
    // Buổi bù dùng quyền học đã tính trên buổi gốc. Giữ lịch sử và tránh thu hai lần.
    if (session.makeup_of_session_id && (await model.billedLesson(conn, session.makeup_of_session_id, classroom.id))) {
      continue;
    }
    billableIds.push(sessionId);
  }
  assert(billableIds.length, "Các buổi đã được tính trong quyền học bù", 409, "SESSION_NOT_BILLABLE");
  return billableIds;
}

function calculateInvoiceAmounts(classroom, plan, sessionCount) {
  if (plan?.kind !== "package") {
    return Array.from({ length: sessionCount }, () => cents(classroom.price_per_session));
  }

  assert(
    sessionCount === plan.sessions_count,
    "Số buổi tính phí phải bằng số buổi của gói",
    409,
    "PACKAGE_SIZE",
  );
  const packagePrice = cents(plan.price);
  const pricePerSession = cents(classroom.price_per_session);
  // Dòng cuối hấp thụ phần chênh làm tròn để tổng các dòng bằng đúng giá gói.
  const finalAmount = packagePrice - pricePerSession * BigInt(sessionCount - 1);
  assert(
    pricePerSession >= 0n && finalAmount >= 0n,
    "Giá gói không phân bổ được với đơn giá đã chốt",
    409,
    "PACKAGE_PRICE",
  );
  return [...Array(sessionCount - 1).fill(pricePerSession), finalAmount];
}

export function issueInvoice({ actor, body }) {
  permit(actor, "admin");
  const sessionIds = jsonArray(body.session_ids, id, 200, 1);
  assert(new Set(sessionIds).size === sessionIds.length, "Danh sách buổi bị trùng");
  const issuedDate = date(body.issued_date ?? localSql(Date.now()).slice(0, 10), "issued_date");
  const dueDate = date(body.due_date, "due_date");
  assert(dueDate >= issuedDate, "Hạn thanh toán phải sau hoặc bằng ngày lập");
  // Hóa đơn, các dòng học phí và audit phải cùng commit để không có hóa đơn thiếu dòng.
  return transaction(async (conn) => {
    const classroom = await scopedClass(conn, actor, id(body.class_id), true);
    assert(classroom.parent_user_id, "Lớp chưa liên kết phụ huynh", 409, "CONFLICT");
    const plan = classroom.tuition_plan_id ? found(await getPlan(conn, classroom.tuition_plan_id)) : null;
    const billableIds = await findBillableSessions(conn, classroom, sessionIds);
    const amounts = calculateInvoiceAmounts(classroom, plan, billableIds.length);
    const totalAmount = amounts.reduce((total, amount) => total + amount, 0n);
    assert(totalAmount > 0n && totalAmount <= 99999999999999n, "Tổng hóa đơn ngoài phạm vi");

    const invoiceId = await model.insertInvoice(conn, [
      code("INV"),
      classroom.student_id,
      classroom.parent_user_id,
      classroom.id,
      optional(body.description, "description", 500),
      decimal(totalAmount),
      issuedDate,
      dueDate,
      billableIds.length,
    ]);
    for (const [index, sessionId] of billableIds.entries()) {
      await model.insertLine(conn, invoiceId, sessionId, classroom.student_id, decimal(amounts[index]));
    }
    await audit(conn, actor, "invoice.issued", "invoice", invoiceId, null, { amount: decimal(totalAmount) });
    await notify(
      conn,
      classroom.parent_user_id,
      "invoice.issued",
      "Có hóa đơn học phí mới",
      "/invoices/" + invoiceId,
    );
    return { id: invoiceId, amount: decimal(totalAmount), status: "unpaid" };
  });
}

function paymentStatus(total, received) {
  if (received === 0n) return "unpaid";
  if (received === total) return "paid";
  return "partial";
}

export function recordPayment({ actor, params, body, headers }) {
  permit(actor, "admin");
  const key = text(headers["idempotency-key"], "Idempotency-Key", 100);
  assert(/^[a-zA-Z0-9_-]{8,100}$/.test(key), "Idempotency-Key không hợp lệ");
  const amount = cents(body.amount, 14),
    method = choice(body.method, ["cash", "transfer"], "method");
  const receivedAt = dateTime(body.paid_at),
    note = optional(body.note, "note", 500);
  assert(amount > 0n && receivedAt <= localSql(Date.now()), "Số tiền hoặc thời điểm thu không hợp lệ");
  const payloadHash = createHash("sha256")
    .update(JSON.stringify([decimal(amount), method, receivedAt, note]))
    .digest("hex");
  return transaction(async (conn) => {
    const invoice = found(await model.invoice(conn, id(params.id), actor, true));
    // Khóa hóa đơn trước khi tra Idempotency-Key. Lần gửi lại phải chờ lần đầu commit.
    const retry = await model.paymentRetry(conn, actor.id, invoice.id, key);
    if (retry) {
      assert(
        retry.payloadHash === payloadHash,
        "Khóa đã dùng với nội dung khác",
        409,
        "IDEMPOTENCY_CONFLICT",
      );
      return retry.response;
    }
    const previouslyReceived = cents(await model.paid(conn, invoice.id), 14);
    const invoiceTotal = cents(invoice.amount, 14);
    assert(
      invoice.status !== "void" && amount <= invoiceTotal - previouslyReceived,
      "Hóa đơn đã hủy hoặc thu vượt số dư",
      409,
      "PAYMENT_LIMIT",
    );
    const paymentId = await model.insertPayment(conn, invoice.id, decimal(amount), method, receivedAt, note);
    const paidAmount = previouslyReceived + amount;
    const status = paymentStatus(invoiceTotal, paidAmount);
    await model.setInvoiceStatus(conn, invoice.id, status);
    const response = {
      id: paymentId,
      invoice_id: invoice.id,
      status,
      paid_amount: decimal(paidAmount),
      remaining_amount: decimal(invoiceTotal - paidAmount),
    };
    // Lưu dấu vân tay nội dung và phản hồi gốc trong audit, cùng transaction với khoản thu.
    await audit(conn, actor, "payment.recorded", "invoice", invoice.id, null, { key, payloadHash, response });
    return response;
  });
}

export function voidPayment({ actor, params, body }) {
  permit(actor, "admin");
  const reason = text(body.reason, "reason", 500);
  return transaction(async (conn) => {
    const pointer = found(await model.payment(conn, id(params.id)));
    const invoice = found(await model.invoice(conn, pointer.invoice_id, actor, true));
    const payment = found(await model.payment(conn, pointer.id, true));
    assert(invoice.status !== "void" && !payment.voided_at, "Khoản thu đã vô hiệu", 409, "CONFLICT");
    await model.voidPayment(conn, payment.id, reason, actor.id);
    const paid = cents(await model.paid(conn, invoice.id), 14);
    await model.setInvoiceStatus(conn, invoice.id, paymentStatus(cents(invoice.amount, 14), paid));
    await audit(conn, actor, "payment.voided", "payment", payment.id);
    return { id: payment.id, voided: true };
  });
}

export function voidInvoice({ actor, params, body }) {
  permit(actor, "admin");
  const reason = text(body.reason, "reason", 500);
  return transaction(async (conn) => {
    const invoice = found(await model.invoice(conn, id(params.id), actor, true));
    assert(
      invoice.status !== "void" && cents(await model.paid(conn, invoice.id), 14) === 0n,
      "Hóa đơn đã hủy hoặc còn khoản thu hiệu lực",
      409,
      "CONFLICT",
    );
    await model.voidInvoice(conn, invoice.id, reason, actor.id);
    await audit(conn, actor, "invoice.voided", "invoice", invoice.id);
    return { id: invoice.id, status: "void" };
  });
}
