import bcrypt from "bcryptjs";

import {
  getAllParents,
  getParentById,
  createParent,
  updateParent,
  deleteParent,
  getParentIdByUserId,
  getStudentsOfParent,
  getStudentDetailOfParent,
} from "../models/parentModel.js";

// Lấy danh sách phụ huynh
const getParents = async (req, res) => {
  try {
    const parents = await getAllParents();

    return res.status(200).json({
      message: "Lấy danh sách phụ huynh thành công",
      total: parents.length,
      data: parents,
    });
  } catch (error) {
    console.error("Lỗi lấy danh sách phụ huynh:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// Lấy thông tin phụ huynh theo ID
const getParent = async (req, res) => {
  try {
    const parentId = Number(req.params.id);

    if (!Number.isInteger(parentId) || parentId <= 0) {
      return res.status(400).json({
        message: "ID phụ huynh không hợp lệ",
      });
    }

    const parent = await getParentById(parentId);

    if (!parent) {
      return res.status(404).json({
        message: "Không tìm thấy phụ huynh",
      });
    }

    return res.status(200).json({
      message: "Lấy thông tin phụ huynh thành công",
      data: parent,
    });
  } catch (error) {
    console.error("Lỗi lấy thông tin phụ huynh:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// Thêm phụ huynh
const createNewParent = async (req, res) => {
  try {
    const {
      username,
      password,
      fullName,
      email,
      phone,
      occupation,
      address,
    } = req.body;

    // Kiểm tra dữ liệu bắt buộc
    if (!username || !password || !fullName || !String(fullName).trim()) {
      return res.status(400).json({
        message: "Vui lòng nhập username, password và fullName",
      });
    }

    // Mã hóa mật khẩu
    const passwordHash = await bcrypt.hash(password, 10);

    const parentId = await createParent({
      username: String(username).trim(),
      passwordHash,
      fullName: String(fullName).trim(),
      email,
      phone,
      occupation,
      address,
      assignedBy: req.user.userId,
    });

    return res.status(201).json({
      message: "Thêm phụ huynh thành công",
      data: {
        parentId,
        username: String(username).trim(),
        fullName: String(fullName).trim(),
      },
    });
  } catch (error) {
    console.error("Lỗi thêm phụ huynh:", error);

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

// Cập nhật thông tin phụ huynh
const updateParentController = async (req, res) => {
  try {
    const parentId = Number(req.params.id);

    if (!Number.isInteger(parentId) || parentId <= 0) {
      return res.status(400).json({
        message: "ID phụ huynh không hợp lệ",
      });
    }

    // Kiểm tra phụ huynh tồn tại
    const existingParent = await getParentById(parentId);

    if (!existingParent) {
      return res.status(404).json({
        message: "Không tìm thấy phụ huynh",
      });
    }

    const { fullName, email, phone, occupation, address } = req.body;

    if (fullName !== undefined && !String(fullName).trim()) {
      return res.status(400).json({
        message: "Họ tên phụ huynh không được để trống",
      });
    }

    await updateParent(parentId, {
      fullName: fullName !== undefined ? String(fullName).trim() : null,
      email,
      phone,
      occupation,
      address,
    });

    return res.status(200).json({
      message: "Cập nhật thông tin phụ huynh thành công",
    });
  } catch (error) {
    console.error("Lỗi cập nhật phụ huynh:", error);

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

// Xóa phụ huynh (Soft Delete)
const deleteParentController = async (req, res) => {
  try {
    const parentId = Number(req.params.id);

    if (!Number.isInteger(parentId) || parentId <= 0) {
      return res.status(400).json({
        message: "ID phụ huynh không hợp lệ",
      });
    }

    const result = await deleteParent(parentId);

    if (!result.found) {
      return res.status(404).json({
        message: "Không tìm thấy phụ huynh",
      });
    }

    if (result.hasLinkedStudents) {
      return res.status(409).json({
        message: "Phụ huynh đang liên kết với học sinh, không thể xóa",
      });
    }

    return res.status(200).json({
      message: "Xóa phụ huynh thành công",
    });
  } catch (error) {
    console.error("Lỗi xóa phụ huynh:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// Phụ huynh xem danh sách con của chính mình
const getMyStudents = async (req, res) => {
  try {
    const parentId = await getParentIdByUserId(req.user.userId);

    if (!parentId) {
      return res.status(404).json({
        message: "Không tìm thấy hồ sơ phụ huynh",
      });
    }

    const students = await getStudentsOfParent(parentId);

    return res.status(200).json({
      message: "Lấy danh sách học viên của phụ huynh thành công",
      total: students.length,
      data: students,
    });
  } catch (error) {
    console.error("Lỗi lấy danh sách học viên của phụ huynh:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// Phụ huynh xem chi tiết một học sinh thuộc mình quản lý
const getMyStudentDetail = async (req, res) => {
  try {
    const studentId = Number(req.params.studentId);

    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({
        message: "ID học viên không hợp lệ",
      });
    }

    const parentId = await getParentIdByUserId(req.user.userId);

    if (!parentId) {
      return res.status(404).json({
        message: "Không tìm thấy hồ sơ phụ huynh",
      });
    }

    const student = await getStudentDetailOfParent(parentId, studentId);

    if (!student) {
      return res.status(404).json({
        message: "Không tìm thấy học viên",
      });
    }

    return res.status(200).json({
      message: "Lấy thông tin học viên thành công",
      data: student,
    });
  } catch (error) {
    console.error("Lỗi lấy chi tiết học viên của phụ huynh:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

export {
  getParents,
  getParent,
  createNewParent,
  updateParentController,
  deleteParentController,
  getMyStudents,
  getMyStudentDetail,
};
