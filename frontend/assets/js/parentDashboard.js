import { apiRequest } from "./api.js";
import { getSavedUser, requireAuth, logoutAndRedirect } from "./auth.js";

const showAlert = (type, message, showRetry = false) => {
  const el = document.getElementById("dashAlert");
  const msgEl = document.getElementById("dashAlertMessage");
  const retryBtn = document.getElementById("retryBtn");
  el.className = `alert alert-${type} d-flex justify-content-between align-items-center`;
  if (msgEl) {
    msgEl.textContent = message;
  } else {
    el.textContent = message;
  }
  if (retryBtn) {
    retryBtn.classList.toggle("d-none", !showRetry);
  }
  el.classList.remove("d-none");
};

const hideAlert = () => {
  const el = document.getElementById("dashAlert");
  if (el) el.classList.add("d-none");
};

const renderRows = (tbody, rows, emptyColSpan, emptyText, mapper) => {
  tbody.innerHTML = "";
  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = emptyColSpan;
    td.className = "text-center text-muted py-4";
    td.textContent = emptyText;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }
  for (const row of rows) {
    const tr = document.createElement("tr");
    for (const val of mapper(row)) {
      const td = document.createElement("td");
      td.textContent = val ?? "-";
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
};

const loadParentDashboard = async () => {
  const loadingEl = document.getElementById("dashLoading");
  const contentEl = document.getElementById("dashContent");

  hideAlert();
  loadingEl.classList.remove("d-none");
  contentEl.classList.add("d-none");

  try {
    const res = await apiRequest("/api/dashboard/parent", {
      method: "GET",
      auth: true,
    });

    if (!res.ok) {
      showAlert(
        "danger",
        res.data?.message || `Không thể tải dashboard phụ huynh (HTTP ${res.status}).`,
        true,
      );
      return;
    }

    const data = res.data?.data || {};
    document.getElementById("statStudents").textContent = data.totalStudents ?? 0;
    document.getElementById("statClasses").textContent = data.totalClasses ?? 0;

    renderRows(
      document.getElementById("parentStudentsBody"),
      data.students || [],
      7,
      "Chưa có học sinh nào. Hãy thêm học sinh trong mục Quản lý học sinh.",
      (s) => [
        s.student_id,
        s.full_name,
        s.school_name || "-",
        s.grade_level || "-",
        s.general_level,
        s.relationship,
        s.status,
      ],
    );

    renderRows(
      document.getElementById("parentClassesBody"),
      data.classes || [],
      5,
      "Hiện chưa có lớp học nào đang hoạt động.",
      (c) => [
        c.class_name,
        c.student_name,
        c.subject_name,
        c.tutor_name,
        c.class_status,
      ],
    );

    contentEl.classList.remove("d-none");
  } catch (error) {
    showAlert("danger", `Lỗi kết nối Backend: ${error.message}`, true);
  } finally {
    loadingEl.classList.add("d-none");
  }
};

const initPage = async () => {
  const loadingEl = document.getElementById("dashLoading");
  const contentEl = document.getElementById("dashContent");
  const savedUser = getSavedUser();

  loadingEl.classList.remove("d-none");
  contentEl.classList.add("d-none");
  if (savedUser) {
    document.getElementById("headerUserName").textContent =
      savedUser.fullName || savedUser.username || "-";
    document.getElementById("headerUserRoles").textContent = (
      savedUser.roles || []
    ).join(", ");
  }

  try {
    const auth = await requireAuth(["PARENT"], "../login.html");
    if (!auth) return;

    document.getElementById("headerUserName").textContent =
      auth.user.fullName || auth.user.username || "-";
    document.getElementById("headerUserRoles").textContent = (
      auth.user.roles || []
    ).join(", ");

    if (auth.forbidden) {
      loadingEl.classList.add("d-none");
      showAlert("danger", "Trang này chỉ dành cho tài khoản Phụ huynh (PARENT).");
      return;
    }

    await loadParentDashboard();
  } catch (error) {
    loadingEl.classList.add("d-none");
    showAlert("danger", `Lỗi xác thực hoặc kết nối Backend: ${error.message}`, true);
  }
};

const startPage = () => {
  document.getElementById("logoutBtn").addEventListener("click", () => {
    logoutAndRedirect("../login.html");
  });
  document.getElementById("retryBtn")?.addEventListener("click", initPage);

  initPage();
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startPage, { once: true });
} else {
  startPage();
}
