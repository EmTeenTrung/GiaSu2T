import {
  registerParent,
  loginUser,
  logoutUser,
  getCurrentUserProfile,
  changeUserPassword,
  requestPasswordReset,
  resetUserPassword,
} from "../services/authService.js";

const getRequestMeta = (req) => ({
  ipAddress: req.ip || req.socket?.remoteAddress || null,
  userAgent: req.headers["user-agent"] || null,
});

// POST /api/auth/register (đăng ký công khai dành cho PARENT)
const register = async (req, res) => {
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

    if (!username || !password || !fullName || !String(fullName).trim()) {
      return res.status(400).json({
        message: "Vui lòng nhập username, password và fullName",
      });
    }

    if (String(password).length < 6) {
      return res.status(400).json({
        message: "Mật khẩu phải có ít nhất 6 ký tự",
      });
    }

    const data = await registerParent({
      username: String(username).trim(),
      password: String(password),
      fullName: String(fullName).trim(),
      email: email ? String(email).trim() : null,
      phone: phone ? String(phone).trim() : null,
      occupation: occupation ? String(occupation).trim() : null,
      address: address ? String(address).trim() : null,
      meta: getRequestMeta(req),
    });

    return res.status(201).json({
      message: "Đăng ký tài khoản phụ huynh thành công",
      data,
    });
  } catch (error) {
    console.error("Register error:", error);

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        message: "Username, email hoặc số điện thoại đã tồn tại",
      });
    }

    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

// POST /api/auth/login
const login = async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        message: "Vui lòng nhập tài khoản và mật khẩu",
      });
    }

    const result = await loginUser({
      username: String(username).trim(),
      password: String(password),
    });

    if (result.status === "ACCOUNT_LOCKED") {
      return res.status(403).json({
        message: "Tài khoản đã bị khóa",
      });
    }

    if (result.status !== "OK") {
      return res.status(401).json({
        message: "Tài khoản hoặc mật khẩu không chính xác",
      });
    }

    return res.status(200).json({
      message: "Đăng nhập thành công",
      token: result.token,
      user: result.user,
    });
  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

// POST /api/auth/logout
const logout = async (req, res) => {
  try {
    await logoutUser(req.user.userId, getRequestMeta(req));

    return res.status(200).json({
      message: "Đăng xuất thành công",
    });
  } catch (error) {
    console.error("Logout error:", error);

    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

// GET /api/auth/me
const getMe = async (req, res) => {
  try {
    const profile = await getCurrentUserProfile(req.user.userId);

    if (!profile) {
      return res.status(404).json({
        message: "Không tìm thấy người dùng",
      });
    }

    return res.status(200).json({
      message: "Lấy thông tin người dùng thành công",
      user: profile,
    });
  } catch (error) {
    console.error("GetMe error:", error);

    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

// PATCH /api/auth/change-password
const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        message: "Vui lòng nhập mật khẩu hiện tại và mật khẩu mới",
      });
    }

    if (String(newPassword).length < 6) {
      return res.status(400).json({
        message: "Mật khẩu mới phải có ít nhất 6 ký tự",
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        message: "Mật khẩu mới phải khác mật khẩu hiện tại",
      });
    }

    const result = await changeUserPassword({
      userId: req.user.userId,
      currentPassword: String(currentPassword),
      newPassword: String(newPassword),
      meta: getRequestMeta(req),
    });

    if (result.status === "WRONG_CURRENT_PASSWORD") {
      return res.status(400).json({
        message: "Mật khẩu hiện tại không chính xác",
      });
    }

    if (result.status !== "OK") {
      return res.status(401).json({
        message: "Tài khoản không hợp lệ hoặc đã bị khóa",
      });
    }

    return res.status(200).json({
      message: "Đổi mật khẩu thành công. Vui lòng đăng nhập lại trên các thiết bị khác",
    });
  } catch (error) {
    console.error("Change password error:", error);

    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

// POST /api/auth/forgot-password
const forgotPassword = async (req, res) => {
  try {
    const { identifier } = req.body;

    if (!identifier || !String(identifier).trim()) {
      return res.status(400).json({
        message: "Vui lòng nhập username hoặc email",
      });
    }

    await requestPasswordReset({
      identifier: String(identifier).trim(),
      meta: getRequestMeta(req),
    });

    // Luôn trả về thông báo chung để không tiết lộ tài khoản có tồn tại hay không
    return res.status(200).json({
      message:
        "Nếu tài khoản tồn tại và đang hoạt động, yêu cầu đặt lại mật khẩu đã được ghi nhận",
    });
  } catch (error) {
    console.error("Forgot password error:", error);

    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

// POST /api/auth/reset-password
const resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body;

    if (!token || !newPassword) {
      return res.status(400).json({
        message: "Vui lòng nhập token và mật khẩu mới",
      });
    }

    if (String(newPassword).length < 6) {
      return res.status(400).json({
        message: "Mật khẩu mới phải có ít nhất 6 ký tự",
      });
    }

    const result = await resetUserPassword({
      token: String(token).trim(),
      newPassword: String(newPassword),
      meta: getRequestMeta(req),
    });

    if (result.status === "INVALID_TOKEN" || result.status === "EXPIRED_OR_USED") {
      return res.status(400).json({
        message: "Token đặt lại mật khẩu không hợp lệ hoặc đã hết hạn",
      });
    }

    return res.status(200).json({
      message: "Đặt lại mật khẩu thành công",
    });
  } catch (error) {
    console.error("Reset password error:", error);

    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

export {
  register,
  login,
  logout,
  getMe,
  changePassword,
  forgotPassword,
  resetPassword,
};

export default {
  register,
  login,
  logout,
  getMe,
  changePassword,
  forgotPassword,
  resetPassword,
};
