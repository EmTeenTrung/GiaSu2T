import studentModel from "../models/studentModel.js";

const VALID_GENDERS = ["MALE", "FEMALE", "OTHER", "NOT_SPECIFIED"];
const VALID_GENERAL_LEVELS = [
  "EXCELLENT",
  "GOOD",
  "AVERAGE",
  "NEEDS_IMPROVEMENT",
  "NOT_ASSESSED",
];
const VALID_STATUSES = ["ACTIVE", "INACTIVE", "ARCHIVED"];
const VALID_RELATIONSHIPS = ["FATHER", "MOTHER", "GUARDIAN", "OTHER"];

const hasManagerOrStaffRole = (req) =>
  Array.isArray(req.user?.roles) &&
  (req.user.roles.includes("MANAGER") || req.user.roles.includes("STAFF"));

// GET /api/students
const getAllStudents = async (req, res) => {
  try {
    const isStaffOrManager = hasManagerOrStaffRole(req);
    const students = await studentModel.getStudents({
      isStaffOrManager,
      userId: req.user.userId,
    });

    return res.status(200).json({
      message: "Lấy danh sách học viên thành công",
      total: students.length,
      data: students,
    });
  } catch (error) {
    console.error("Get students error:", error);
    return res.status(500).json({
      message: "Lỗi khi lấy danh sách học viên",
    });
  }
};

// GET /api/students/:id
const getStudentById = async (req, res) => {
  try {
    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({
        message: "ID học viên không hợp lệ",
      });
    }

    const isStaffOrManager = hasManagerOrStaffRole(req);
    const student = await studentModel.getStudentById({
      studentId,
      isStaffOrManager,
      userId: req.user.userId,
    });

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
    console.error("Get student by ID error:", error);
    return res.status(500).json({
      message: "Lỗi khi lấy thông tin học viên",
    });
  }
};

// POST /api/students
const createStudent = async (req, res) => {
  try {
    const isStaffOrManager = hasManagerOrStaffRole(req);
    const {
      parentId,
      relationship,
      fullName,
      dateOfBirth,
      gender,
      schoolName,
      gradeLevel,
      generalLevel,
      learningGoals,
      notes,
      status,
    } = req.body;

    if (!fullName || !String(fullName).trim()) {
      return res.status(400).json({
        message: "Vui lòng nhập họ tên học viên",
      });
    }

    let parsedParentId = null;
    if (isStaffOrManager) {
      parsedParentId = Number(parentId);
      if (!Number.isInteger(parsedParentId) || parsedParentId <= 0) {
        return res.status(400).json({
          message: "Vui lòng chọn phụ huynh hợp lệ (parentId)",
        });
      }
    }

    if (gender !== undefined && !VALID_GENDERS.includes(gender)) {
      return res.status(400).json({
        message: "Giới tính không hợp lệ",
      });
    }

    if (generalLevel !== undefined && !VALID_GENERAL_LEVELS.includes(generalLevel)) {
      return res.status(400).json({
        message: "Học lực tổng quát không hợp lệ",
      });
    }

    if (status !== undefined && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        message: "Trạng thái học viên không hợp lệ",
      });
    }

    if (relationship !== undefined && !VALID_RELATIONSHIPS.includes(relationship)) {
      return res.status(400).json({
        message: "Quan hệ phụ huynh không hợp lệ (FATHER, MOTHER, GUARDIAN, OTHER)",
      });
    }

    const result = await studentModel.createStudent({
      isStaffOrManager,
      userId: req.user.userId,
      parentIdInput: parsedParentId,
      relationship: relationship || "GUARDIAN",
      fullName: String(fullName).trim(),
      dateOfBirth: dateOfBirth || null,
      gender: gender || "NOT_SPECIFIED",
      schoolName: schoolName ? String(schoolName).trim() : null,
      gradeLevel: gradeLevel ? String(gradeLevel).trim() : null,
      generalLevel: generalLevel || "NOT_ASSESSED",
      learningGoals: learningGoals ? String(learningGoals).trim() : null,
      notes: notes ? String(notes).trim() : null,
      status: status || "ACTIVE",
    });

    if (result.errorStatus === "PARENT_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy hồ sơ phụ huynh",
      });
    }

    return res.status(201).json({
      message: "Thêm học viên thành công",
      studentId: result.studentId,
    });
  } catch (error) {
    console.error("Create student error:", error);
    return res.status(500).json({
      message: "Lỗi khi thêm học viên",
    });
  }
};

// PUT /api/students/:id
const updateStudent = async (req, res) => {
  try {
    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({
        message: "ID học viên không hợp lệ",
      });
    }

    const {
      fullName,
      dateOfBirth,
      gender,
      schoolName,
      gradeLevel,
      generalLevel,
      learningGoals,
      notes,
      status,
      relationship,
    } = req.body;

    if (fullName !== undefined && !String(fullName).trim()) {
      return res.status(400).json({
        message: "Họ tên học viên không được để trống",
      });
    }

    if (gender !== undefined && !VALID_GENDERS.includes(gender)) {
      return res.status(400).json({
        message: "Giới tính không hợp lệ",
      });
    }

    if (generalLevel !== undefined && !VALID_GENERAL_LEVELS.includes(generalLevel)) {
      return res.status(400).json({
        message: "Học lực tổng quát không hợp lệ",
      });
    }

    if (status !== undefined && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        message: "Trạng thái học viên không hợp lệ",
      });
    }

    if (relationship !== undefined && !VALID_RELATIONSHIPS.includes(relationship)) {
      return res.status(400).json({
        message: "Quan hệ phụ huynh không hợp lệ",
      });
    }

    const isStaffOrManager = hasManagerOrStaffRole(req);
    const result = await studentModel.updateStudent({
      studentId,
      isStaffOrManager,
      userId: req.user.userId,
      fullName: fullName !== undefined ? String(fullName).trim() : null,
      dateOfBirth: dateOfBirth ?? null,
      gender: gender ?? null,
      schoolName: schoolName !== undefined ? String(schoolName).trim() : null,
      gradeLevel: gradeLevel !== undefined ? String(gradeLevel).trim() : null,
      generalLevel: generalLevel ?? null,
      learningGoals: learningGoals !== undefined ? String(learningGoals).trim() : null,
      notes: notes !== undefined ? String(notes).trim() : null,
      status: status ?? null,
      relationship: relationship ?? null,
    });

    if (result.status === "NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy học viên",
      });
    }

    return res.status(200).json({
      message: "Cập nhật học viên thành công",
    });
  } catch (error) {
    console.error("Update student error:", error);
    return res.status(500).json({
      message: "Lỗi khi cập nhật học viên",
    });
  }
};

