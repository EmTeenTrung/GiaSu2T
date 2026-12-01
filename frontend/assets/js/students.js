import { apiRequest } from "./api.js";
import { requireAuth, logoutAndRedirect } from "./auth.js";

let currentUser = null;
let isManagerOrStaff = false;
let editingStudentId = null;
let selectedDetailStudentId = null;
let cachedSubjects = [];

const formatDateInput = (value) => {
  if (!value) return "";
  const str = String(value);
  return str.length >= 10 ? str.slice(0, 10) : "";
};

const showAlert = (type, message) => {
  const el = document.getElementById("pageAlert");
  el.className = `alert alert-${type}`;
  el.textContent = message;
  el.classList.remove("d-none");
};

const setLoading = (loading) => {
  const el = document.getElementById("listLoading");
  if (el) el.classList.toggle("d-none", !loading);
};

const loadParentOptions = async () => {
  if (!isManagerOrStaff) return;
  const select = document.getElementById("parentId");
  if (!select) return;

  const res = await apiRequest("/api/parents", { method: "GET", auth: true });
  select.innerHTML = '<option value="">-- Chọn phụ huynh --</option>';

  if (res.ok && Array.isArray(res.data?.data)) {
    for (const p of res.data.data) {
      const opt = document.createElement("option");
      opt.value = p.parent_id;
      opt.textContent = `${p.full_name} (${p.username})`;
      select.appendChild(opt);
    }
  }
};

const loadSubjects = async () => {
  const select = document.getElementById("spSubjectId");
  if (!select) return;

  const res = await apiRequest("/api/subjects", { method: "GET", auth: true });
  select.innerHTML = '<option value="">-- Chọn môn học --</option>';

  if (res.ok && Array.isArray(res.data?.data)) {
    cachedSubjects = res.data.data;
    for (const sub of cachedSubjects) {
      const opt = document.createElement("option");
      opt.value = sub.subjectId;
      opt.textContent = sub.subjectName;
      select.appendChild(opt);
    }
  }
};

const renderStudentList = (students) => {
  const totalEl = document.getElementById("studentTotal");
  const tbody = document.getElementById("studentTableBody");

  totalEl.textContent = students.length;
  tbody.innerHTML = "";

  if (!students.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 8;
    td.className = "text-center text-muted py-4";
    td.textContent = "Chưa có học sinh nào.";
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const s of students) {
    const tr = document.createElement("tr");
    const cells = [
      s.student_id,
      s.full_name,
      s.grade_level || "-",
      s.school_name || "-",
      s.general_level,
      s.parent_name ? `${s.parent_name} (${s.relationship || "-"})` : "-",
      s.status,
    ];

    for (const val of cells) {
      const td = document.createElement("td");
      td.textContent = val;
      tr.appendChild(td);
    }

    const actionTd = document.createElement("td");
    actionTd.className = "text-nowrap";

    const viewBtn = document.createElement("button");
    viewBtn.type = "button";
    viewBtn.className = "btn btn-outline-info btn-sm me-1";
    viewBtn.textContent = "Chi tiết";
    viewBtn.addEventListener("click", () => handleViewDetail(s.student_id));

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-outline-warning btn-sm me-1";
    editBtn.textContent = "Sửa";
    editBtn.addEventListener("click", () => handleSelectForEdit(s.student_id));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-outline-danger btn-sm";
    delBtn.textContent = "Xóa";
    delBtn.addEventListener("click", () =>
      handleDeleteStudent(s.student_id, s.full_name),
    );

    actionTd.append(viewBtn, editBtn, delBtn);
    tr.appendChild(actionTd);
    tbody.appendChild(tr);
  }
};

const loadStudents = async () => {
  setLoading(true);
  try {
    const res = await apiRequest("/api/students", { method: "GET", auth: true });
    if (!res.ok) {
      showAlert(
        "danger",
        res.data?.message || `Không thể tải danh sách (HTTP ${res.status})`,
      );
      return;
    }
    renderStudentList(res.data?.data || []);
  } catch (error) {
    showAlert("danger", `Lỗi kết nối Backend: ${error.message}`);
  } finally {
    setLoading(false);
  }
};

