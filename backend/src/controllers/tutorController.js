import bcrypt from "bcryptjs";

import {
  getAllTutors,
  getTutorById,
  createTutor,
  updateTutor,
  deleteTutor,
} from "../models/tutorModel.js";

const VALID_TUTOR_STATUSES = ["ACTIVE", "INACTIVE", "PAUSED", "LEFT"];

const parseCoordinate = (value, min, max, fieldName) => {
  if (value === undefined || value === null) {
    return { valid: true, value: null };
  }
  if (typeof value === "string" && value.trim() === "") {
    return { valid: false, message: `${fieldName} không hợp lệ` };
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) {
    return {
      valid: false,
      message: `${fieldName} phải là số từ ${min} đến ${max}`,
    };
  }
  return { valid: true, value: num };
};

// Lấy danh sách gia sư
const getTutors = async (req, res) => {
  try {
    const tutors = await getAllTutors();

    return res.status(200).json({
      message: "Lấy danh sách gia sư thành công",
      data: tutors,
    });
  } catch (error) {
    console.error("Lỗi lấy danh sách gia sư:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// Lấy thông tin gia sư theo ID
const getTutor = async (req, res) => {
  try {
    const tutorId = Number(req.params.id);

    if (!Number.isInteger(tutorId) || tutorId <= 0) {
      return res.status(400).json({
        message: "ID gia sư không hợp lệ",
      });
    }

    const tutor = await getTutorById(tutorId);

    if (!tutor) {
      return res.status(404).json({
        message: "Không tìm thấy gia sư",
      });
    }

    return res.status(200).json({
      message: "Lấy thông tin gia sư thành công",
      data: tutor,
    });
  } catch (error) {
    console.error("Lỗi lấy thông tin gia sư:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// Thêm gia sư
const createNewTutor = async (req, res) => {
  try {
    const {
      username,
      password,
      fullName,
      email,
      phone,
      dateOfBirth,
      qualification,
      experienceYears,
      introduction,
      hourlyRate,
      gender,
      districtId,
      latitude,
      longitude,
      maxTravelKm,
    } = req.body;

    // Kiểm tra dữ liệu bắt buộc
    if (!username || !password || !fullName) {
      return res.status(400).json({
        message: "Vui lòng nhập username, password và fullName",
      });
    }

    const latCheck = parseCoordinate(latitude, -90, 90, "latitude");
    if (!latCheck.valid) {
      return res.status(400).json({ message: latCheck.message });
    }

    const lngCheck = parseCoordinate(longitude, -180, 180, "longitude");
    if (!lngCheck.valid) {
      return res.status(400).json({ message: lngCheck.message });
    }

    // Mã hóa mật khẩu
    const passwordHash = await bcrypt.hash(password, 10);

    // Tạo dữ liệu gia sư
    const tutorData = {
      username,
      passwordHash,
      fullName,
      email,
      phone,
      dateOfBirth,
      qualification,
      experienceYears,
      introduction,
      hourlyRate,
      gender,
      districtId,
      latitude: latCheck.value,
      longitude: lngCheck.value,
      maxTravelKm,
    };

    const tutorId = await createTutor(tutorData);

    return res.status(201).json({
      message: "Thêm gia sư thành công",
      data: {
        tutorId,
        username,
        fullName,
      },
    });
  } catch (error) {
    console.error("Lỗi thêm gia sư:", error);

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        message: "Username hoặc email đã tồn tại",
      });
    }

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// Cập nhật thông tin gia sư
const updateTutorController = async (req, res) => {
  try {
    const tutorId = Number(req.params.id);

    if (!Number.isInteger(tutorId) || tutorId <= 0) {
      return res.status(400).json({
        message: "ID gia sư không hợp lệ",
      });
    }

    // Kiểm tra gia sư tồn tại
    const existingTutor = await getTutorById(tutorId);

    if (!existingTutor) {
      return res.status(404).json({
        message: "Không tìm thấy gia sư",
      });
    }

    const {
      fullName,
      email,
      phone,
      dateOfBirth,
      qualification,
      experienceYears,
      introduction,
      hourlyRate,
      gender,
      districtId,
      latitude,
      longitude,
      maxTravelKm,
      status,
    } = req.body;

    const latCheck = parseCoordinate(latitude, -90, 90, "latitude");
    if (!latCheck.valid) {
      return res.status(400).json({ message: latCheck.message });
    }

    const lngCheck = parseCoordinate(longitude, -180, 180, "longitude");
    if (!lngCheck.valid) {
      return res.status(400).json({ message: lngCheck.message });
    }

    if (status !== undefined && !VALID_TUTOR_STATUSES.includes(status)) {
      return res.status(400).json({
        message: "Trạng thái gia sư không hợp lệ (chỉ chấp nhận ACTIVE, INACTIVE, PAUSED, LEFT)",
      });
    }

    await updateTutor(tutorId, {
      fullName,
      email,
      phone,
      dateOfBirth,
      qualification,
      experienceYears,
      introduction,
      hourlyRate,
      gender,
      districtId,
      latitude: latCheck.value,
      longitude: lngCheck.value,
      maxTravelKm,
      status,
    });

    return res.status(200).json({
      message: "Cập nhật thông tin gia sư thành công",
    });
  } catch (error) {
    console.error("Lỗi cập nhật gia sư:", error);

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        message: "Email đã tồn tại",
      });
    }

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// Xóa gia sư (Soft Delete)
const deleteTutorController = async (req, res) => {
  try {
    const tutorId = Number(req.params.id);

    if (!Number.isInteger(tutorId) || tutorId <= 0) {
      return res.status(400).json({
        message: "ID gia sư không hợp lệ",
      });
    }

    const deleted = await deleteTutor(tutorId);

    if (!deleted) {
      return res.status(404).json({
        message: "Không tìm thấy gia sư",
      });
    }

    return res.status(200).json({
      message: "Xóa gia sư thành công",
    });
  } catch (error) {
    console.error("Lỗi xóa gia sư:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

export {
  getTutors,
  getTutor,
  createNewTutor,
  updateTutorController,
  deleteTutorController,
};
