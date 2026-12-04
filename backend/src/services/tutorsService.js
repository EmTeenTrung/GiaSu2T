import { pool, transaction } from "../models/database.js";
import * as model from "../models/tutorsModel.js";
import { activeSubject } from "../models/catalogModel.js";
import { verifyArea } from "../models/catalogModel.js";
import { audit } from "../models/auditModel.js";
import { updateProfile as updateUserProfile } from "../models/authModel.js";
import { grade, mode } from "./catalogService.js";
import {
  assert,
  found,
  permit,
  id,
  nullableId,
  integer,
  text,
  optional,
  choice,
  jsonArray,
  cents,
  decimal,
  pagination,
  listed,
  clock,
  profileContact,
} from "../utils/apiUtils.js";

const nonNegativeInt = (value) => {
  assert(Number.isInteger(value) && value >= 0 && value <= 255, "Kinh nghiệm không hợp lệ");
  return value;
};

export async function listTutors({ params, query }) {
  const page = pagination(query);
  const result = await model.publicTutors(
    pool,
    {
      subject: nullableId(query.subject_id),
      grade: query.grade == null ? null : grade(query.grade),
      mode: query.mode == null ? null : mode(query.mode),
      district: nullableId(query.district_id),
    },
    page,
    nullableId(params.id),
  );
  if (params.id) {
    const tutor = found(result.rows[0]);
    const [subjects, serviceAreas, availability] = await Promise.all([
      model.tutorResource(pool, tutor.id, "subjects"),
      model.tutorResource(pool, tutor.id, "service-areas"),
      model.tutorResource(pool, tutor.id, "availability"),
    ]);
    return { ...tutor, subjects, service_areas: serviceAreas, availability };
  }
  return listed(await model.withPublicResources(pool, result.rows), page, result.total);
}

export async function getTutor({ actor }) {
  permit(actor, "tutor");
  const { pay_rate_per_hour, ...profile } = found(await model.tutorProfile(pool, actor.id));
  return profile;
}

export async function saveTutorProfile(conn, userId, profile, subjectIds, profileId) {
  assert(!subjectIds || new Set(subjectIds).size === subjectIds.length, "Danh sách môn bị trùng");
  const district = id(profile.district_id);
  const ward = id(profile.ward_id);
  assert(await verifyArea(conn, district, ward), "Phường không thuộc quận");
  const grades = jsonArray(profile.grade_levels, grade, 12, 1);
  const teachingModes = jsonArray(profile.teaching_modes, mode, 2, 1);
  assert(
    new Set(grades).size === grades.length && new Set(teachingModes).size === teachingModes.length,
    "Danh sách bị trùng",
  );
  const values = [
    optional(profile.bio, "bio", 5000),
    optional(profile.education, "education", 255),
    nonNegativeInt(profile.years_experience ?? 0),
    JSON.stringify(grades),
    district,
    ward,
    decimal(cents(profile.hourly_rate)),
    JSON.stringify(teachingModes),
    profile.gender == null ? null : choice(profile.gender, ["male", "female", "other"], "gender"),
  ];
  const tutorId = await model.saveTutor(conn, userId, values, profileId);
  if (subjectIds) {
    for (const subjectId of subjectIds) found(await activeSubject(conn, subjectId));
    await model.tutorResource(conn, tutorId, "subjects", subjectIds.map((subjectId) => [subjectId]));
  }
  return tutorId;
}

export function saveTutor({ actor, body }) {
  permit(actor, "tutor");
  const contact = body.full_name === undefined && body.phone === undefined ? null : profileContact(body);
  const subjectIds = body.subject_ids === undefined ? null : jsonArray(body.subject_ids, id, 100);
  return transaction(async (conn) => {
    const previous = await model.tutorProfile(conn, actor.id, true);
    const profile = { ...previous, ...body };
    // Form gửi một lần. Hồ sơ, môn dạy và liên hệ phải cùng commit nếu đều được gửi.
    const tutorId = await saveTutorProfile(conn, actor.id, profile, subjectIds, previous?.id);
    if (contact) await updateUserProfile(conn, actor.id, contact.fullName, contact.phone);
    await audit(conn, actor, "tutor.saved", "tutor", tutorId);
    return { id: tutorId };
  });
}

