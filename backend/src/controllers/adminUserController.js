import {
  VALID_USER_STATUSES,
  VALID_ROLE_NAMES,
  createStaffAccount,
  listUsers,
  updateUserStatus,
  updateUserRoles,
} from "../services/authService.js";

const getRequestMeta = (req) => ({
  ipAddress: req.ip || req.socket?.remoteAddress || null,
  userAgent: req.headers["user-agent"] || null,
});

// POST /api/admin/staff (MANAGER tạo tài khoản STAFF)
const createStaff = async (req, res) => {
  try {
    const {
      username,
      password,
      fullName,
      email,
      phone,
      employeeCode,
      position,
      hiredAt,
    } = req.body;

    if (
      !username ||
      !password ||
      !fullName ||
      !String(fullName).trim() ||
      !employeeCode ||
      !String(employeeCode).trim()
    ) {
      return res.status(400).json({
        message: "Vui lòng nhập username, password, fullName và employeeCode",
      });
    }

    if (String(password).length < 6) {
      return res.status(400).json({
        message: "Mật khẩu tạm phải có ít nhất 6 ký tự",
      });
    }

    const data = await createStaffAccount({
      managerUserId: req.user.userId,
      username: String(username).trim(),
      password: String(password),
      fullName: String(fullName).trim(),
      email: email ? String(email).trim() : null,
      phone: phone ? String(phone).trim() : null,
      employeeCode: String(employeeCode).trim(),
      position: position ? String(position).trim() : null,
      hiredAt: hiredAt || null,
      meta: getRequestMeta(req),
    });

    return res.status(201).json({
      message: "Tạo tài khoản nhân viên thành công",
      data,
    });
  } catch (error) {
    console.error("Create staff error:", error);

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        message: "Username, email, số điện thoại hoặc employeeCode đã tồn tại",
      });
    }

    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

// GET /api/admin/users
const getUsers = async (req, res) => {
  try {
    const { role, status } = req.query;
    const page = req.query.page !== undefined ? Number(req.query.page) : 1;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : 10;

    if (role !== undefined && !VALID_ROLE_NAMES.includes(String(role).toUpperCase())) {
      return res.status(400).json({
        message: "role lọc không hợp lệ",
      });
    }

    if (status !== undefined && !VALID_USER_STATUSES.includes(String(status).toUpperCase())) {
      return res.status(400).json({
        message: "status lọc không hợp lệ",
      });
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

    const { total, data } = await listUsers({
      role: role ? String(role).toUpperCase() : null,
      status: status ? String(status).toUpperCase() : null,
      page,
      limit,
    });

    return res.status(200).json({
      message: "Lấy danh sách tài khoản thành công",
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      data,
    });
  } catch (error) {
    console.error("List users error:", error);

    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

// PATCH /api/admin/users/:id/status
const patchUserStatus = async (req, res) => {
  try {
    const targetUserId = Number(req.params.id);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return res.status(400).json({
        message: "ID người dùng không hợp lệ",
      });
    }

    const { status } = req.body;
    const result = await updateUserStatus({
      managerUserId: req.user.userId,
      targetUserId,
      nextStatus: status ? String(status).trim().toUpperCase() : "",
      meta: getRequestMeta(req),
    });

    if (result.status === "INVALID_STATUS") {
      return res.status(400).json({
        message: "Trạng thái không hợp lệ (ACTIVE, LOCKED, INACTIVE)",
      });
    }

    if (result.status === "CANNOT_LOCK_SELF") {
      return res.status(400).json({
        message: "Không thể tự khóa hoặc vô hiệu hóa chính tài khoản đang đăng nhập",
      });
    }

    if (result.status === "LAST_MANAGER_PROTECTED") {
      return res.status(409).json({
        message: "Không thể khóa hoặc vô hiệu hóa MANAGER cuối cùng đang hoạt động",
      });
    }

    if (result.status === "NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy người dùng",
      });
    }

    return res.status(200).json({
      message: "Cập nhật trạng thái tài khoản thành công",
      data: {
        userId: targetUserId,
        oldStatus: result.oldStatus,
        status: result.nextStatus,
      },
    });
  } catch (error) {
    console.error("Update user status error:", error);

    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

// PUT /api/admin/users/:id/roles
const putUserRoles = async (req, res) => {
  try {
    const targetUserId = Number(req.params.id);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return res.status(400).json({
        message: "ID người dùng không hợp lệ",
      });
    }

    const { roles } = req.body;
    if (!Array.isArray(roles) || roles.length === 0) {
      return res.status(400).json({
        message: "roles phải là mảng chứa ít nhất một vai trò hợp lệ",
      });
    }

    const result = await updateUserRoles({
      managerUserId: req.user.userId,
      targetUserId,
      nextRoles: roles,
      meta: getRequestMeta(req),
    });

    if (result.status === "INVALID_ROLES") {
      return res.status(400).json({
        message: "Danh sách vai trò không hợp lệ (MANAGER, STAFF, PARENT, TUTOR)",
      });
    }

    if (result.status === "LAST_MANAGER_PROTECTED") {
      return res.status(409).json({
        message: "Không thể hạ quyền MANAGER cuối cùng đang hoạt động",
      });
    }

    if (result.status === "NOT_FOUND") {
      return res.status(404).json({
        message: "Không tìm thấy người dùng",
      });
    }

    return res.status(200).json({
      message: "Cập nhật vai trò tài khoản thành công",
      data: {
        userId: targetUserId,
        roles: result.roles,
      },
    });
  } catch (error) {
    console.error("Update user roles error:", error);

    return res.status(500).json({
      message: "Lỗi máy chủ",
    });
  }
};

export { createStaff, getUsers, patchUserStatus, putUserRoles };
