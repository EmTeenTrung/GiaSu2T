import dashboardModel from "../models/dashboardModel.js";

const getManagerDashboard = async (req, res) => {
  try {
    const stats = await dashboardModel.getManagerDashboardStats();

    return res.status(200).json({
      message: "Lấy thống kê dashboard quản lý thành công",
      data: stats,
    });
  } catch (error) {
    console.error("Manager dashboard error:", error);
    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

const getParentDashboard = async (req, res) => {
  try {
    const data = await dashboardModel.getParentDashboardData(req.user.userId);

    if (!data) {
      return res.status(404).json({
        message: "Không tìm thấy hồ sơ phụ huynh",
      });
    }

    return res.status(200).json({
      message: "Lấy dữ liệu dashboard phụ huynh thành công",
      data,
    });
  } catch (error) {
    console.error("Parent dashboard error:", error);
    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

export { getManagerDashboard, getParentDashboard };