export function resubmitTutor({ actor }) {
  permit(actor, "tutor");
  return transaction(async (conn) => {
    const profile = found(await model.tutorProfile(conn, actor.id, true));
    assert(await model.resubmitTutor(conn, profile.id), "Chỉ gửi lại hồ sơ đã bị từ chối", 409, "CONFLICT");
    await audit(conn, actor, "tutor.resubmitted", "tutor", profile.id);
    return { id: profile.id, status: "pending" };
  });
}

export const tutorResources =
  (key, write) =>
  async ({ actor, body }) => {
    permit(actor, "tutor");
    if (!write) return model.tutorResource(pool, found(await model.tutorProfile(pool, actor.id)).id, key);
    return transaction(async (conn) => {
      const tutorId = found(await model.tutorProfile(conn, actor.id, true)).id;
      const items = jsonArray(
        body.items,
        (entry) => {
          if (key === "subjects") return [id(entry?.subject_id)];
          assert(entry && typeof entry === "object", "Dòng dữ liệu không hợp lệ");
          if (key === "service-areas") return [id(entry.district_id), nullableId(entry.ward_id)];
          const start = clock(entry.start_time),
            end = clock(entry.end_time);
          assert(start < end, "Giờ bắt đầu phải trước giờ kết thúc");
          return [integer(entry.weekday, "weekday", 7), start, end];
        },
        100,
      );
      for (const [i, entry] of items.entries()) {
        if (key === "subjects") found(await activeSubject(conn, entry[0]));
        if (key === "service-areas") assert(await verifyArea(conn, ...entry), "Địa bàn không hợp lệ");
        if (key === "availability")
          assert(
            !items
              .slice(0, i)
              .some((other) => other[0] === entry[0] && other[1] < entry[2] && other[2] > entry[1]),
            "Lịch rảnh chồng giờ",
            409,
            "SCHEDULE_CONFLICT",
          );
      }
      const rows = await model.tutorResource(conn, tutorId, key, items);
      await audit(conn, actor, "tutor.resources_saved", "tutor", tutorId, null, { resource: key });
      return rows;
    });
  };

export async function listTutorApplications({ actor, query }) {
  permit(actor, "admin");
  const page = pagination(query),
    status =
      query.status == null ? null : choice(query.status, ["pending", "approved", "rejected"], "status");
  const { rows, total } = await model.listTutorApplications(pool, status, page);
  return listed(rows, page, total);
}

export const reviewTutor =
  (status) =>
  ({ actor, params, body }) => {
    permit(actor, "admin");
    const tutorId = id(params.id),
      reason = status === "rejected" ? text(body.rejection_reason, "rejection_reason", 500) : null;
    const changesPayRate = status === null || (status === "approved" && body.pay_rate_per_hour != null);
    const payRate = changesPayRate ? decimal(cents(body.pay_rate_per_hour)) : null;
    return transaction(async (conn) => {
      // Khóa hồ sơ để hai lần bấm duyệt cùng lúc không tạo hai thông báo.
      // Trạng thái tài khoản do admin quản lý riêng: không kích hoạt hay mở khóa ở đây.
      const previous = found(await model.lockTutorReview(conn, tutorId));
      const finalPayRate = payRate ?? previous.pay_rate_per_hour;
      if (status === 'approved') {
        assert(cents(finalPayRate) > 0n,
          'Cần nhập mức chi trả gia sư lớn hơn 0 VNĐ/giờ trước khi duyệt',
          400, 'PAY_RATE_REQUIRED');
      }
      const sameDecision = status === null || previous.status === status;
      const sameReason = status !== 'rejected' || previous.rejection_reason === reason;
      if (sameDecision && sameReason && finalPayRate === previous.pay_rate_per_hour) {
        return { id: tutorId };
      }
      found(await model.adminTutor(conn, tutorId, status, reason, payRate));
      // Lưu quyết định, thông báo và audit cùng transaction: lỗi thì rollback tất cả.
      if (status !== null && (!sameDecision || !sameReason)) {
        await model.notifyTutorReview(conn, previous.user_id, status, reason);
      }
      await audit(conn, actor, "tutor.reviewed", "tutor", tutorId, null, {
        status,
        pay_rate_per_hour: payRate,
      });
      return { id: tutorId };
    });
  };
