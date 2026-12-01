import { ROLE_ROUTES, STORAGE_KEYS } from "./config.js";
import { apiRequest } from "./api.js";

export const getToken = () => localStorage.getItem(STORAGE_KEYS.TOKEN);

export const getSavedUser = () => {
  const raw = localStorage.getItem(STORAGE_KEYS.USER);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

export const saveAuth = (token, user) => {
  localStorage.setItem(STORAGE_KEYS.TOKEN, token);
  localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
  if (Array.isArray(user?.roles) && user.roles.length > 0) {
    const currentActive = localStorage.getItem(STORAGE_KEYS.ACTIVE_ROLE);
    if (!currentActive || !user.roles.includes(currentActive)) {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_ROLE, user.roles[0]);
    }
  }
};

export const clearAuth = () => {
  localStorage.removeItem(STORAGE_KEYS.TOKEN);
  localStorage.removeItem(STORAGE_KEYS.USER);
  localStorage.removeItem(STORAGE_KEYS.ACTIVE_ROLE);
  sessionStorage.removeItem(STORAGE_KEYS.LAST_RESPONSE);
};

export const getRoleRedirectUrl = (roles = []) => {
  const activeRole = localStorage.getItem(STORAGE_KEYS.ACTIVE_ROLE);
  if (activeRole && ROLE_ROUTES[activeRole]) {
    return ROLE_ROUTES[activeRole];
  }
  if (roles.includes("MANAGER") || roles.includes("STAFF")) {
    return ROLE_ROUTES.MANAGER;
  }
  if (roles.includes("PARENT")) {
    return ROLE_ROUTES.PARENT;
  }
  return "./index.html";
};

export const logoutAndRedirect = async (loginPath = "../login.html") => {
  try {
    if (getToken()) {
      await apiRequest("/api/auth/logout", { method: "POST", auth: true });
    }
  } catch {
    // Bỏ qua lỗi mạng khi đăng xuất
  } finally {
    clearAuth();
    window.location.href = loginPath;
  }
};

// Bảo vệ trang yêu cầu đăng nhập và đúng vai trò
export const requireAuth = async (allowedRoles = [], loginPath = "../login.html") => {
  const token = getToken();
  if (!token) {
    window.location.href = loginPath;
    return null;
  }

  const res = await apiRequest("/api/auth/me", { method: "GET", auth: true });
  if (res.status === 401 || !res.ok) {
    clearAuth();
    window.location.href = loginPath;
    return null;
  }

  const user = res.data?.user;
  if (!user) {
    clearAuth();
    window.location.href = loginPath;
    return null;
  }

  if (user.mustChangePassword) {
    window.location.href = loginPath.replace("login.html", "index.html");
    return null;
  }

  saveAuth(token, user);

  if (allowedRoles.length > 0) {
    const hasAccess = allowedRoles.some((r) => user.roles?.includes(r));
    if (!hasAccess) {
      return { forbidden: true, user };
    }
  }

  return { forbidden: false, user };
};

const showAlert = (el, type, message) => {
  if (!el) return;
  el.className = `alert alert-${type}`;
  el.textContent = message;
  el.classList.remove("d-none");
};

const initLoginPage = () => {
  const form = document.getElementById("loginForm");
  if (!form) return;

  const alertEl = document.getElementById("loginAlert");
  const submitBtn = document.getElementById("loginSubmitBtn");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.checkValidity()) {
      form.classList.add("was-validated");
      return;
    }

    const username = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;

    submitBtn.disabled = true;
    submitBtn.textContent = "Đang đăng nhập...";

    try {
      const loginRes = await apiRequest("/api/auth/login", {
        method: "POST",
        body: { username, password },
        auth: false,
      });

      if (!loginRes.ok) {
        clearAuth();
        showAlert(
          alertEl,
          "danger",
          loginRes.data?.message || `Đăng nhập thất bại (HTTP ${loginRes.status})`,
        );
        return;
      }

      const { token, user } = loginRes.data || {};
      if (!token || !user) {
        clearAuth();
        showAlert(alertEl, "danger", "Phản hồi đăng nhập không hợp lệ.");
        return;
      }

      saveAuth(token, user);

      if (user.mustChangePassword) {
        showAlert(
          alertEl,
          "warning",
          "Tài khoản cần đổi mật khẩu lần đầu. Đang chuyển hướng...",
        );
        setTimeout(() => {
          window.location.href = "./index.html";
        }, 700);
        return;
      }

      const targetUrl = getRoleRedirectUrl(user.roles || []);
      showAlert(
        alertEl,
        "success",
        `Đăng nhập thành công (${(user.roles || []).join(", ")}). Đang chuyển hướng...`,
      );
      setTimeout(() => {
        window.location.href = targetUrl;
      }, 600);
    } catch (error) {
      showAlert(alertEl, "danger", `Lỗi kết nối Backend: ${error.message}`);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Đăng nhập";
    }
  });
};

