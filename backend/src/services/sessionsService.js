import { pool, transaction } from "../models/database.js";
import * as model from "../models/sessionsModel.js";
import { scopedClass } from "./classesService.js";
import { audit } from "../models/auditModel.js";
import { timeToSeconds } from "../utils/validation.js";
import {
  assert,
  found,
  permit,
  id,
  nullableId,
  same,
  text,
  optional,
  integer,
  choice,
  clock,
  date,
  dateTime,
  sqlMs,
  localSql,
  jsonArray,
  pagination,
  listed,
} from "../utils/apiUtils.js";

export async function scopedSession(conn, actor, sessionId) {
  const session = found(await model.session(conn, sessionId));
  const classroom = await scopedClass(conn, actor, session.class_id);
  return { session, classroom };
}

export async function rules({ actor, params }) {
  const classroom = await scopedClass(pool, actor, id(params.id));
  return model.getRules(pool, classroom.id);
}

export function saveRules({ actor, params, body }) {
  permit(actor, "admin");
  const rules = jsonArray(
    body.items,
    (item) => {
      assert(item && typeof item === "object", "Lịch không hợp lệ");
      const day = integer(item.weekday, "weekday", 7),
        start = clock(item.start_time),
        duration = integer(item.duration_min, "duration_min", 480);
      assert(
        duration >= 30 && timeToSeconds(start) + duration * 60 <= 86400,
        "Thời lượng hoặc giờ kết thúc không hợp lệ",
      );
      return [day, start, duration];
    },
    7,
  );
  assert(new Set(rules.map((r) => r[0])).size === rules.length, "Mỗi lớp tối đa một lịch theo thứ");
  return transaction(async (conn) => {
    const classroom = await scopedClass(conn, actor, id(params.id), true);
    assert(["draft", "active"].includes(classroom.status), "Lớp đã kết thúc", 409, "CONFLICT");
    const result = await model.getRules(conn, classroom.id, rules);
    await audit(conn, actor, "class.rules_saved", "class", classroom.id);
    return result;
  });
}
const MILLISECONDS_PER_DAY = 86400000;
const dateRange = (from, to, max = 92) => {
  const start = Date.parse(date(from, "from") + "T00:00:00Z"),
    end = Date.parse(date(to, "to") + "T00:00:00Z");
  assert(end >= start && (end - start) / MILLISECONDS_PER_DAY < max, "Khoảng ngày không hợp lệ");
  return [start, end];
};

export function generateSessions({ actor, params, body }) {
  permit(actor, "admin");
  const [from, to] = dateRange(body.from, body.to);
  assert(body.preview == null || typeof body.preview === "boolean", "preview không hợp lệ");
  return transaction(async (conn) => {
    const classroom = await scopedClass(conn, actor, id(params.id), true);
    // Khóa gia sư và học sinh kể cả khi hai lớp khác nhau. Kiểm tra giờ và ghi buổi trong cùng transaction.
    await model.lockResources(conn, classroom.tutor_id, classroom.student_id);
    const rules = await model.getRules(conn, classroom.id);
    assert(classroom.status === "active" && rules.length, "Lớp cần hoạt động và có lịch", 409, "CONFLICT");
    const output = { created: [], available: [], existing: [], conflicts: [] };
    for (let dayTimestamp = from; dayTimestamp <= to; dayTimestamp += MILLISECONDS_PER_DAY) {
      const day = new Date(dayTimestamp);
      const weekday = day.getUTCDay() || 7;
      const rule = rules.find((item) => item.weekday === weekday);
      const dateOnly = day.toISOString().slice(0, 10);
      if (!rule || dateOnly < classroom.start_date || (classroom.end_date && dateOnly > classroom.end_date))
        continue;

      const start = dateOnly + " " + rule.start_time;
      const end = localSql(sqlMs(start) + rule.duration_min * 60000);
      const conflicts = await model.conflicts(conn, classroom, start, end);
      const sameSlot = conflicts.find(
        (item) => same(item.class_id, classroom.id) && item.start_at === start && item.end_at === end,
      );
      if (sameSlot) {
        // Chạy lại cùng lịch sẽ nhận ra buổi đã có và bỏ qua việc tạo bản ghi mới.
        output.existing.push(sameSlot.id);
      } else if (conflicts.length || (await model.lockedPayrollForDate(conn, start))) {
        output.conflicts.push({ start_at: start });
      } else if (body.preview) {
        output.available.push({ start_at: start, end_at: end });
      } else {
        output.created.push(await model.createSession(conn, classroom, start, end));
      }
    }
    if (!body.preview)
      await audit(conn, actor, "class.sessions_generated", "class", classroom.id, null, {
        created: output.created.length,
      });
    return output;
  });
}

