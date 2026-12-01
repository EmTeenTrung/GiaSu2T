const roleMiddleware = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !Array.isArray(req.user.roles)) {
      return res.status(401).json({
        message: "Bạn chưa đăng nhập",
      });
    }

    const hasPermission = allowedRoles.some((role) =>
      req.user.roles.includes(role),
    );

    if (!hasPermission) {
      return res.status(403).json({
        message: "Bạn không có quyền truy cập",
      });
    }

    next();
  };
};

export default roleMiddleware;
