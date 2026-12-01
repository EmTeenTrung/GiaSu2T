import matchingModel from "../models/matchingModel.js";

// POST /api/matching/learning-requests/:requestId/recommend
const recommendTutors = async (req, res) => {
  try {
    const requestId = Number(req.params.requestId);

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({
        message: "ID yêu cầu không hợp lệ",
      });
    }

    const result = await matchingModel.generateRecommendations(requestId);

    if (result.status === "REQUEST_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy yêu cầu tìm gia sư",
      });
    }

    if (result.status === "INVALID_REQUEST_STATUS") {
      return res.status(400).json({
        message: `Không thể ghép gia sư khi yêu cầu đang ở trạng thái ${result.currentStatus}`,
      });
    }

    if (result.status === "INVALID_SCHEDULE") {
      return res.status(400).json({
        message: "Định dạng lịch học mong muốn (preferred_schedule) không hợp lệ",
      });
    }

    if (result.status === "NO_MATCH") {
      return res.status(200).json({
        message: "Không tìm thấy gia sư phù hợp với yêu cầu",
        data: {
          batchId: null,
          total: 0,
          recommendations: [],
        },
      });
    }

    return res.status(201).json({
      message: "Tạo danh sách đề xuất gia sư thành công",
      data: {
        requestId,
        batchId: result.batchId,
        total: result.recommendations.length,
        recommendations: result.recommendations,
      },
    });
  } catch (error) {
    console.error("Lỗi chạy Matching Engine:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// GET /api/matching/learning-requests/:requestId/recommendations
const getRequestRecommendations = async (req, res) => {
  try {
    const requestId = Number(req.params.requestId);

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({
        message: "ID yêu cầu không hợp lệ",
      });
    }

    const batchId = req.query.batchId ? String(req.query.batchId).trim() : null;

    const result = await matchingModel.getRecommendationsByRequestId(
      requestId,
      batchId,
    );

    if (!result.requestFound) {
      return res.status(404).json({
        message: "Không tìm thấy yêu cầu tìm gia sư",
      });
    }

    return res.status(200).json({
      message: "Lấy danh sách đề xuất gia sư thành công",
      data: {
        requestId,
        batchId: result.batchId,
        total: result.recommendations.length,
        recommendations: result.recommendations,
      },
    });
  } catch (error) {
    console.error("Lỗi lấy danh sách đề xuất gia sư:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// PATCH /api/matching/recommendations/:recommendationId/approve
const approveTutorRecommendation = async (req, res) => {
  try {
    const recommendationId = Number(req.params.recommendationId);

    if (!Number.isInteger(recommendationId) || recommendationId <= 0) {
      return res.status(400).json({
        message: "ID đề xuất không hợp lệ",
      });
    }

    const result = await matchingModel.approveRecommendation(
      recommendationId,
      req.user.userId,
    );

    if (result.status === "NOT_FOUND" || result.status === "REQUEST_NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy đề xuất gia sư",
      });
    }

    if (result.status === "ALREADY_MATCHED_OR_CLOSED") {
      return res.status(409).json({
        message: "Yêu cầu này đã được duyệt gia sư hoặc không còn ở trạng thái cho phép duyệt",
      });
    }

    if (result.status === "INVALID_RECOMMENDATION_STATUS") {
      return res.status(400).json({
        message: `Chỉ có thể duyệt đề xuất đang ở trạng thái PROPOSED (hiện tại: ${result.currentStatus})`,
      });
    }

    if (result.status === "TUTOR_NOT_ACTIVE") {
      return res.status(400).json({
        message: "Gia sư không còn ở trạng thái hoạt động hoặc đã bị xóa, không thể duyệt",
      });
    }

    return res.status(200).json({
      message: "Duyệt đề xuất gia sư thành công",
      data: result.data,
    });
  } catch (error) {
    console.error("Lỗi duyệt đề xuất gia sư:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

// PATCH /api/matching/recommendations/:recommendationId/reject
const rejectTutorRecommendation = async (req, res) => {
  try {
    const recommendationId = Number(req.params.recommendationId);

    if (!Number.isInteger(recommendationId) || recommendationId <= 0) {
      return res.status(400).json({
        message: "ID đề xuất không hợp lệ",
      });
    }

    const result = await matchingModel.rejectRecommendation(
      recommendationId,
      req.user.userId,
    );

    if (result.status === "NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy đề xuất gia sư",
      });
    }

    if (result.status === "INVALID_RECOMMENDATION_STATUS") {
      return res.status(400).json({
        message: `Chỉ có thể từ chối đề xuất đang ở trạng thái PROPOSED (hiện tại: ${result.currentStatus})`,
      });
    }

    return res.status(200).json({
      message: "Từ chối đề xuất gia sư thành công",
      data: result.data,
    });
  } catch (error) {
    console.error("Lỗi từ chối đề xuất gia sư:", error);

    return res.status(500).json({
      message: "Lỗi server",
    });
  }
};

export {
  recommendTutors,
  getRequestRecommendations,
  approveTutorRecommendation,
  rejectTutorRecommendation,
};
