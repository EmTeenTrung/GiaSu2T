import crypto from "crypto";
import db from "../config/database.js";

const DAY_NAME_MAP = {
  MONDAY: 1,
  MON: 1,
  TUESDAY: 2,
  TUE: 2,
  WEDNESDAY: 3,
  WED: 3,
  THURSDAY: 4,
  THU: 4,
  FRIDAY: 5,
  FRI: 5,
  SATURDAY: 6,
  SAT: 6,
  SUNDAY: 7,
  SUN: 7,
};

const PROFICIENCY_SCORES = {
  EXPERT: 20,
  ADVANCED: 17,
  INTERMEDIATE: 13,
  BASIC: 9,
};

const normalizeTime = (value) => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(trimmed);
  if (!match) return null;
  const [, hh, mm, ss = "00"] = match;
  return `${hh}:${mm}:${ss}`;
};

// Hỗ trợ cả định dạng chuẩn mới (mảng {dayOfWeek, startTime, endTime}) và định dạng cũ ({days, time})
const parsePreferredSchedule = (raw) => {
  if (raw === null || raw === undefined) {
    return { valid: true, slots: [] };
  }

  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { valid: false, slots: [] };
    }
  }

  if (Array.isArray(parsed)) {
    const slots = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") {
        return { valid: false, slots: [] };
      }
      const dayOfWeek = Number(item.dayOfWeek);
      const startTime = normalizeTime(item.startTime);
      const endTime = normalizeTime(item.endTime);
      if (
        !Number.isInteger(dayOfWeek) ||
        dayOfWeek < 1 ||
        dayOfWeek > 7 ||
        !startTime ||
        !endTime ||
        startTime >= endTime
      ) {
        return { valid: false, slots: [] };
      }
      slots.push({ dayOfWeek, startTime, endTime });
    }
    return { valid: true, slots };
  }

  if (parsed && typeof parsed === "object" && Array.isArray(parsed.days) && typeof parsed.time === "string") {
    const parts = parsed.time.split("-").map((s) => s.trim());
    if (parts.length !== 2) {
      return { valid: false, slots: [] };
    }
    const startTime = normalizeTime(parts[0]);
    const endTime = normalizeTime(parts[1]);
    if (!startTime || !endTime || startTime >= endTime) {
      return { valid: false, slots: [] };
    }

    const slots = [];
    for (const d of parsed.days) {
      const dayNum =
        typeof d === "number"
          ? d
          : DAY_NAME_MAP[String(d).trim().toUpperCase()] ?? Number(d);
      if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 7) {
        return { valid: false, slots: [] };
      }
      slots.push({ dayOfWeek: dayNum, startTime, endTime });
    }
    return { valid: true, slots };
  }

  return { valid: false, slots: [] };
};

