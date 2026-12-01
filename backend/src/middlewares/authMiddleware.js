import jwt from "jsonwebtoken";
import userModel from "../models/userModel.js";

const FIRST_LOGIN_ALLOWED_ROUTES = new Set([
  "GET /api/auth/me",
  "PATCH /api/auth/change-password",
  "POST /api/auth/logout",
]);

const authMiddleware = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      message: "Bạn chưa đăng nhập",
    });
  }

  const token = authHeader.split(" ")[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await userModel.findAuthUserById(decoded.userId);

    if (!user || user.status !== "ACTIVE" || !user.roles.length) {
      return res.status(401).json({
        message: "Tài khoản không hợp lệ hoặc đã bị khóa",
      });
    }

    // Kiểm tra thu hồi phiên đăng nhập (logout / đổi mật khẩu / reset / khóa tài khoản)
    if (
      user.revokedAfterMs > 0 &&
      (!decoded.issuedAtMs || decoded.issuedAtMs <= user.revokedAfterMs)
    ) {
      return res.status(401).json({
        message: "Phiên đăng nhập đã bị thu hồi, vui lòng đăng nhập lại",
      });
    }

    // Bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên
    if (user.must_change_password) {
      const normalizedPath = (req.baseUrl + req.path).replace(/\/+$/, "") || "/";
      const routeKey = `${req.method.toUpperCase()} ${normalizedPath}`;

      if (!FIRST_LOGIN_ALLOWED_ROUTES.has(routeKey)) {
        return res.status(403).json({
          message:
            "Vui lòng đổi mật khẩu ở lần đăng nhập đầu tiên trước khi tiếp tục",
        });
      }
    }

    // Gán quyền thực tế lấy từ database, không tin tưởng payload cũ nếu quyền vừa thay đổi
    req.user = {
      userId: user.user_id,
      username: user.username,
      roles: user.roles,
      permissions: user.permissions,
      mustChangePassword: user.must_change_password,
    };

    next();
  } catch (error) {
    return res.status(401).json({
      message: "Token không hợp lệ hoặc đã hết hạn",
    });
  }
};

export default authMiddleware;