// DELETE /api/students/:id
const deleteStudent = async (req, res) => {
  try {
    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({
        message: "ID học viên không hợp lệ",
      });
    }

    const isStaffOrManager = hasManagerOrStaffRole(req);
    const result = await studentModel.deleteStudent({
      studentId,
      isStaffOrManager,
      userId: req.user.userId,
    });

    if (result.status === "NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy học viên",
      });
    }

    if (result.status === "HAS_CLASS_HISTORY") {
      return res.status(409).json({
        message: "Không thể xóa học viên đã từng tham gia lớp học",
      });
    }

    if (result.status === "HAS_RELATED_RECORDS") {
      return res.status(409).json({
        message: "Không thể xóa học viên đang có yêu cầu học hoặc dữ liệu liên quan",
      });
    }

    return res.status(200).json({
      message: "Xóa học viên thành công",
    });
  } catch (error) {
    console.error("Delete student error:", error);
    return res.status(500).json({
      message: "Lỗi khi xóa học viên",
    });
  }
};

// GET /api/students/:id/subject-profiles
const getSubjectProfiles = async (req, res) => {
  try {
    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({
        message: "ID học viên không hợp lệ",
      });
    }

    const isStaffOrManager = hasManagerOrStaffRole(req);
    const result = await studentModel.getSubjectProfiles({
      studentId,
      isStaffOrManager,
      userId: req.user.userId,
    });

    if (!result.studentFound) {
      return res.status(404).json({
        message: "Không tìm thấy học viên",
      });
    }

    return res.status(200).json({
      message: "Lấy trình độ học tập theo môn thành công",
      total: result.profiles.length,
      data: result.profiles,
    });
  } catch (error) {
    console.error("Get subject profiles error:", error);
    return res.status(500).json({
      message: "Lỗi khi lấy trình độ theo môn",
    });
  }
};

// PUT /api/students/:id/subject-profiles
const upsertSubjectProfile = async (req, res) => {
  try {
    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({
        message: "ID học viên không hợp lệ",
      });
    }

    const { subjectId, currentLevel, targetLevel, notes } = req.body;
    const parsedSubjectId = Number(subjectId);
    if (!Number.isInteger(parsedSubjectId) || parsedSubjectId <= 0) {
      return res.status(400).json({
        message: "subjectId phải là số nguyên dương hợp lệ",
      });
    }

    const isStaffOrManager = hasManagerOrStaffRole(req);
    const result = await studentModel.upsertSubjectProfile({
      studentId,
      isStaffOrManager,
      userId: req.user.userId,
      subjectId: parsedSubjectId,
      currentLevel: currentLevel ? String(currentLevel).trim() : null,
      targetLevel: targetLevel ? String(targetLevel).trim() : null,
      notes: notes ? String(notes).trim() : null,
    });

    if (result.status === "STUDENT_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy học viên",
      });
    }

    if (result.status === "SUBJECT_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy môn học",
      });
    }

    return res.status(200).json({
      message: "Lưu trình độ học tập theo môn thành công",
    });
  } catch (error) {
    console.error("Upsert subject profile error:", error);
    return res.status(500).json({
      message: "Lỗi khi lưu trình độ theo môn",
    });
  }
};

// DELETE /api/students/:id/subject-profiles/:subjectId
const deleteSubjectProfile = async (req, res) => {
  try {
    const studentId = Number(req.params.id);
    const subjectId = Number(req.params.subjectId);

    if (
      !Number.isInteger(studentId) ||
      studentId <= 0 ||
      !Number.isInteger(subjectId) ||
      subjectId <= 0
    ) {
      return res.status(400).json({
        message: "ID học viên hoặc môn học không hợp lệ",
      });
    }

    const isStaffOrManager = hasManagerOrStaffRole(req);
    const result = await studentModel.removeSubjectProfile({
      studentId,
      subjectId,
      isStaffOrManager,
      userId: req.user.userId,
    });

    if (result.status === "STUDENT_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy học viên",
      });
    }

    if (result.status === "PROFILE_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy hồ sơ môn học của học viên",
      });
    }

    return res.status(200).json({
      message: "Xóa hồ sơ môn học thành công",
    });
  } catch (error) {
    console.error("Delete subject profile error:", error);
    return res.status(500).json({
      message: "Lỗi khi xóa hồ sơ môn học",
    });
  }
};

export {
  getAllStudents,
  createStudent,
  getStudentById,
  updateStudent,
  deleteStudent,
  getSubjectProfiles,
  upsertSubjectProfile,
  deleteSubjectProfile,
};

export default {
  getAllStudents,
  createStudent,
  getStudentById,
  updateStudent,
  deleteStudent,
  getSubjectProfiles,
  upsertSubjectProfile,
  deleteSubjectProfile,
};