const initRegisterPage = () => {
  const form = document.getElementById("registerForm");
  if (!form) return;

  const alertEl = document.getElementById("registerAlert");
  const submitBtn = document.getElementById("registerSubmitBtn");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.checkValidity()) {
      form.classList.add("was-validated");
      return;
    }

    const payload = {
      username: document.getElementById("regUsername").value.trim(),
      password: document.getElementById("regPassword").value,
      fullName: document.getElementById("regFullName").value.trim(),
      email: document.getElementById("regEmail").value.trim() || null,
      phone: document.getElementById("regPhone").value.trim() || null,
      occupation: document.getElementById("regOccupation").value.trim() || null,
      address: document.getElementById("regAddress").value.trim() || null,
    };

    submitBtn.disabled = true;
    submitBtn.textContent = "Đang đăng ký...";

    try {
      const res = await apiRequest("/api/auth/register", {
        method: "POST",
        body: payload,
        auth: false,
      });

      if (!res.ok) {
        showAlert(
          alertEl,
          "danger",
          res.data?.message || `Đăng ký thất bại (HTTP ${res.status})`,
        );
        return;
      }

      showAlert(
        alertEl,
        "success",
        "Đăng ký tài khoản phụ huynh thành công! Đang chuyển sang trang đăng nhập...",
      );
      setTimeout(() => {
        window.location.href = "./login.html";
      }, 1000);
    } catch (error) {
      showAlert(alertEl, "danger", `Lỗi kết nối Backend: ${error.message}`);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Đăng ký tài khoản Phụ huynh";
    }
  });
};

const initIndexPage = async () => {
  const section = document.getElementById("authDashboard");
  if (!section) return;

  const alertEl = document.getElementById("indexAlert");
  const token = getToken();

  const renderUser = (user) => {
    document.getElementById("infoUserId").textContent = user?.userId ?? "-";
    document.getElementById("infoUsername").textContent = user?.username ?? "-";
    document.getElementById("infoFullName").textContent = user?.fullName ?? "-";
    document.getElementById("infoRoles").textContent = Array.isArray(user?.roles)
      ? user.roles.join(", ")
      : "-";

    const portalLinksEl = document.getElementById("portalLinks");
    portalLinksEl.innerHTML = "";
    if (user && !user.mustChangePassword) {
      if (user.roles?.includes("MANAGER") || user.roles?.includes("STAFF")) {
        const a = document.createElement("a");
        a.href = "./manager/dashboard.html";
        a.className = "btn btn-primary btn-sm me-2";
        a.textContent = "Vào Dashboard Quản lý";
        portalLinksEl.appendChild(a);
      }
      if (user.roles?.includes("PARENT")) {
        const a = document.createElement("a");
        a.href = "./parent/dashboard.html";
        a.className = "btn btn-success btn-sm me-2";
        a.textContent = "Vào Dashboard Phụ huynh";
        portalLinksEl.appendChild(a);
      }
    }

    const changePwCard = document.getElementById("changePasswordCard");
    if (changePwCard) {
      changePwCard.classList.toggle("d-none", !user);
    }
  };

  if (!token) {
    showAlert(alertEl, "warning", "Bạn chưa đăng nhập. Vui lòng đăng nhập.");
    renderUser(null);
  } else {
    try {
      const res = await apiRequest("/api/auth/me", { method: "GET", auth: true });
      if (!res.ok) {
        clearAuth();
        showAlert(
          alertEl,
          "danger",
          res.data?.message || "Phiên đăng nhập đã hết hạn.",
        );
        renderUser(null);
      } else {
        const user = res.data.user;
        saveAuth(token, user);
        renderUser(user);
        if (user.mustChangePassword) {
          showAlert(
            alertEl,
            "warning",
            "Bạn cần đổi mật khẩu lần đầu trước khi sử dụng hệ thống.",
          );
        } else {
          showAlert(alertEl, "success", "Phiên đăng nhập hợp lệ.");
        }
      }
    } catch (error) {
      showAlert(alertEl, "danger", `Lỗi kết nối Backend: ${error.message}`);
    }
  }

  document.getElementById("logoutBtn")?.addEventListener("click", () => {
    logoutAndRedirect("./login.html");
  });

  const changePwForm = document.getElementById("changePasswordForm");
  changePwForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const currentPassword = document.getElementById("currentPassword").value;
    const newPassword = document.getElementById("newPassword").value;

    try {
      const res = await apiRequest("/api/auth/change-password", {
        method: "PATCH",
        body: { currentPassword, newPassword },
        auth: true,
      });

      if (!res.ok) {
        showAlert(alertEl, "danger", res.data?.message || "Đổi mật khẩu thất bại");
        return;
      }

      clearAuth();
      showAlert(
        alertEl,
        "success",
        "Đổi mật khẩu thành công! Vui lòng đăng nhập lại với mật khẩu mới.",
      );
      setTimeout(() => {
        window.location.href = "./login.html";
      }, 1000);
    } catch (error) {
      showAlert(alertEl, "danger", `Lỗi kết nối Backend: ${error.message}`);
    }
  });
};

document.addEventListener("DOMContentLoaded", () => {
  initLoginPage();
  initRegisterPage();
  initIndexPage();
});
