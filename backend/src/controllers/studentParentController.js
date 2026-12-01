import {
  linkStudentParent,
  getParentByStudentId,
  getStudentsByParentId,
  unlinkStudentParent,
} from "../models/studentParentModel.js";

// Tạo liên kết phụ huynh - học sinh
const createStudentParentLink = async (req, res) => {
  try {
    const { studentId, parentId, relationship } = req.body;

    const parsedStudentId = Number(studentId);
    const parsedParentId = Number(parentId);

    if (
      !Number.isInteger(parsedStudentId) ||
      parsedStudentId <= 0 ||
      !Number.isInteger(parsedParentId) ||
      parsedParentId <= 0
    ) {
      return res.status(400).json({
        message: "studentId và parentId phải là số nguyên dương hợp lệ",
      });
    }

    const result = await linkStudentParent({
      studentId: parsedStudentId,
      parentId: parsedParentId,
      relationship: relationship ? String(relationship).trim() : null,
    });

    if (result.status === "STUDENT_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy học viên",
      });
    }

    if (result.status === "PARENT_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy phụ huynh",
      });
    }

    return res.status(201).json({
      message: "Liên kết phụ huynh và học viên thành công",
      data: result.data,
    });
  } catch (error) {
    console.error("Lỗi liên kết phụ huynh - học viên:", error);

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        message: "Học viên này đã được liên kết với một phụ huynh khác",
      });
    }

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// Lấy phụ huynh của một học sinh
const getStudentParent = async (req, res) => {
  try {
    const studentId = Number(req.params.studentId);

    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({
        message: "ID học viên không hợp lệ",
      });
    }

    const result = await getParentByStudentId(studentId);

    if (!result.studentFound) {
      return res.status(404).json({
        message: "Không tìm thấy học viên",
      });
    }

    return res.status(200).json({
      message: "Lấy thông tin phụ huynh của học viên thành công",
      data: result.parent,
    });
  } catch (error) {
    console.error("Lỗi lấy phụ huynh của học viên:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// Lấy danh sách học sinh của một phụ huynh
const getParentStudents = async (req, res) => {
  try {
    const parentId = Number(req.params.parentId);

    if (!Number.isInteger(parentId) || parentId <= 0) {
      return res.status(400).json({
        message: "ID phụ huynh không hợp lệ",
      });
    }

    const result = await getStudentsByParentId(parentId);

    if (!result.parentFound) {
      return res.status(404).json({
        message: "Không tìm thấy phụ huynh",
      });
    }

    return res.status(200).json({
      message: "Lấy danh sách học viên của phụ huynh thành công",
      total: result.students.length,
      data: result.students,
    });
  } catch (error) {
    console.error("Lỗi lấy danh sách học viên của phụ huynh:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// Gỡ liên kết phụ huynh khỏi học sinh
const deleteStudentParentLink = async (req, res) => {
  try {
    const studentId = Number(req.params.studentId);

    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({
        message: "ID học viên không hợp lệ",
      });
    }

    const unlinked = await unlinkStudentParent(studentId);

    if (!unlinked) {
      return res.status(404).json({
        message: "Không tìm thấy liên kết phụ huynh cho học viên này",
      });
    }

    return res.status(200).json({
      message: "Gỡ liên kết phụ huynh thành công",
    });
  } catch (error) {
    console.error("Lỗi gỡ liên kết phụ huynh - học viên:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

export {
  createStudentParentLink,
  getStudentParent,
  getParentStudents,
  deleteStudentParentLink,
};
