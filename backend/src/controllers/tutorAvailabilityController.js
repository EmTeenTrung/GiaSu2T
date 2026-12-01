import tutorAvailabilityModel from "../models/tutorAvailabilityModel.js";

const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

const normalizeTime = (value) => {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  const match = TIME_REGEX.exec(trimmed);
  if (!match) {
    return null;
  }
  const [, hh, mm, ss = "00"] = match;
  return `${hh}:${mm}:${ss}`;
};

// GET /api/tutors/:id/availabilities
const getTutorAvailabilities = async (req, res) => {
  try {
    const tutorId = Number(req.params.id);

    if (!Number.isInteger(tutorId) || tutorId <= 0) {
      return res.status(400).json({
        message: "ID gia sư không hợp lệ",
      });
    }

    const result =
      await tutorAvailabilityModel.getAvailabilitiesByTutorId(tutorId);

    if (!result.tutorFound) {
      return res.status(404).json({
        message: "Không tìm thấy gia sư",
      });
    }

    return res.status(200).json({
      message: "Lấy danh sách lịch rảnh của gia sư thành công",
      total: result.availabilities.length,
      data: result.availabilities,
    });
  } catch (error) {
    console.error("Lỗi lấy lịch rảnh gia sư:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// PUT /api/tutors/:id/availabilities
const updateTutorAvailabilities = async (req, res) => {
  try {
    const tutorId = Number(req.params.id);

    if (!Number.isInteger(tutorId) || tutorId <= 0) {
      return res.status(400).json({
        message: "ID gia sư không hợp lệ",
      });
    }

    const { availabilities } = req.body;

    if (!Array.isArray(availabilities)) {
      return res.status(400).json({
        message: "availabilities phải là một mảng",
      });
    }

    const normalized = [];
    const byDay = new Map();

    for (const item of availabilities) {
      if (!item || typeof item !== "object") {
        return res.status(400).json({
          message: "Phần tử trong availabilities không hợp lệ",
        });
      }

      const dayOfWeek = Number(item.dayOfWeek);
      if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 7) {
        return res.status(400).json({
          message: "dayOfWeek phải là số nguyên từ 1 đến 7",
        });
      }

      const startTime = normalizeTime(item.startTime);
      const endTime = normalizeTime(item.endTime);

      if (!startTime || !endTime) {
        return res.status(400).json({
          message: "startTime và endTime phải đúng định dạng HH:mm hoặc HH:mm:ss",
        });
      }

      if (startTime >= endTime) {
        return res.status(400).json({
          message: "startTime phải nhỏ hơn endTime",
        });
      }

      const entry = { dayOfWeek, startTime, endTime };
      normalized.push(entry);

      if (!byDay.has(dayOfWeek)) {
        byDay.set(dayOfWeek, []);
      }
      byDay.get(dayOfWeek).push(entry);
    }

    // Kiểm tra chồng chéo khung giờ trong cùng một ngày
    for (const [day, slots] of byDay.entries()) {
      slots.sort((a, b) => a.startTime.localeCompare(b.startTime));
      for (let i = 1; i < slots.length; i++) {
        if (slots[i - 1].endTime > slots[i].startTime) {
          return res.status(400).json({
            message: `Các khung giờ trong ngày ${day} bị chồng chéo`,
          });
        }
      }
    }

    const result = await tutorAvailabilityModel.replaceTutorAvailabilities(
      tutorId,
      normalized,
    );

    if (result.status === "TUTOR_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy gia sư",
      });
    }

    return res.status(200).json({
      message: "Cập nhật lịch rảnh của gia sư thành công",
      total: result.data.length,
      data: result.data,
    });
  } catch (error) {
    console.error("Lỗi cập nhật lịch rảnh gia sư:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// DELETE /api/tutors/:id/availabilities/:availabilityId
const deleteTutorAvailability = async (req, res) => {
  try {
    const tutorId = Number(req.params.id);
    const availabilityId = Number(req.params.availabilityId);

    if (!Number.isInteger(tutorId) || tutorId <= 0) {
      return res.status(400).json({
        message: "ID gia sư không hợp lệ",
      });
    }

    if (!Number.isInteger(availabilityId) || availabilityId <= 0) {
      return res.status(400).json({
        message: "ID khung giờ không hợp lệ",
      });
    }

    const result = await tutorAvailabilityModel.removeTutorAvailability(
      tutorId,
      availabilityId,
    );

    if (result.status === "TUTOR_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy gia sư",
      });
    }

    if (result.status === "NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy khung giờ rảnh của gia sư",
      });
    }

    return res.status(200).json({
      message: "Xóa khung giờ rảnh thành công",
    });
  } catch (error) {
    console.error("Lỗi xóa khung giờ rảnh gia sư:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

export {
  getTutorAvailabilities,
  updateTutorAvailabilities,
  deleteTutorAvailability,
};

export default {
  getTutorAvailabilities,
  updateTutorAvailabilities,
  deleteTutorAvailability,
};
