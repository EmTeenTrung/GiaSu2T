import { pool, transaction } from "../models/database.js";
import * as model from "../models/changeRequestsModel.js";
import * as sessions from "../models/sessionsModel.js";
import { scopedClass } from "./classesService.js";
import { scopedSession } from "./sessionsService.js";
import { audit, notify } from "../models/auditModel.js";
import {
  assert,
  found,
  permit,
  id,
  same,
  text,
  optional,
  choice,
  dateTime,
  sqlMs,
  localSql,
  pagination,
  listed,
} from "../utils/apiUtils.js";

function enforceClassDate(classroom, start, end) {
  assert(
    classroom.status === "active" &&
      start.slice(0, 10) >= classroom.start_date &&
      (!classroom.end_date ||
        end.slice(0, 10) <= classroom.end_date ||
        (start.slice(0, 10) === classroom.end_date && end.endsWith("00:00:00"))),
    "Buổi nằm ngoài thời hạn lớp đang hoạt động",
    409,
    "CLASS_DATE",
  );
}

async function assertAvailable(conn, classroom, start, end, ignored = null) {
  assert(
    !(await sessions.conflicts(conn, classroom, start, end, ignored)).length,
    "Trùng lịch lớp, gia sư hoặc học sinh",
    409,
    "SCHEDULE_CONFLICT",
  );
}

export async function listChanges({ actor, query }) {
  permit(actor, "admin", "parent", "tutor");
  const page = pagination(query),
    { rows, total } = await model.listChanges(pool, actor, page);
  return listed(rows, page, total);
}

export function createChange({ actor, body }) {
  permit(actor, "admin", "parent", "tutor");
  const type = choice(body.type, ["absence", "reschedule", "makeup"], "type");
  return transaction(async (conn) => {
    const { session } = await scopedSession(conn, actor, id(body.session_id));
    const current = found(await sessions.session(conn, session.id, true));
    assert(
      current.status === (type === "makeup" ? "cancelled" : "scheduled"),
      "Trạng thái buổi không phù hợp",
      409,
      "CONFLICT",
    );
    const changeId = await model.createChange(conn, [
      session.id,
      actor.id,
      type,
      type === "absence" ? null : dateTime(body.proposed_start_at),
      text(body.reason, "reason", 500),
    ]);
    await audit(conn, actor, "change.created", "change_request", changeId);
    return { id: changeId, status: "pending" };
  });
}

async function applyApprovedChange(conn, actor, request) {
  const existingSession = found(await sessions.session(conn, request.session_id));
  const classroom = await scopedClass(conn, actor, existingSession.class_id, true);
  await sessions.lockResources(conn, classroom.tutor_id, classroom.student_id);
  const session = found(await sessions.session(conn, existingSession.id, true));
  const isMakeup = request.type === "makeup";
  const requiredStatus = isMakeup ? "cancelled" : "scheduled";
  assert(session.status === requiredStatus, "Buổi đã đổi trạng thái", 409, "CONFLICT");

  if (!isMakeup) {
    assert(
      !(await sessions.lockedPayrollForDate(conn, session.start_at)),
      "Kỳ lương đã khóa",
      409,
      "PAYROLL_LOCKED",
    );
  }
  if (request.type === "absence") {
    const cancelledBy = request.requester_role === "admin" ? "center" : request.requester_role;
    await sessions.cancelSession(conn, session.id, cancelledBy, request.reason);
    return null;
  }

  // Nếu buổi bù trước đó bị hủy, trỏ buổi mới về buổi gốc để không tạo chuỗi học bù.
  let originalSession = session;
  if (isMakeup && session.makeup_of_session_id) {
    originalSession = found(await sessions.session(conn, session.makeup_of_session_id, true));
  }
  const newStart = request.proposed_start_at;
  const originalDuration = sqlMs(originalSession.end_at) - sqlMs(originalSession.start_at);
  const newEnd = localSql(sqlMs(newStart) + originalDuration);
  enforceClassDate(classroom, newStart, newEnd);
  assert(
    sqlMs(newStart) > Date.now() && !(await sessions.lockedPayrollForDate(conn, newStart)),
    "Giờ mới phải ở tương lai và kỳ chưa khóa",
    409,
    "SESSION_LOCKED",
  );

  // Đổi giờ phải bỏ qua chính buổi đang sửa khi truy vấn trùng lịch.
  const ignoredSessionId = request.type === "reschedule" ? session.id : null;
  await assertAvailable(conn, classroom, newStart, newEnd, ignoredSessionId);
  if (request.type === "reschedule") {
    await sessions.moveSession(conn, session.id, newStart, newEnd);
    await audit(
      conn,
      actor,
      "session.rescheduled",
      "session",
      session.id,
      { start_at: session.start_at, end_at: session.end_at },
      { start_at: newStart, end_at: newEnd },
    );
    return null;
  }

  assert(
    originalSession.status === "cancelled" &&
      !originalSession.makeup_of_session_id &&
      same(originalSession.class_id, classroom.id) &&
      newStart > originalSession.start_at &&
      !(await sessions.activeMakeup(conn, originalSession.id)),
    "Buổi gốc không đủ điều kiện học bù",
    409,
    "MAKEUP_CONFLICT",
  );
  return sessions.createSession(conn, classroom, newStart, newEnd, originalSession.id);
}

export const handleChange =
  (approved) =>
  ({ actor, params, body }) => {
    permit(actor, "admin");
    return transaction(async (conn) => {
      const request = found(await model.change(conn, id(params.id), true));
      assert(request.status === "pending", "Yêu cầu đã được xử lý", 409, "CONFLICT");
      // Trạng thái yêu cầu và thay đổi lịch cùng commit. Nếu không xếp được lịch, yêu cầu vẫn pending.
      let makeupId = null;
      if (approved) {
        makeupId = await applyApprovedChange(conn, actor, request);
      }
      await model.handleChange(
        conn,
        request.id,
        approved,
        actor.id,
        optional(body.handled_note, "handled_note", 500),
      );
      await audit(
        conn,
        actor,
        approved ? "change.approved" : "change.rejected",
        "change_request",
        request.id,
        null,
        { makeup_session_id: makeupId },
      );
      await notify(
        conn,
        request.requested_by_user_id,
        "change.handled",
        "Yêu cầu đổi lịch đã được xử lý",
        "/change-requests",
      );
      return { id: request.id, status: approved ? "approved" : "rejected", makeup_session_id: makeupId };
    });
  };
