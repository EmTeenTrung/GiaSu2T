import learningRequestModel from "../models/learningRequestModel.js";

const VALID_LEARNING_MODES = ["ONLINE", "OFFLINE", "HYBRID"];
const VALID_STATUSES = [
  "NEW",
  "PROCESSING",
  "FINDING_TUTOR",
  "MATCHED",
  "CLASS_CREATED",
  "CANCELLED",
];

const isValidJsonSchedule = (value) => {
  if (value === undefined || value === null) {
    return true;
  }

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return typeof parsed === "object" && parsed !== null;
    } catch {
      return false;
    }
  }

  return typeof value === "object";
};

// PARENT: Tạo yêu cầu tìm gia sư
const createLearningRequest = async (req, res) => {
  try {
    const {
      studentId,
      subjectId,
      gradeLevel,
      learningGoal,
      budget,
      learningMode,
      preferredSchedule,
      location,
      districtId,
      additionalRequirements,
    } = req.body;

    const parsedStudentId = Number(studentId);
    const parsedSubjectId = Number(subjectId);

    if (!Number.isInteger(parsedStudentId) || parsedStudentId <= 0) {
      return res.status(400).json({
        message: "studentId bắt buộc và phải là số nguyên dương hợp lệ",
      });
    }

    if (!Number.isInteger(parsedSubjectId) || parsedSubjectId <= 0) {
      return res.status(400).json({
        message: "subjectId bắt buộc và phải là số nguyên dương hợp lệ",
      });
    }

    let parsedBudget = null;
    if (budget !== undefined && budget !== null) {
      parsedBudget = Number(budget);
      if (!Number.isFinite(parsedBudget) || parsedBudget < 0) {
        return res.status(400).json({
          message: "budget phải là số lớn hơn hoặc bằng 0",
        });
      }
    }

    if (
      learningMode !== undefined &&
      learningMode !== null &&
      !VALID_LEARNING_MODES.includes(learningMode)
    ) {
      return res.status(400).json({
        message: "learningMode chỉ chấp nhận ONLINE, OFFLINE hoặc HYBRID",
      });
    }

    if (!isValidJsonSchedule(preferredSchedule)) {
      return res.status(400).json({
        message: "preferredSchedule phải là dữ liệu JSON hợp lệ",
      });
    }

    let parsedDistrictId = null;
    if (districtId !== undefined && districtId !== null) {
      parsedDistrictId = Number(districtId);
      if (!Number.isInteger(parsedDistrictId) || parsedDistrictId <= 0) {
        return res.status(400).json({
          message: "districtId phải là số nguyên dương hợp lệ",
        });
      }
    }

    const result = await learningRequestModel.createLearningRequest({
      userId: req.user.userId,
      studentId: parsedStudentId,
      subjectId: parsedSubjectId,
      gradeLevel,
      learningGoal,
      budget: parsedBudget,
      learningMode: learningMode || "OFFLINE",
      preferredSchedule,
      location,
      districtId: parsedDistrictId,
      additionalRequirements,
    });

    if (result.errorStatus === "PARENT_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy hồ sơ phụ huynh",
      });
    }

    if (result.errorStatus === "STUDENT_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy học viên",
      });
    }

    if (result.errorStatus === "NOT_LINKED_PARENT") {
      return res.status(403).json({
        message: "Bạn không có quyền tạo yêu cầu cho học sinh này",
      });
    }

    if (result.errorStatus === "SUBJECT_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy môn học",
      });
    }

    if (result.errorStatus === "DISTRICT_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy quận/huyện",
      });
    }

    return res.status(201).json({
      message: "Tạo yêu cầu tìm gia sư thành công",
      data: {
        requestId: result.requestId,
        status: "NEW",
      },
    });
  } catch (error) {
    console.error("Lỗi tạo yêu cầu tìm gia sư:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// PARENT: Lấy danh sách yêu cầu của chính mình
const getMyLearningRequests = async (req, res) => {
  try {
    const requests = await learningRequestModel.getLearningRequestsByParentUserId(
      req.user.userId,
    );

    return res.status(200).json({
      message: "Lấy danh sách yêu cầu tìm gia sư thành công",
      total: requests.length,
      data: requests,
    });
  } catch (error) {
    console.error("Lỗi lấy danh sách yêu cầu của phụ huynh:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// PARENT: Xem chi tiết yêu cầu của chính mình
const getMyLearningRequestDetail = async (req, res) => {
  try {
    const requestId = Number(req.params.id);

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({
        message: "ID yêu cầu không hợp lệ",
      });
    }

    const request = await learningRequestModel.getLearningRequestByIdForParent(
      requestId,
      req.user.userId,
    );

    if (!request) {
      return res.status(404).json({
        message: "Không tìm thấy yêu cầu tìm gia sư",
      });
    }

    return res.status(200).json({
      message: "Lấy chi tiết yêu cầu tìm gia sư thành công",
      data: request,
    });
  } catch (error) {
    console.error("Lỗi lấy chi tiết yêu cầu của phụ huynh:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// PARENT: Hủy yêu cầu của chính mình (chỉ khi NEW hoặc PROCESSING)
const cancelMyLearningRequest = async (req, res) => {
  try {
    const requestId = Number(req.params.id);

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({
        message: "ID yêu cầu không hợp lệ",
      });
    }

    const result = await learningRequestModel.cancelLearningRequestByParent(
      requestId,
      req.user.userId,
    );

    if (result.status === "NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy yêu cầu tìm gia sư",
      });
    }

    if (result.status === "INVALID_STATUS") {
      return res.status(400).json({
        message: `Không thể hủy yêu cầu đang ở trạng thái ${result.currentStatus}`,
      });
    }

    return res.status(200).json({
      message: "Hủy yêu cầu tìm gia sư thành công",
    });
  } catch (error) {
    console.error("Lỗi hủy yêu cầu tìm gia sư:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// MANAGER/STAFF: Lấy danh sách tất cả yêu cầu (lọc + phân trang)
const getAllLearningRequests = async (req, res) => {
  try {
    const { status, subjectId, studentId } = req.query;
    const page = req.query.page !== undefined ? Number(req.query.page) : 1;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : 10;

    if (status !== undefined && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        message: "Trạng thái lọc không hợp lệ",
      });
    }

    let parsedSubjectId = null;
    if (subjectId !== undefined) {
      parsedSubjectId = Number(subjectId);
      if (!Number.isInteger(parsedSubjectId) || parsedSubjectId <= 0) {
        return res.status(400).json({
          message: "subjectId lọc không hợp lệ",
        });
      }
    }

    let parsedStudentId = null;
    if (studentId !== undefined) {
      parsedStudentId = Number(studentId);
      if (!Number.isInteger(parsedStudentId) || parsedStudentId <= 0) {
        return res.status(400).json({
          message: "studentId lọc không hợp lệ",
        });
      }
    }

    if (!Number.isInteger(page) || page <= 0) {
      return res.status(400).json({
        message: "page phải là số nguyên dương",
      });
    }

    if (!Number.isInteger(limit) || limit <= 0 || limit > 100) {
      return res.status(400).json({
        message: "limit phải là số nguyên từ 1 đến 100",
      });
    }

    const { total, rows } = await learningRequestModel.getAllLearningRequests({
      status,
      subjectId: parsedSubjectId,
      studentId: parsedStudentId,
      page,
      limit,
    });

    return res.status(200).json({
      message: "Lấy danh sách yêu cầu tìm gia sư thành công",
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      data: rows,
    });
  } catch (error) {
    console.error("Lỗi lấy danh sách yêu cầu:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// MANAGER/STAFF: Xem chi tiết yêu cầu
const getLearningRequestDetail = async (req, res) => {
  try {
    const requestId = Number(req.params.id);

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({
        message: "ID yêu cầu không hợp lệ",
      });
    }

    const request = await learningRequestModel.getLearningRequestById(requestId);

    if (!request) {
      return res.status(404).json({
        message: "Không tìm thấy yêu cầu tìm gia sư",
      });
    }

    return res.status(200).json({
      message: "Lấy chi tiết yêu cầu tìm gia sư thành công",
      data: request,
    });
  } catch (error) {
    console.error("Lỗi lấy chi tiết yêu cầu:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// MANAGER/STAFF: Cập nhật trạng thái yêu cầu
const updateLearningRequestStatus = async (req, res) => {
  try {
    const requestId = Number(req.params.id);

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({
        message: "ID yêu cầu không hợp lệ",
      });
    }

    const { status } = req.body;

    if (!status || !VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        message: "Trạng thái yêu cầu không hợp lệ",
      });
    }

    const result = await learningRequestModel.updateLearningRequestStatus(
      requestId,
      status,
    );

    if (result.status === "NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy yêu cầu tìm gia sư",
      });
    }

    if (result.status === "INVALID_TRANSITION") {
      return res.status(400).json({
        message: `Không thể chuyển trạng thái từ ${result.currentStatus} sang ${result.nextStatus}`,
      });
    }

    return res.status(200).json({
      message: "Cập nhật trạng thái yêu cầu thành công",
      data: {
        requestId,
        previousStatus: result.previousStatus,
        status: result.currentStatus,
      },
    });
  } catch (error) {
    console.error("Lỗi cập nhật trạng thái yêu cầu:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

export {
  createLearningRequest,
  getMyLearningRequests,
  getMyLearningRequestDetail,
  cancelMyLearningRequest,
  getAllLearningRequests,
  getLearningRequestDetail,
  updateLearningRequestStatus,
};
