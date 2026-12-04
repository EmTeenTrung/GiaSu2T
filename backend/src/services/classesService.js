import { pool, transaction } from "../models/database.js";
import * as model from "../models/classesModel.js";
import * as matching from "../models/matchingModel.js";
import * as students from "../models/studentsModel.js";
import { lockResources } from "../models/sessionsModel.js";
import { isEligible } from "./matchingService.js";
import { audit } from "../models/auditModel.js";
import { mode } from "./catalogService.js";
import {
  assert,
  found,
  permit,
  id,
  nullableId,
  same,
  code,
  text,
  date,
  cents,
  decimal,
  pagination,
  listed,
} from "../utils/apiUtils.js";

export async function scopedClass(conn, actor, classId, lock = false) {
  permit(actor, "admin", "parent", "tutor");
  return found(await model.getClass(conn, actor.role, actor.id, classId, lock));
}

export async function listClasses({ actor, query }) {
  permit(actor, "admin", "parent", "tutor");
  const page = pagination(query),
    result = await model.listClasses(pool, actor.role, actor.id, page);
  return listed(result.rows, page, result.total);
}

export const getClass = ({ actor, params }) => scopedClass(pool, actor, id(params.id));

function meetingUrl(value, lessonMode) {
  if (lessonMode === "home") {
    assert(value == null || value === "", "Lớp tại nhà không có link họp");
    return null;
  }
  const link = text(value, "meeting_url", 500);
  let url;
  try {
    url = new URL(link);
  } catch {
    assert(false, "Link họp không hợp lệ");
  }
  assert(url.protocol === "https:" && !url.username && !url.password, "Link họp phải dùng HTTPS");
  return link;
}

async function resolvePricePerSession(conn, planId, subjectId, studentGrade, lessonMode, quotedPrice) {
  if (!planId) return cents(quotedPrice);

  const plan = found(await model.getPlan(conn, planId, true));
  const matchesSubject = plan.subject_id == null || same(plan.subject_id, subjectId);
  const matchesGrade = plan.grade_from <= studentGrade && plan.grade_to >= studentGrade;
  assert(
    plan.active && matchesSubject && matchesGrade && plan.mode === lessonMode,
    "Bảng giá không khớp lớp",
  );
  const planPrice = cents(plan.price);
  if (plan.kind !== "package") return planPrice;

  const sessionCount = BigInt(plan.sessions_count);
  const roundedPrice = (planPrice + sessionCount / 2n) / sessionCount;
  // Nếu làm tròn lên khiến dòng cuối âm, dùng đơn giá làm tròn xuống cho các dòng đầu.
  if (roundedPrice * (sessionCount - 1n) > planPrice) return planPrice / sessionCount;
  return roundedPrice;
}

export function createClass({ actor, body }) {
  permit(actor, "admin");
  return transaction(async (conn) => {
    const suggestionId = nullableId(body.match_suggestion_id);
    let request, suggestion;
    if (suggestionId) {
      const existingSuggestion = found(await matching.suggestion(conn, suggestionId));
      request = found(await matching.matchRequest(conn, existingSuggestion.request_id, true));
      suggestion = found(await matching.suggestion(conn, suggestionId, true));
      assert(
        request.status === "approved" &&
          suggestion.status === "approved" &&
          suggestion.selected_at &&
          suggestion.confirmed_at,
        "Đề xuất chưa được xác nhận hoặc đã tạo lớp",
        409,
        "MATCH_NOT_READY",
      );
      assert(
        await isEligible(conn, request, suggestion.tutor_id),
        "Gia sư không còn đáp ứng yêu cầu",
        409,
        "MATCH_NOT_ELIGIBLE",
      );
      for (const [field, value] of [
        ["student_id", request.student_id],
        ["subject_id", request.subject_id],
        ["tutor_id", suggestion.tutor_id],
        ["mode", request.mode],
      ]) {
        assert(
          body[field] == null || same(body[field], value),
          "Thông tin lớp phải khớp đề xuất",
          409,
          "MATCH_MISMATCH",
        );
      }
    }
    const studentId = id(request?.student_id ?? body.student_id),
      tutorId = id(suggestion?.tutor_id ?? body.tutor_id),
      subjectId = id(request?.subject_id ?? body.subject_id),
      lessonMode = mode(request?.mode ?? body.mode);
    const student = found(await students.student(conn, studentId, true, actor.id));
    await lockResources(conn, tutorId, studentId);
    assert(
      student.status === "active" && (!request || student.grade === request.grade),
      "Học sinh không phù hợp",
      409,
      "CONFLICT",
    );
    found(await model.validTutor(conn, tutorId, subjectId, student.grade, lessonMode));
    const start = date(body.start_date, "start_date"),
      end = body.end_date == null ? null : date(body.end_date, "end_date");
    assert(!end || end >= start, "Ngày kết thúc không hợp lệ");
    const planId = nullableId(body.tuition_plan_id);
    const price = await resolvePricePerSession(
      conn,
      planId,
      subjectId,
      student.grade,
      lessonMode,
      body.price_per_session,
    );
    const classId = await model.insertClass(conn, [
      code("CLS"),
      suggestionId,
      text(body.name, "name", 200),
      subjectId,
      tutorId,
      studentId,
      lessonMode,
      meetingUrl(body.meeting_url, lessonMode),
      student.grade,
      planId,
      decimal(price),
      start,
      end,
    ]);
    if (request) await matching.setRequestStatus(conn, request.id, "closed");
    await audit(conn, actor, "class.created", "class", classId);
    return { id: classId, status: "draft" };
  });
}

export function activate({ actor, params }) {
  permit(actor, "admin");
  return transaction(async (conn) => {
    const classroom = await scopedClass(conn, actor, id(params.id), true);
    assert(classroom.status === "draft", "Lớp không ở trạng thái nháp", 409, "CONFLICT");
    found(
      await model.validTutor(conn, classroom.tutor_id, classroom.subject_id, classroom.grade, classroom.mode),
    );
    await model.activate(conn, classroom.id, actor.id);
    await audit(conn, actor, "class.activated", "class", classroom.id);
    return { id: classroom.id, status: "active" };
  });
}

export const closeClass =
  (status) =>
  ({ actor, params }) => {
    permit(actor, "admin");
    return transaction(async (conn) => {
      const classroom = await scopedClass(conn, actor, id(params.id), true);
      assert(
        classroom.status === "active" || (status === "cancelled" && classroom.status === "draft"),
        "Trạng thái lớp không phù hợp",
        409,
        "CONFLICT",
      );
      assert(
        await model.closeClass(conn, classroom.id, status),
        "Xử lý các buổi đã lên lịch trước khi kết thúc lớp",
        409,
        "CLASS_HAS_SESSIONS",
      );
      await audit(conn, actor, "class." + status, "class", classroom.id);
      return { id: classroom.id, status };
    });
  };
