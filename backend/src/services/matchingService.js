import { pool, transaction } from "../models/database.js";
import * as model from "../models/matchingModel.js";
import { activeSubject, verifyArea } from "../models/catalogModel.js";
import { student as findStudent } from "../models/studentsModel.js";
import { audit, notify } from "../models/auditModel.js";
import { tags, grade, mode } from "./catalogService.js";
import { aiReply, aiKey, reserveAi } from "./aiService.js";
import {
  assert,
  found,
  permit,
  id,
  nullableId,
  integer,
  clock,
  jsonArray,
  cents,
  decimal,
  same,
  pagination,
  listed,
} from "../utils/apiUtils.js";

export async function createRequest({ actor, body }) {
  permit(actor, "parent", "admin");
  const studentId = id(body.student_id),
    subjectId = id(body.subject_id),
    lessonMode = mode(body.mode);
  const district = nullableId(body.district_id),
    ward = nullableId(body.ward_id);
  assert(lessonMode === "online" || (district && ward), "Học tại nhà cần quận và phường");
  const slots = jsonArray(
    body.preferred_slots,
    (entry) => {
      assert(entry && typeof entry === "object", "Khung giờ không hợp lệ");
      const start_time = clock(entry.start_time),
        end_time = clock(entry.end_time);
      assert(start_time < end_time, "Khung giờ không hợp lệ");
      return { weekday: integer(entry.weekday, "weekday", 7), start_time, end_time };
    },
    14,
  );
  const budget = cents(body.budget_per_hour);
  assert(budget > 0n, "Ngân sách phải lớn hơn 0");
  assert(
    body.extras == null ||
      (typeof body.extras?.note === "string" &&
        body.extras.note.length <= 1000 &&
        Object.keys(body.extras).every((k) => k === "note")),
    "extras chỉ hỗ trợ note",
  );
  return transaction(async (conn) => {
    const student = found(await findStudent(conn, studentId, actor.role === "admin", actor.id, true));
    assert(
      student.status === "active" && (body.grade == null || grade(body.grade) === student.grade),
      "Học sinh hoặc khối lớp không phù hợp",
    );
    found(await activeSubject(conn, subjectId));
    assert(await verifyArea(conn, district, ward), "Địa bàn không hợp lệ");
    const requestId = await model.insertRequest(conn, [
      actor.id,
      student.parent_user_id,
      studentId,
      subjectId,
      student.grade,
      district,
      ward,
      lessonMode,
      JSON.stringify(slots),
      integer(body.sessions_per_week, "sessions_per_week", 14),
      decimal(budget),
      JSON.stringify(tags(body.goal_tags)),
      JSON.stringify(body.extras ?? null),
    ]);
    await audit(conn, actor, "match.created", "match_request", requestId);
    return { id: requestId, status: "new" };
  });
}

export async function listRequests({ actor, query }) {
  permit(actor, "parent", "tutor", "admin");
  const page = pagination(query),
    { rows, total } = await model.listRequests(pool, actor.role, actor.id, page);
  if (actor.role === "tutor")
    for (const row of rows) {
      delete row.extras;
      delete row.parent_user_id;
      delete row.created_by_user_id;
    }
  return listed(rows, page, total);
}

export async function getRequest({ actor, params }) {
  permit(actor, "parent", "tutor", "admin");
  const requestId = id(params.id),
    request = found(await model.matchRequest(pool, requestId));
  let suggestions = await model.suggestions(pool, requestId);
  if (actor.role === "parent") {
    found(same(request.parent_user_id, actor.id));
    suggestions = suggestions.filter((x) => x.status === "approved");
  }
  if (actor.role === "tutor") {
    suggestions = suggestions.filter((x) => same(x.tutor_user_id, actor.id) && x.selected_at);
    found(suggestions.length);
    delete request.extras;
    delete request.parent_user_id;
    delete request.created_by_user_id;
  }
  return { ...request, suggestions: suggestions.map(({ tutor_user_id, ...item }) => item) };
}

export async function isEligible(conn, request, tutorId) {
  const [candidate] = await model.candidates(conn, request, tutorId);
  if (!candidate) return false;
  return coversPreferredSlots(conn, tutorId, request.preferred_slots);
}

async function coversPreferredSlots(conn, tutorId, preferredSlots) {
  if (!preferredSlots.length) return true;
  const availability = await model.availability(conn, tutorId);
  return preferredSlots.every((slot) =>
    availability.some(
      (window) =>
        window.weekday === slot.weekday &&
        window.start_time <= slot.start_time &&
        window.end_time >= slot.end_time,
    ),
  );
}

async function rankingSnapshot(conn, requestId) {
  const request = found(await model.matchRequest(conn, requestId, true));
  const previous = await model.suggestions(conn, requestId);
  assert(
    ["new", "matched"].includes(request.status) && !previous.some((x) => x.selected_at),
    "Yêu cầu đã sang bước lựa chọn",
    409,
    "MATCH_LOCKED",
  );
  const ranked = [];
  for (const candidate of await model.candidates(conn, request)) {
    if (!(await coversPreferredSlots(conn, candidate.id, request.preferred_slots))) continue;
    const breakdown = {
      eligibility: 60,
      experience: Math.min(15, candidate.years_experience * 3),
      rating: Math.round(Number(candidate.rating_avg) * 3),
      budget: 10,
    };
    const score = Object.values(breakdown).reduce((total, points) => total + points, 0);
    ranked.push({ id: candidate.id, breakdown, score });
  }
  ranked.sort((first, second) => second.score - first.score);
  return { request, previous, ranked: ranked.slice(0, 3) };
}

