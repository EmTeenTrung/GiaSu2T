import { pool, transaction } from "../models/database.js";
import * as model from "../models/adminModel.js";
import { student as findStudent, validParent } from "../models/studentsModel.js";
import { activeSubject } from "../models/catalogModel.js";
import { audit } from "../models/auditModel.js";
import {
  assert,
  found,
  permit,
  id,
  nullableId,
  text,
  optional,
  integer,
  choice,
  pagination,
  listed,
  date,
} from "../utils/apiUtils.js";

export async function createLead({ body }) {
  const phone = text(body.phone, "phone", 15),
    email = optional(body.email, "email", 190);
  assert(
    /^(0|\+84)[0-9]{9}$/.test(phone) && (!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)),
    "Thông tin liên hệ không hợp lệ",
  );
  const subjectId = nullableId(body.subject_id);
  if (subjectId) found(await activeSubject(pool, subjectId));
  const leadId = await model.createLead(pool, [
    text(body.name, "name", 150),
    phone,
    email,
    optional(body.need_text, "need_text", 3000),
    subjectId,
    body.grade == null ? null : integer(body.grade, "grade", 12),
    choice(body.source ?? "form", ["form", "chatbot"], "source"),
  ]);
  return { id: leadId, status: "new" };
}

export function updateLead({ actor, params, body }) {
  permit(actor, "admin");
  const leadId = id(params.id),
    status = choice(body.status, ["new", "contacted", "enrolled", "lost"], "status"),
    userId = nullableId(body.converted_user_id);
  return transaction(async (conn) => {
    assert(status !== "enrolled" || userId, "Lead đã đăng ký cần tài khoản liên kết");
    if (userId) found(await validParent(conn, userId));
    found(await model.updateLead(conn, leadId, status, optional(body.note, "note", 500), userId));
    await audit(conn, actor, "lead.updated", "lead", leadId);
    return { id: leadId, status };
  });
}

export function createAlert({ actor, body }) {
  permit(actor, "admin");
  assert(
    Number.isInteger(body.risk_score) && body.risk_score >= 0 && body.risk_score <= 100,
    "Điểm nguy cơ phải từ 0 đến 100",
  );
  const score = body.risk_score;
  let level = "high";
  if (score < 30) {
    level = "low";
  } else if (score < 60) {
    level = "medium";
  }
  return transaction(async (conn) => {
    const student = found(await findStudent(conn, id(body.student_id), true, actor.id));
    const alertId = await model.addAlert(conn, [
      student.id,
      student.parent_user_id,
      actor.id,
      score,
      level,
      choice(
        body.contact_method ?? "phone",
        ["phone", "sms", "zalo", "in_person", "other"],
        "contact_method",
      ),
      optional(body.note, "note", 500),
    ]);
    await audit(conn, actor, "alert.recorded", "alert_contact", alertId);
    return { id: alertId, risk_level: level };
  });
}

export const adminList =
  (key) =>
  async ({ actor, query }) => {
    permit(actor, "admin");
    const page = pagination(query);
    const filters = {
      search: query.search == null ? null : "%" + text(query.search, "search", 80) + "%",
      status:
        query.status == null
          ? null
          : choice(query.status, ["new", "contacted", "enrolled", "lost"], "status"),
      student: nullableId(query.student_id),
      entity: optional(query.entity, "entity", 80),
      action: optional(query.action, "action", 80),
      feature: query.feature == null ? null : choice(query.feature, ["report", "match", "chat"], "feature"),
      day: query.date == null ? null : date(query.date, "date"),
    };
    const { rows, total } = await model.listAdmin(pool, key, page, filters);
    return listed(rows, page, total);
  };

export function saveSetting({ actor, params, body }) {
  permit(actor, "admin");
  const key = choice(params.key, ["ai_daily_limit", "center_name"], "setting");
  const value = key === "ai_daily_limit" ? integer(body.value, "value", 200) : text(body.value, "value", 100);
  return transaction(async (conn) => {
    await model.saveSetting(conn, key, value);
    await audit(conn, actor, "setting.saved", "setting", null, null, { key });
    return { key, value };
  });
}

export function updateUser({ actor, params, body }) {
  permit(actor, "admin");
  const userId = id(params.id),
    status = choice(body.status, ["active", "pending", "locked"], "status");
  assert(typeof body.must_change_password === "boolean", "must_change_password phải là boolean");
  return transaction(async (conn) => {
    found(await model.updateUserState(conn, userId, status, body.must_change_password));
    // Thu hồi các phiên cũ cả khi mở khóa, tránh token trước lúc khóa hoạt động trở lại.
    await audit(conn, actor, "user.state_updated", "user", userId, null, { status, at: Date.now() });
    return { id: userId, status };
  });
}