export function addSession({ actor, params, body }) {
  permit(actor, "admin");
  const start = dateTime(body.start_at);
  const duration = integer(body.duration_min, "duration_min", 480);
  assert(duration >= 30, "Buổi học phải kéo dài ít nhất 30 phút");
  const end = localSql(sqlMs(start) + duration * 60000);
  return transaction(async (conn) => {
    const classroom = await scopedClass(conn, actor, id(params.id), true);
    const day = start.slice(0, 10);
    assert(
      classroom.status === "active" && day >= classroom.start_date &&
        (!classroom.end_date || end.slice(0, 10) <= classroom.end_date ||
          (day === classroom.end_date && end.endsWith("00:00:00"))),
      "Buổi nằm ngoài thời hạn lớp đang hoạt động",
      409,
      "CLASS_DATE",
    );
    // Khóa cùng tài nguyên như sinh lịch và đổi lịch để thời gian không bị ghi chồng.
    await model.lockResources(conn, classroom.tutor_id, classroom.student_id);
    assert(!(await model.lockedPayrollForDate(conn, start)), "Kỳ lương đã khóa", 409, "PAYROLL_LOCKED");
    assert(!(await model.conflicts(conn, classroom, start, end)).length,
      "Trùng lịch lớp, gia sư hoặc học sinh", 409, "SCHEDULE_CONFLICT");
    const sessionId = await model.createSession(conn, classroom, start, end);
    await audit(conn, actor, "session.created", "session", sessionId);
    return { id: sessionId, status: "scheduled" };
  });
}

export function cancelSession({ actor, params, body }) {
  permit(actor, "admin");
  const reason = text(body.reason, "reason", 500);
  return transaction(async (conn) => {
    const previous = found(await model.session(conn, id(params.id)));
    const classroom = await scopedClass(conn, actor, previous.class_id, true);
    await model.lockResources(conn, classroom.tutor_id, classroom.student_id);
    const session = found(await model.session(conn, previous.id, true));
    assert(session.status === "scheduled", "Chỉ hủy buổi đã lên lịch", 409, "SESSION_LOCKED");
    assert(!(await model.lockedPayrollForDate(conn, session.start_at)), "Kỳ lương đã khóa", 409, "PAYROLL_LOCKED");
    await model.cancelSession(conn, session.id, "center", reason);
    await audit(conn, actor, "session.cancelled", "session", session.id, null, { reason });
    return { id: session.id, status: "cancelled" };
  });
}

export async function listSessions({ actor, query, params }) {
  permit(actor, "admin", "parent", "tutor");
  const page = pagination(query),
    classId = nullableId(params.id ?? query.class_id);
  if (classId) await scopedClass(pool, actor, classId);
  let from = null,
    to = null;
  if (query.from != null || query.to != null) {
    const [rangeStart, rangeEnd] = dateRange(query.from, query.to);
    from = new Date(rangeStart).toISOString().slice(0, 10) + " 00:00:00";
    to = new Date(rangeEnd + MILLISECONDS_PER_DAY).toISOString().slice(0, 10) + " 00:00:00";
  }
  const { rows, total } = await model.findSessions(pool, actor, page, { classId, from, to });
  return listed(rows, page, total);
}

export const getSession = async ({ actor, params }) =>
  (await scopedSession(pool, actor, id(params.id))).session;

export function complete({ actor, params, body }) {
  permit(actor, "admin", "tutor");
  return transaction(async (conn) => {
    const { session } = await scopedSession(conn, actor, id(params.id));
    const current = found(await model.session(conn, session.id, true));
    assert(
      current.status === "scheduled" &&
        sqlMs(current.end_at) <= Date.now() &&
        !(await model.lockedPayrollForDate(conn, current.start_at)),
      "Buổi chưa kết thúc hoặc kỳ lương đã khóa",
      409,
      "SESSION_LOCKED",
    );
    const attendance = choice(
      body.attendance_status,
      ["present", "late", "absent_excused", "absent_unexcused"],
      "attendance_status",
    );
    await model.completeSession(
      conn,
      current.id,
      text(body.content_bullets, "content_bullets", 10000),
      attendance,
      optional(body.attendance_note, "attendance_note", 500),
    );
    await audit(conn, actor, "session.completed", "session", current.id);
    return { id: current.id, status: "done" };
  });
}