const haversineKm = (lat1, lon1, lat2, lon2) => {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

const scoreCandidate = (candidate, request, requiredSlots, feeContext) => {
  const reasons = [];

  // 1. Trình độ chuyên môn (20 điểm)
  const profKey = candidate.proficiency_level
    ? String(candidate.proficiency_level).trim().toUpperCase()
    : "";
  const proficiencyScore = PROFICIENCY_SCORES[profKey] ?? 10;
  reasons.push(
    `Chuyên môn ${profKey || "chưa phân cấp"} (${proficiencyScore}/20)`,
  );

  // 2. Mức độ phù hợp lịch rảnh (15 điểm)
  const extraSlots = Math.max(
    0,
    candidate.availabilities.length - requiredSlots.length,
  );
  const scheduleBonus = Math.min(extraSlots * 1.5, 5);
  const scheduleScore = Number((10 + scheduleBonus).toFixed(2));
  reasons.push(
    `Đáp ứng đủ ${requiredSlots.length} khung giờ yêu cầu, dư ${extraSlots} khung giờ (${scheduleScore}/15)`,
  );

  // 3. Khoảng cách địa lý (20 điểm)
  let distanceScore = 10;
  if (request.learning_mode === "ONLINE") {
    distanceScore = 20;
    reasons.push("Học ONLINE không phụ thuộc khoảng cách (20/20)");
  } else {
    const sLat =
      request.student_lat !== null && request.student_lat !== undefined
        ? Number(request.student_lat)
        : null;
    const sLng =
      request.student_lng !== null && request.student_lng !== undefined
        ? Number(request.student_lng)
        : null;
    const tLat =
      candidate.latitude !== null && candidate.latitude !== undefined
        ? Number(candidate.latitude)
        : null;
    const tLng =
      candidate.longitude !== null && candidate.longitude !== undefined
        ? Number(candidate.longitude)
        : null;

    if (sLat !== null && sLng !== null && tLat !== null && tLng !== null) {
      const distKm = haversineKm(sLat, sLng, tLat, tLng);
      const maxKm =
        Number(candidate.max_travel_km) > 0
          ? Number(candidate.max_travel_km)
          : 10;
      if (distKm <= maxKm) {
        distanceScore = Number((20 * (1 - 0.5 * (distKm / maxKm))).toFixed(2));
        reasons.push(
          `Khoảng cách ${distKm.toFixed(1)}/${maxKm} km (${distanceScore}/20)`,
        );
      } else {
        distanceScore = 0;
        reasons.push(
          `Khoảng cách ${distKm.toFixed(1)} km vượt bán kính ${maxKm} km (0/20)`,
        );
      }
    } else if (
      request.target_district_id &&
      candidate.district_id &&
      Number(request.target_district_id) === Number(candidate.district_id)
    ) {
      distanceScore = 14;
      reasons.push("Cùng quận/huyện, thiếu tọa độ học viên (14/20)");
    } else {
      distanceScore = 10;
      reasons.push("Thiếu tọa độ/quận học viên, áp dụng điểm trung tính (10/20)");
    }
  }

  // 4. Học phí (15 điểm) - không so sánh trực tiếp budget tổng với hourly_rate
  let feeScore = 10;
  const rate = Number(candidate.hourly_rate || 0);
  if (feeContext.count === 1) {
    feeScore = 10;
    reasons.push(`Học phí ${rate.toLocaleString("vi-VN")}đ/giờ, ứng viên duy nhất (10/15)`);
  } else if (feeContext.maxRate === feeContext.minRate) {
    feeScore = 12;
    reasons.push(`Học phí ${rate.toLocaleString("vi-VN")}đ/giờ tương đương mặt bằng (12/15)`);
  } else {
    feeScore = Number(
      (
        8 +
        7 * ((feeContext.maxRate - rate) / (feeContext.maxRate - feeContext.minRate))
      ).toFixed(2),
    );
    reasons.push(
      `Học phí ${rate.toLocaleString("vi-VN")}đ/giờ so với mặt bằng ứng viên (${feeScore}/15)`,
    );
  }

  // 5. Kinh nghiệm (15 điểm)
  const expYears = Number(candidate.experience_years || 0);
  const experienceScore = Number((Math.min(expYears / 5, 1) * 15).toFixed(2));
  reasons.push(`Kinh nghiệm ${expYears} năm (${experienceScore}/15)`);

  // 6. Đánh giá từ học viên (10 điểm) - không dùng rating_avg mặc định khi rating_count = 0
  const ratingCount = Number(candidate.rating_count || 0);
  const ratingAvg = Number(candidate.rating_avg || 0);
  let ratingScore = 5;
  if (ratingCount === 0) {
    ratingScore = 5;
    reasons.push("Chưa có đánh giá, áp dụng điểm trung tính (5/10)");
  } else {
    const weight = Math.min(ratingCount / 5, 1);
    ratingScore = Number(
      (10 * (weight * (ratingAvg / 5) + (1 - weight) * 0.5)).toFixed(2),
    );
    reasons.push(
      `Đánh giá ${ratingAvg}/5 từ ${ratingCount} lượt (${ratingScore}/10)`,
    );
  }

  // 7. Yêu cầu bổ sung (5 điểm)
  let extraScore = 5;
  const reqText = request.additional_requirements
    ? String(request.additional_requirements).trim().toLowerCase()
    : "";
  if (!reqText) {
    extraScore = 5;
    reasons.push("Không có yêu cầu bổ sung (5/5)");
  } else {
    const tutorText = `${candidate.introduction || ""} ${candidate.qualification || ""}`.toLowerCase();
    const tokens = reqText
      .split(/[\s,.;:!?()]+/)
      .filter((w) => w.length >= 2);
    const matched = tokens.filter((w) => tutorText.includes(w));
    const ratio = tokens.length > 0 ? matched.length / tokens.length : 0;
    extraScore = Number((2 + 3 * ratio).toFixed(2));
    reasons.push(
      `Khớp ${matched.length}/${tokens.length} từ khóa yêu cầu bổ sung (${extraScore}/5)`,
    );
  }

  const rawTotal =
    proficiencyScore +
    scheduleScore +
    distanceScore +
    feeScore +
    experienceScore +
    ratingScore +
    extraScore;

  const matchScore = Math.min(100, Math.max(0, Number(rawTotal.toFixed(2))));

  return {
    matchScore,
    reason: reasons.join("; "),
  };
};

// Chạy Matching Engine và lưu batch đề xuất vào tutor_recommendations
const generateRecommendations = async (requestId) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [reqRows] = await connection.execute(
      `
        SELECT
          lr.*,
          COALESCE(lr.district_id, s.district_id) AS target_district_id,
          s.latitude AS student_lat,
          s.longitude AS student_lng
        FROM learning_requests lr
        JOIN students s ON lr.student_id = s.student_id
        WHERE lr.request_id = ?
          AND s.deleted_at IS NULL
        LIMIT 1
        FOR UPDATE
      `,
      [requestId],
    );

    if (reqRows.length === 0) {
      await connection.rollback();
      return { status: "REQUEST_NOT_FOUND" };
    }

    const request = reqRows[0];

    if (request.status !== "PROCESSING" && request.status !== "FINDING_TUTOR") {
      await connection.rollback();
      return { status: "INVALID_REQUEST_STATUS", currentStatus: request.status };
    }

    const scheduleParsed = parsePreferredSchedule(request.preferred_schedule);
    if (!scheduleParsed.valid) {
      await connection.rollback();
      return { status: "INVALID_SCHEDULE" };
    }

    const requiredSlots = scheduleParsed.slots;

    // Lọc cứng 1 & 2: gia sư ACTIVE, tài khoản ACTIVE, chưa xóa mềm, dạy đúng môn học
    const [tutorRows] = await connection.execute(
      `
        SELECT
          t.tutor_id,
          u.full_name,
          t.qualification,
          t.experience_years,
          t.introduction,
          t.hourly_rate,
          t.district_id,
          t.latitude,
          t.longitude,
          t.max_travel_km,
          t.rating_avg,
          t.rating_count,
          ts.proficiency_level
        FROM tutors t
        JOIN users u ON t.user_id = u.user_id
        JOIN tutor_subjects ts ON t.tutor_id = ts.tutor_id
        WHERE t.status = 'ACTIVE'
          AND t.deleted_at IS NULL
          AND u.status = 'ACTIVE'
          AND u.deleted_at IS NULL
          AND ts.subject_id = ?
      `,
      [request.subject_id],
    );

    if (tutorRows.length === 0) {
      await connection.commit();
      return { status: "NO_MATCH", batchId: null, recommendations: [] };
    }

    const tutorIds = tutorRows.map((t) => t.tutor_id);
    const placeholders = tutorIds.map(() => "?").join(", ");

    const [availRows] = await connection.execute(
      `
        SELECT
          tutor_id,
          day_of_week,
          start_time,
          end_time
        FROM tutor_availabilities
        WHERE tutor_id IN (${placeholders})
        ORDER BY day_of_week ASC, start_time ASC
      `,
      tutorIds,
    );

    const availMap = new Map();
    for (const row of availRows) {
      if (!availMap.has(row.tutor_id)) {
        availMap.set(row.tutor_id, []);
      }
      availMap.get(row.tutor_id).push(row);
    }

    // Lọc cứng 3: đáp ứng đầy đủ TẤT CẢ ngày và khung giờ phụ huynh yêu cầu
    const eligibleCandidates = [];
    for (const tutor of tutorRows) {
      const avails = availMap.get(tutor.tutor_id) || [];
      const meetsAllSlots = requiredSlots.every((slot) =>
        avails.some(
          (a) =>
            Number(a.day_of_week) === slot.dayOfWeek &&
            a.start_time <= slot.startTime &&
            a.end_time >= slot.endTime,
        ),
      );

      if (meetsAllSlots) {
        eligibleCandidates.push({
          ...tutor,
          availabilities: avails,
        });
      }
    }

    if (eligibleCandidates.length === 0) {
      await connection.commit();
      return { status: "NO_MATCH", batchId: null, recommendations: [] };
    }

    const rates = eligibleCandidates.map((c) => Number(c.hourly_rate || 0));
    const feeContext = {
      count: eligibleCandidates.length,
      minRate: Math.min(...rates),
      maxRate: Math.max(...rates),
    };

    const scored = eligibleCandidates
      .map((candidate) => {
        const { matchScore, reason } = scoreCandidate(
          candidate,
          request,
          requiredSlots,
          feeContext,
        );
        return {
          ...candidate,
          matchScore,
          reason,
        };
      })
      .sort((a, b) => {
        if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
        if (Number(b.experience_years) !== Number(a.experience_years)) {
          return Number(b.experience_years) - Number(a.experience_years);
        }
        return Number(a.hourly_rate || 0) - Number(b.hourly_rate || 0);
      })
      .slice(0, 5);

    const batchId = crypto.randomUUID();
    const savedRecommendations = [];

    for (const item of scored) {
      const [ins] = await connection.execute(
        `
          INSERT INTO tutor_recommendations (
            recommendation_batch_id,
            request_id,
            tutor_id,
            match_score,
            reason,
            recommendation_source,
            status
          )
          VALUES (?, ?, ?, ?, ?, 'SYSTEM', 'PROPOSED')
        `,
        [batchId, requestId, item.tutor_id, item.matchScore, item.reason],
      );

      savedRecommendations.push({
        recommendationId: ins.insertId,
        batchId,
        requestId,
        tutorId: item.tutor_id,
        fullName: item.full_name,
        qualification: item.qualification,
        experienceYears: item.experience_years,
        hourlyRate: item.hourly_rate,
        proficiencyLevel: item.proficiency_level,
        matchScore: item.matchScore,
        reason: item.reason,
        status: "PROPOSED",
      });
    }

    if (request.status === "PROCESSING") {
      await connection.execute(
        `
          UPDATE learning_requests
          SET status = 'FINDING_TUTOR'
          WHERE request_id = ?
        `,
        [requestId],
      );
    }

    await connection.commit();

    return {
      status: "CREATED",
      batchId,
      recommendations: savedRecommendations,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Lấy danh sách đề xuất của một yêu cầu (mới nhất hoặc theo batchId)
const getRecommendationsByRequestId = async (requestId, batchId = null) => {
  const [reqRows] = await db.execute(
    `
      SELECT lr.request_id
      FROM learning_requests lr
      JOIN students s ON lr.student_id = s.student_id
      WHERE lr.request_id = ?
        AND s.deleted_at IS NULL
      LIMIT 1
    `,
    [requestId],
  );

  if (reqRows.length === 0) {
    return { requestFound: false, batchId: null, recommendations: [] };
  }

  let targetBatchId = batchId;
  if (!targetBatchId) {
    const [latestRows] = await db.execute(
      `
        SELECT recommendation_batch_id
        FROM tutor_recommendations
        WHERE request_id = ?
        ORDER BY recommendation_id DESC
        LIMIT 1
      `,
      [requestId],
    );

    if (latestRows.length === 0) {
      return { requestFound: true, batchId: null, recommendations: [] };
    }
    targetBatchId = latestRows[0].recommendation_batch_id;
  }

  const [rows] = await db.execute(
    `
      SELECT
        tr.recommendation_id AS recommendationId,
        tr.recommendation_batch_id AS batchId,
        tr.request_id AS requestId,
        tr.tutor_id AS tutorId,
        u.full_name AS fullName,
        t.qualification,
        t.experience_years AS experienceYears,
        t.hourly_rate AS hourlyRate,
        t.rating_avg AS ratingAvg,
        t.rating_count AS ratingCount,
        tr.match_score AS matchScore,
        tr.reason,
        tr.recommendation_source AS recommendationSource,
        tr.status,
        tr.reviewed_by AS reviewedBy,
        tr.reviewed_at AS reviewedAt,
        tr.created_at AS createdAt
      FROM tutor_recommendations tr
      JOIN tutors t ON tr.tutor_id = t.tutor_id
      JOIN users u ON t.user_id = u.user_id
      WHERE tr.request_id = ?
        AND tr.recommendation_batch_id = ?
      ORDER BY tr.match_score DESC, tr.recommendation_id ASC
    `,
    [requestId, targetBatchId],
  );

  return {
    requestFound: true,
    batchId: targetBatchId,
    recommendations: rows,
  };
};

// Duyệt một đề xuất gia sư (transaction + khóa learning_requests trước để tránh deadlock)
const approveRecommendation = async (recommendationId, reviewerUserId) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    // 1. Đọc request_id không khóa từ recommendation
    const [recLookup] = await connection.execute(
      `
        SELECT request_id
        FROM tutor_recommendations
        WHERE recommendation_id = ?
        LIMIT 1
      `,
      [recommendationId],
    );

    if (recLookup.length === 0) {
      await connection.rollback();
      return { status: "NOT_FOUND" };
    }

    const targetRequestId = recLookup[0].request_id;

    // 2. Khóa learning_requests trước bằng SELECT ... FOR UPDATE và kiểm tra học sinh chưa xóa mềm
    const [reqRows] = await connection.execute(
      `
        SELECT lr.request_id, lr.status, s.deleted_at AS student_deleted_at
        FROM learning_requests lr
        JOIN students s ON lr.student_id = s.student_id
        WHERE lr.request_id = ?
        LIMIT 1
        FOR UPDATE
      `,
      [targetRequestId],
    );

    if (reqRows.length === 0 || reqRows[0].student_deleted_at !== null) {
      await connection.rollback();
      return { status: "REQUEST_NOT_FOUND" };
    }

    const request = reqRows[0];

    // 3. Khóa tutor_recommendations và xác nhận thuộc đúng request
    const [recRows] = await connection.execute(
      `
        SELECT
          recommendation_id,
          request_id,
          tutor_id,
          status
        FROM tutor_recommendations
        WHERE recommendation_id = ?
          AND request_id = ?
        LIMIT 1
        FOR UPDATE
      `,
      [recommendationId, targetRequestId],
    );

    if (recRows.length === 0) {
      await connection.rollback();
      return { status: "NOT_FOUND" };
    }

    const rec = recRows[0];

    // Không cho phép một request có hai gia sư APPROVED
    const [approvedRows] = await connection.execute(
      `
        SELECT COUNT(*) AS approved_count
        FROM tutor_recommendations
        WHERE request_id = ?
          AND status = 'APPROVED'
      `,
      [rec.request_id],
    );

    if (
      approvedRows[0].approved_count > 0 ||
      request.status === "MATCHED" ||
      request.status === "CLASS_CREATED" ||
      request.status === "CANCELLED"
    ) {
      await connection.rollback();
      return { status: "ALREADY_MATCHED_OR_CLOSED" };
    }

    if (rec.status !== "PROPOSED") {
      await connection.rollback();
      return { status: "INVALID_RECOMMENDATION_STATUS", currentStatus: rec.status };
    }

    // 4. Kiểm tra gia sư và tài khoản vẫn đang ACTIVE, chưa bị xóa mềm tại thời điểm duyệt
    const [tutorRows] = await connection.execute(
      `
        SELECT t.tutor_id
        FROM tutors t
        JOIN users u ON t.user_id = u.user_id
        WHERE t.tutor_id = ?
          AND t.status = 'ACTIVE'
          AND t.deleted_at IS NULL
          AND u.status = 'ACTIVE'
          AND u.deleted_at IS NULL
        LIMIT 1
      `,
      [rec.tutor_id],
    );

    if (tutorRows.length === 0) {
      await connection.rollback();
      return { status: "TUTOR_NOT_ACTIVE" };
    }

    // Duyệt recommendation được chọn
    await connection.execute(
      `
        UPDATE tutor_recommendations
        SET status = 'APPROVED',
            reviewed_by = ?,
            reviewed_at = NOW()
        WHERE recommendation_id = ?
      `,
      [reviewerUserId, recommendationId],
    );

    // Chuyển các recommendation PROPOSED còn lại của request thành REJECTED
    await connection.execute(
      `
        UPDATE tutor_recommendations
        SET status = 'REJECTED',
            reviewed_by = ?,
            reviewed_at = NOW()
        WHERE request_id = ?
          AND recommendation_id <> ?
          AND status = 'PROPOSED'
      `,
      [reviewerUserId, rec.request_id, recommendationId],
    );

    // Cập nhật learning_requests.status thành MATCHED (không tạo lớp học tự động)
    await connection.execute(
      `
        UPDATE learning_requests
        SET status = 'MATCHED'
        WHERE request_id = ?
      `,
      [rec.request_id],
    );

    await connection.commit();

    return {
      status: "APPROVED",
      data: {
        recommendationId,
        requestId: rec.request_id,
        tutorId: rec.tutor_id,
        requestStatus: "MATCHED",
      },
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Từ chối một đề xuất gia sư
const rejectRecommendation = async (recommendationId, reviewerUserId) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const [recLookup] = await connection.execute(
      `
        SELECT request_id
        FROM tutor_recommendations
        WHERE recommendation_id = ?
        LIMIT 1
      `,
      [recommendationId],
    );

    if (recLookup.length === 0) {
      await connection.rollback();
      return { status: "NOT_FOUND" };
    }

    const targetRequestId = recLookup[0].request_id;

    // Khóa learning_requests và kiểm tra học sinh chưa bị xóa mềm
    const [reqRows] = await connection.execute(
      `
        SELECT lr.request_id, s.deleted_at AS student_deleted_at
        FROM learning_requests lr
        JOIN students s ON lr.student_id = s.student_id
        WHERE lr.request_id = ?
        LIMIT 1
        FOR UPDATE
      `,
      [targetRequestId],
    );

    if (reqRows.length === 0 || reqRows[0].student_deleted_at !== null) {
      await connection.rollback();
      return { status: "NOT_FOUND" };
    }

    const [recRows] = await connection.execute(
      `
        SELECT recommendation_id, request_id, status
        FROM tutor_recommendations
        WHERE recommendation_id = ?
          AND request_id = ?
        LIMIT 1
        FOR UPDATE
      `,
      [recommendationId, targetRequestId],
    );

    if (recRows.length === 0) {
      await connection.rollback();
      return { status: "NOT_FOUND" };
    }

    const rec = recRows[0];

    if (rec.status !== "PROPOSED") {
      await connection.rollback();
      return { status: "INVALID_RECOMMENDATION_STATUS", currentStatus: rec.status };
    }

    await connection.execute(
      `
        UPDATE tutor_recommendations
        SET status = 'REJECTED',
            reviewed_by = ?,
            reviewed_at = NOW()
        WHERE recommendation_id = ?
      `,
      [reviewerUserId, recommendationId],
    );

    await connection.commit();

    return {
      status: "REJECTED",
      data: {
        recommendationId,
        requestId: rec.request_id,
        status: "REJECTED",
      },
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

export {
  generateRecommendations,
  getRecommendationsByRequestId,
  approveRecommendation,
  rejectRecommendation,
};

export default {
  generateRecommendations,
  getRecommendationsByRequestId,
  approveRecommendation,
  rejectRecommendation,
};
