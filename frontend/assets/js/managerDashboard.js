import { apiRequest } from "./api.js";
import { requireAuth, logoutAndRedirect } from "./auth.js";

const showAlert = (type, message) => {
  const el = document.getElementById("dashAlert");
  el.className = `alert alert-${type}`;
  el.textContent = message;
  el.classList.remove("d-none");
};

const loadDashboard = async () => {
  const loadingEl = document.getElementById("dashLoading");
  const contentEl = document.getElementById("dashContent");

  loadingEl.classList.remove("d-none");
  contentEl.classList.add("d-none");

  try {
    const res = await apiRequest("/api/dashboard/manager", {
      method: "GET",
      auth: true,
    });

    if (!res.ok) {
      showAlert("danger", res.data?.message || "Không thể tải dữ liệu dashboard.");
      return;
    }

    const stats = res.data?.data || {};
    document.getElementById("statParents").textContent = stats.totalParents ?? 0;
    document.getElementById("statStudents").textContent = stats.totalStudents ?? 0;
    document.getElementById("statTutors").textContent = stats.totalTutors ?? 0;
    document.getElementById("statUsers").textContent = stats.totalUsers ?? 0;

    contentEl.classList.remove("d-none");
  } catch (error) {
    showAlert("danger", `Lỗi kết nối Backend: ${error.message}`);
  } finally {
    loadingEl.classList.add("d-none");
  }
};

document.addEventListener("DOMContentLoaded", async () => {
  document.getElementById("logoutBtn").addEventListener("click", () => {
    logoutAndRedirect("../login.html");
  });

  try {
    const auth = await requireAuth(["MANAGER", "STAFF"], "../login.html");
    if (!auth) return;

    document.getElementById("headerUserName").textContent =
      auth.user.fullName || auth.user.username || "-";
    document.getElementById("headerUserRoles").textContent = (
      auth.user.roles || []
    ).join(", ");

    if (auth.forbidden) {
      document.getElementById("dashLoading").classList.add("d-none");
      showAlert(
        "danger",
        "Bạn không có quyền truy cập Dashboard Quản lý (yêu cầu MANAGER hoặc STAFF).",
      );
      return;
    }

    document.getElementById("refreshBtn").addEventListener("click", loadDashboard);
    await loadDashboard();
  } catch (error) {
    document.getElementById("dashLoading").classList.add("d-none");
    showAlert("danger", `Lỗi xác thực hoặc kết nối Backend: ${error.message}`);
  }
});