const renderSubjectProfiles = (profiles) => {
  const tbody = document.getElementById("subjectProfilesBody");
  tbody.innerHTML = "";

  if (!profiles.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 5;
    td.className = "text-center text-muted py-3";
    td.textContent = "Chưa có hồ sơ trình độ môn học nào.";
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const p of profiles) {
    const tr = document.createElement("tr");
    for (const val of [
      p.subject_name,
      p.current_level || "-",
      p.target_level || "-",
      p.notes || "-",
    ]) {
      const td = document.createElement("td");
      td.textContent = val;
      tr.appendChild(td);
    }

    const tdAction = document.createElement("td");
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-outline-danger btn-sm";
    delBtn.textContent = "Xóa";
    delBtn.addEventListener("click", () =>
      handleDeleteSubjectProfile(selectedDetailStudentId, p.subject_id, p.subject_name),
    );
    tdAction.appendChild(delBtn);
    tr.appendChild(tdAction);
    tbody.appendChild(tr);
  }
};

const handleViewDetail = async (studentId) => {
  const detailCard = document.getElementById("detailCard");
  try {
    const res = await apiRequest(`/api/students/${studentId}`, {
      method: "GET",
      auth: true,
    });

    if (!res.ok) {
      showAlert("danger", res.data?.message || "Không tìm thấy học sinh.");
      return;
    }

    const s = res.data.data;
    selectedDetailStudentId = s.student_id;

    document.getElementById("detailId").textContent = s.student_id;
    document.getElementById("detailFullName").textContent = s.full_name;
    document.getElementById("detailDob").textContent =
      formatDateInput(s.date_of_birth) || "-";
    document.getElementById("detailGender").textContent = s.gender;
    document.getElementById("detailSchool").textContent = s.school_name || "-";
    document.getElementById("detailGrade").textContent = s.grade_level || "-";
    document.getElementById("detailGeneralLevel").textContent = s.general_level;
    document.getElementById("detailGuardian").textContent = s.parent_name
      ? `${s.parent_name} (${s.relationship || "-"})`
      : "-";
    document.getElementById("detailStatus").textContent = s.status;
    document.getElementById("detailGoals").textContent = s.learning_goals || "-";
    document.getElementById("detailNotes").textContent = s.notes || "-";

    renderSubjectProfiles(s.subjectProfiles || []);
    detailCard.classList.remove("d-none");
    detailCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch (error) {
    showAlert("danger", `Lỗi kết nối Backend: ${error.message}`);
  }
};

const setFormMode = (student = null) => {
  const form = document.getElementById("studentForm");
  const titleEl = document.getElementById("formTitle");
  const submitBtn = document.getElementById("submitBtn");
  const cancelBtn = document.getElementById("cancelEditBtn");
  const parentGroup = document.getElementById("parentSelectGroup");
  const parentSelect = document.getElementById("parentId");

  form.classList.remove("was-validated");

  if (!student) {
    editingStudentId = null;
    titleEl.textContent = "Thêm học sinh mới";
    submitBtn.textContent = "Thêm học sinh";
    cancelBtn.classList.add("d-none");
    form.reset();
    document.getElementById("gender").value = "NOT_SPECIFIED";
    document.getElementById("generalLevel").value = "NOT_ASSESSED";
    document.getElementById("relationship").value = "GUARDIAN";
    document.getElementById("status").value = "ACTIVE";
    if (parentGroup && isManagerOrStaff) {
      parentGroup.classList.remove("d-none");
      parentSelect.required = true;
    }
    return;
  }

  editingStudentId = student.student_id;
  titleEl.textContent = `Cập nhật học sinh #${student.student_id}`;
  submitBtn.textContent = "Lưu cập nhật";
  cancelBtn.classList.remove("d-none");

  if (parentGroup) {
    parentGroup.classList.add("d-none");
    parentSelect.required = false;
  }

  document.getElementById("fullName").value = student.full_name || "";
  document.getElementById("dateOfBirth").value = formatDateInput(
    student.date_of_birth,
  );
  document.getElementById("gender").value = student.gender || "NOT_SPECIFIED";
  document.getElementById("schoolName").value = student.school_name || "";
  document.getElementById("gradeLevel").value = student.grade_level || "";
  document.getElementById("generalLevel").value =
    student.general_level || "NOT_ASSESSED";
  document.getElementById("relationship").value =
    student.relationship || "GUARDIAN";
  document.getElementById("status").value = student.status || "ACTIVE";
  document.getElementById("learningGoals").value = student.learning_goals || "";
  document.getElementById("notes").value = student.notes || "";
};

const handleSelectForEdit = async (studentId) => {
  try {
    const res = await apiRequest(`/api/students/${studentId}`, {
      method: "GET",
      auth: true,
    });
    if (!res.ok) {
      showAlert("danger", res.data?.message || "Không thể tải thông tin học sinh.");
      return;
    }
    setFormMode(res.data.data);
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (error) {
    showAlert("danger", `Lỗi kết nối Backend: ${error.message}`);
  }
};

const handleDeleteStudent = async (studentId, fullName) => {
  if (
    !window.confirm(
      `Bạn có chắc muốn xóa học sinh "${fullName}" (ID: ${studentId}) không?`,
    )
  ) {
    return;
  }

  try {
    const res = await apiRequest(`/api/students/${studentId}`, {
      method: "DELETE",
      auth: true,
    });

    if (!res.ok) {
      showAlert(
        "danger",
        res.data?.message || `Không thể xóa học sinh (HTTP ${res.status})`,
      );
      return;
    }

    showAlert("success", res.data?.message || "Xóa học sinh thành công.");
    if (editingStudentId === studentId) setFormMode(null);
    if (selectedDetailStudentId === studentId) {
      selectedDetailStudentId = null;
      document.getElementById("detailCard").classList.add("d-none");
    }
    await loadStudents();
  } catch (error) {
    showAlert("danger", `Lỗi kết nối Backend: ${error.message}`);
  }
};

const handleFormSubmit = async (event) => {
  event.preventDefault();
  const form = event.currentTarget;

  if (!form.checkValidity()) {
    form.classList.add("was-validated");
    return;
  }

  const submitBtn = document.getElementById("submitBtn");
  submitBtn.disabled = true;

  const payload = {
    fullName: document.getElementById("fullName").value.trim(),
    dateOfBirth: document.getElementById("dateOfBirth").value || null,
    gender: document.getElementById("gender").value,
    schoolName: document.getElementById("schoolName").value.trim() || null,
    gradeLevel: document.getElementById("gradeLevel").value.trim() || null,
    generalLevel: document.getElementById("generalLevel").value,
    relationship: document.getElementById("relationship").value,
    status: document.getElementById("status").value,
    learningGoals:
      document.getElementById("learningGoals").value.trim() || null,
    notes: document.getElementById("notes").value.trim() || null,
  };

  if (!editingStudentId && isManagerOrStaff) {
    payload.parentId = Number(document.getElementById("parentId").value);
  }

  try {
    const isEdit = editingStudentId !== null;
    const path = isEdit ? `/api/students/${editingStudentId}` : "/api/students";
    const method = isEdit ? "PUT" : "POST";

    const res = await apiRequest(path, { method, body: payload, auth: true });
    if (!res.ok) {
      showAlert(
        "danger",
        res.data?.message || `Thao tác thất bại (HTTP ${res.status})`,
      );
      return;
    }

    showAlert(
      "success",
      res.data?.message ||
        (isEdit ? "Cập nhật học sinh thành công." : "Thêm học sinh thành công."),
    );
    setFormMode(null);
    await loadStudents();
  } catch (error) {
    showAlert("danger", `Lỗi kết nối Backend: ${error.message}`);
  } finally {
    submitBtn.disabled = false;
  }
};

const handleSubjectProfileSubmit = async (event) => {
  event.preventDefault();
  if (!selectedDetailStudentId) return;

  const form = event.currentTarget;
  if (!form.checkValidity()) {
    form.classList.add("was-validated");
    return;
  }

  const payload = {
    subjectId: Number(document.getElementById("spSubjectId").value),
    currentLevel: document.getElementById("spCurrentLevel").value.trim() || null,
    targetLevel: document.getElementById("spTargetLevel").value.trim() || null,
    notes: document.getElementById("spNotes").value.trim() || null,
  };

  try {
    const res = await apiRequest(
      `/api/students/${selectedDetailStudentId}/subject-profiles`,
      { method: "PUT", body: payload, auth: true },
    );

    if (!res.ok) {
      showAlert("danger", res.data?.message || "Không thể lưu trình độ môn học.");
      return;
    }

    showAlert("success", "Lưu trình độ học tập theo môn thành công.");
    form.reset();
    form.classList.remove("was-validated");
    await handleViewDetail(selectedDetailStudentId);
  } catch (error) {
    showAlert("danger", `Lỗi kết nối Backend: ${error.message}`);
  }
};

const handleDeleteSubjectProfile = async (studentId, subjectId, subjectName) => {
  if (!window.confirm(`Xóa hồ sơ môn "${subjectName}" của học sinh này?`)) {
    return;
  }

  try {
    const res = await apiRequest(
      `/api/students/${studentId}/subject-profiles/${subjectId}`,
      { method: "DELETE", auth: true },
    );

    if (!res.ok) {
      showAlert("danger", res.data?.message || "Không thể xóa hồ sơ môn học.");
      return;
    }

    showAlert("success", "Xóa hồ sơ môn học thành công.");
    await handleViewDetail(studentId);
  } catch (error) {
    showAlert("danger", `Lỗi kết nối Backend: ${error.message}`);
  }
};

document.addEventListener("DOMContentLoaded", async () => {
  document.getElementById("logoutBtn").addEventListener("click", () => {
    logoutAndRedirect("../login.html");
  });

  const expectedRole = document.body.dataset.portalRole;
  const allowedRoles =
    expectedRole === "PARENT" ? ["PARENT"] : ["MANAGER", "STAFF"];

  const auth = await requireAuth(allowedRoles, "../login.html");
  if (!auth) return;

  currentUser = auth.user;
  isManagerOrStaff =
    currentUser.roles.includes("MANAGER") || currentUser.roles.includes("STAFF");

  document.getElementById("headerUserName").textContent = currentUser.fullName;
  document.getElementById("headerUserRoles").textContent =
    currentUser.roles.join(", ");

  if (auth.forbidden) {
    document.getElementById("studentsWorkspace").classList.add("d-none");
    showAlert("danger", "Bạn không có quyền truy cập trang này.");
    return;
  }

  const parentGroup = document.getElementById("parentSelectGroup");
  const parentSelect = document.getElementById("parentId");
  if (parentGroup && parentSelect) {
    if (isManagerOrStaff) {
      parentGroup.classList.remove("d-none");
      parentSelect.required = true;
    } else {
      parentGroup.classList.add("d-none");
      parentSelect.required = false;
    }
  }

  document
    .getElementById("studentForm")
    .addEventListener("submit", handleFormSubmit);
  document
    .getElementById("cancelEditBtn")
    .addEventListener("click", () => setFormMode(null));
  document
    .getElementById("reloadBtn")
    .addEventListener("click", loadStudents);
  document
    .getElementById("subjectProfileForm")
    .addEventListener("submit", handleSubjectProfileSubmit);

  await Promise.all([loadParentOptions(), loadSubjects(), loadStudents()]);
});