async function saveRanking(conn, actor, requestId, ranked, aiMode) {
  await model.replaceSuggestions(conn, requestId, ranked, aiMode);
  await model.setRequestStatus(conn, requestId, ranked.length ? "matched" : "new");
  await audit(conn, actor, "match.generated", "match_request", requestId, null, { ai_mode: aiMode });
  return {
    suggestions: (await model.suggestions(conn, requestId)).map(({ tutor_user_id, ...item }) => item),
    ai_mode: aiMode,
  };
}

export async function generate({ actor, params, headers }) {
  permit(actor, "admin");
  const requestId = id(params.id);
  const aiMode = process.env.AI_MODE ?? "mock";
  const key = aiKey(headers);
  const prepared = await transaction(async (conn) => {
    const snapshot = await rankingSnapshot(conn, requestId);
    if (snapshot.ranked.length) await reserveAi(conn, actor, null, "match", "match_request", requestId, key);
    if (aiMode === "mock" || !snapshot.ranked.length) {
      for (const candidate of snapshot.ranked)
        candidate.explanation = "[Mô phỏng] Đạt bộ lọc môn, khối, hình thức, ngân sách và lịch yêu cầu.";
      return {
        result: await saveRanking(
          conn,
          actor,
          requestId,
          snapshot.ranked,
          aiMode === "mock" ? "mock" : "live",
        ),
      };
    }
    return { snapshot };
  });
  if (prepared.result) return prepared.result;
  const { snapshot } = prepared;
  // AI giải thích các điểm đã tính. Không gửi danh tính tutor/student và không giữ khóa DB trong lúc gọi AI.
  const ranked = await Promise.all(
    snapshot.ranked.map(async (candidate) => {
      const answer = await aiReply(
        "match",
        JSON.stringify({ score: candidate.score, breakdown: candidate.breakdown }),
      );
      return { ...candidate, explanation: answer.text };
    }),
  );
  return transaction(async (conn) => {
    const latest = await rankingSnapshot(conn, requestId);
    assert(
      JSON.stringify(latest) === JSON.stringify(snapshot),
      "Dữ liệu ghép đã thay đổi, cần chạy lại",
      409,
      "MATCH_CHANGED",
    );
    return saveRanking(conn, actor, requestId, ranked, "live");
  });
}

export const moveSuggestion =
  (action) =>
  ({ actor, params }) => {
    const isReviewAction = action === "approve" || action === "reject";
    if (isReviewAction) {
      permit(actor, "admin");
    } else if (action === "select") {
      permit(actor, "parent");
    } else {
      permit(actor, "tutor");
    }
    return transaction(async (conn) => {
      const suggestionId = id(params.id);
      const existingSuggestion = found(await model.suggestion(conn, suggestionId));
      // Khóa nhu cầu trước đề xuất để hai thao tác chọn không xử lý cùng lúc trên một nhu cầu.
      const request = found(await model.matchRequest(conn, existingSuggestion.request_id, true));
      const suggestion = found(await model.suggestion(conn, suggestionId, true));
      assert(["matched", "approved"].includes(request.status), "Yêu cầu đã đóng", 409, "MATCH_LOCKED");
      if (isReviewAction) {
        assert(
          suggestion.status === "proposed" && !suggestion.selected_at,
          "Đề xuất đã được xử lý",
          409,
          "CONFLICT",
        );
        await model.reviewSuggestion(
          conn,
          suggestionId,
          actor.id,
          action === "approve" ? "approved" : "rejected",
        );
        if (action === "approve")
          await notify(
            conn,
            request.parent_user_id,
            "match.approved",
            "Có đề xuất gia sư đã duyệt",
            "/match-requests/" + request.id,
          );
      } else if (action === "select") {
        found(same(request.parent_user_id, actor.id));
        assert(
          suggestion.status === "approved" &&
            !(await model.suggestions(conn, request.id)).some((candidate) => candidate.selected_at),
          "Yêu cầu đã chọn gia sư hoặc đề xuất chưa duyệt",
          409,
          "CONFLICT",
        );
        await model.selectSuggestion(conn, suggestionId);
        await model.setRequestStatus(conn, request.id, "approved");
        await notify(
          conn,
          suggestion.tutor_user_id,
          "match.selected",
          "Bạn được chọn cho một nhu cầu học",
          "/match-requests/" + request.id,
        );
      } else {
        found(same(suggestion.tutor_user_id, actor.id));
        assert(
          suggestion.selected_at && !suggestion.confirmed_at,
          "Đề xuất chưa được chọn hoặc đã xác nhận",
          409,
          "CONFLICT",
        );
        await model.confirmSuggestion(conn, suggestionId, actor.id);
      }
      await audit(conn, actor, "match." + action, "match_suggestion", suggestionId);
      return { id: suggestionId, action };
    });
  };
