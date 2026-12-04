import { pool, transaction } from "../models/database.js";
import * as model from "../models/payrollModel.js";
import { audit } from "../models/auditModel.js";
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
  month,
  localSql,
  cents,
  decimal,
  pagination,
  listed,
} from "../utils/apiUtils.js";

export async function listPeriods({ actor, query }) {
  permit(actor, "admin");
  const page = pagination(query),
    { rows, total } = await model.periods(pool, page);
  return listed(rows, page, total);
}

export function createPeriod({ actor, body }) {
  permit(actor, "admin");
  return transaction(async (conn) => {
    const id = await model.createPeriod(conn, month(body.period_month));
    await audit(conn, actor, "payroll.created", "payroll_period", id);
    return { id, status: "open" };
  });
}

export function calculate({ actor, params }) {
  permit(actor, "admin");
  return transaction(async (conn) => {
    // Tính lương và khóa kỳ dùng cùng khóa dòng kỳ để không cộng thêm khi kỳ đang chốt.
    const period = found(await model.period(conn, id(params.id), true));
    assert(period.status === "open", "Kỳ lương đã khóa", 409, "PAYROLL_LOCKED");
    const sessions = await model.eligiblePayrollSessions(conn, period.period_month);
    const items = new Set();
    let added = 0;
    for (const session of sessions) {
      if (session.detail_id) {
        assert(
          same(session.detail_tutor_id, session.tutor_id) && session.detail_month === period.period_month,
          "Buổi đã nằm trong kỳ hoặc gia sư khác",
          409,
          "PAYROLL_MISMATCH",
        );
        continue;
      }
      const item = await model.createPayrollItem(conn, period.id, session.tutor_id, session.rate);
      assert(item.payment_status === "pending", "Khoản lương đã trả", 409, "PAYROLL_PAID");
      // Đơn giá theo giờ, nhân số phút rồi chia 60. Cộng 30 trước phép chia nguyên để làm tròn nửa lên.
      const amount = (cents(session.rate) * BigInt(session.minutes) + 30n) / 60n;
      await model.addPayrollDetail(conn, item.id, session, decimal(amount));
      items.add(item.id);
      added++;
    }
    for (const itemId of items) {
      const totals = await model.payrollTotals(conn, itemId);
      await model.updatePayrollTotals(conn, itemId, totals);
    }
    await audit(conn, actor, "payroll.calculated", "payroll_period", period.id, null, { added });
    return { added };
  });
}

export async function listPayroll({ actor, params, query }) {
  permit(actor, params.id ? "admin" : "tutor", "admin");
  const page = pagination(query),
    { rows, total } = await model.payrollItems(pool, actor, page, nullableId(params.id));
  return listed(rows, page, total);
}

export async function getPayroll({ actor, params }) {
  permit(actor, "tutor", "admin");
  const item = found(await model.payrollItem(pool, actor, id(params.id)));
  return { ...item, details: await model.payrollDetails(pool, item.id) };
}

export function lockPeriod({ actor, params }) {
  permit(actor, "admin");
  return transaction(async (conn) => {
    const period = found(await model.period(conn, id(params.id), true));
    assert(
      period.status === "open" && period.period_month.slice(0, 7) < localSql(Date.now()).slice(0, 7),
      "Chỉ khóa kỳ đã kết thúc",
      409,
      "PAYROLL_LOCKED",
    );
    assert(
      (await model.eligiblePayrollSessions(conn, period.period_month)).every(
        (item) =>
          item.detail_id &&
          same(item.detail_tutor_id, item.tutor_id) &&
          item.detail_month === period.period_month,
      ),
      "Cần tính hoặc đối soát các buổi còn thiếu",
      409,
      "PAYROLL_INCOMPLETE",
    );
    assert(
      !(await model.invalidPayrollDetail(conn, period.id)),
      "Chi tiết lương không khớp kỳ hoặc gia sư",
      409,
      "PAYROLL_MISMATCH",
    );
    const { rows } = await model.payrollItems(conn, actor, { page_size: 1000000, offset: 0 }, period.id);
    for (const item of rows) {
      const totals = await model.payrollTotals(conn, item.id);
      assert(
        Number(totals.sessions_count) === item.sessions_count &&
          Number(totals.total_minutes) === item.total_minutes &&
          cents(totals.gross, 14) === cents(item.gross, 14),
        "Chi tiết lương không khớp",
        409,
        "PAYROLL_MISMATCH",
      );
    }
    await model.lockPayrollPeriod(conn, period.id, actor.id);
    await audit(conn, actor, "payroll.locked", "payroll_period", period.id);
    return { id: period.id, status: "locked" };
  });
}

export const updatePayroll =
  (pay) =>
  ({ actor, params, body }) => {
    permit(actor, "admin");
    return transaction(async (conn) => {
      const existingItem = found(await model.payrollItem(conn, actor, id(params.id)));
      // Khóa kỳ trước khoản lương để dùng cùng thứ tự khóa với thao tác tính và chốt kỳ.
      const period = found(await model.period(conn, existingItem.period_id, true));
      const item = found(await model.payrollItem(conn, actor, existingItem.id, true));
      assert(
        item.payment_status === "pending" && period.status === (pay ? "locked" : "open"),
        "Trạng thái chi trả không phù hợp",
        409,
        "PAYROLL_LOCKED",
      );
      if (pay) {
        const method = choice(body.payment_method, ["cash", "transfer"], "payment_method");
        const reference = text(body.payment_reference, "payment_reference", 150);
        assert(
          cents(item.net_amount, 14) !== 0n || (method === "cash" && reference.startsWith("ZERO-")),
          "Phiếu quyết toán 0 dùng cash và tham chiếu bắt đầu bằng ZERO-",
        );
        await model.payPayroll(conn, item.id, method, reference, actor.id);
      } else {
        const adjustment = cents(body.adjustments, 14, true);
        const note = adjustment === 0n ? optional(body.note, "note", 500) : text(body.note, "note", 500);
        const net = cents(item.gross, 14) + adjustment;
        assert(net >= 0n && net <= 99999999999999n, "Tiền lương thực nhận ngoài phạm vi");
        await model.adjustPayroll(conn, item.id, decimal(adjustment), note);
      }
      await audit(conn, actor, pay ? "payroll.paid" : "payroll.adjusted", "payroll_item", item.id);
      return { id: item.id, payment_status: pay ? "paid" : "pending" };
    });
  };
