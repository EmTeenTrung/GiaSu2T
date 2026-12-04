import { pool, transaction } from "../models/database.js";
import * as model from "../models/communityModel.js";
import { student } from "../models/studentsModel.js";
import { audit } from "../models/auditModel.js";
import {
  assert,
  found,
  permit,
  id,
  nullableId,
  optional,
  integer,
  pagination,
  listed,
  month,
} from "../utils/apiUtils.js";

export async function createReview({ actor, body }) {
  permit(actor, "parent");
  const studentId = id(body.student_id),
    tutorId = id(body.tutor_id),
    sessionId = nullableId(body.session_id),
    period = month(body.period_month);
  return transaction(async (conn) => {
    found(await student(conn, studentId, false, actor.id));
    found(await model.lockReviewTutor(conn, tutorId));
    assert(
      await model.eligibleReviewSession(conn, studentId, tutorId, period, sessionId),
      "Chưa có buổi đủ điều kiện đánh giá",
      409,
      "REVIEW_NOT_ELIGIBLE",
    );
    const reviewId = await model.addReview(conn, [
      tutorId,
      actor.id,
      studentId,
      sessionId,
      integer(body.rating, "rating", 5),
      optional(body.comment, "comment", 2000),
      period,
    ]);
    await audit(conn, actor, "review.created", "review", reviewId);
    return { id: reviewId };
  });
}

export async function reviews({ params, query }) {
  const page = pagination(query),
    { rows, total } = await model.reviews(pool, id(params.id), page);
  return listed(rows, page, total);
}

export async function scopedReviews({ actor, query }) {
  permit(actor, "admin", "parent");
  const page = pagination(query);
  const parentId = actor.role === "parent" ? actor.id : null;
  const { rows, total } = await model.scopedReviews(pool, parentId, page);
  return listed(rows, page, total);
}

export async function notifications({ actor, query }) {
  permit(actor, "admin", "parent", "tutor");
  const page = pagination(query),
    { rows, total } = await model.notifications(pool, actor.id, page);
  return listed(rows, page, total);
}

export async function readNotification({ actor, params }) {
  permit(actor, "admin", "parent", "tutor");
  found(await model.readNotification(pool, actor.id, id(params.id)));
  return { read: true };
}
