import { getBasePath, requireAuth } from '../../core/auth-guard.js';
import { escapeHtml, formatDate, renderStatusBadge } from '../../core/formatters.js';
import { initDashboardLayout } from '../../core/layout.js';
import { renderState, setButtonLoading, showToast } from '../../core/ui.js';
import { isValidPhone, validateRequired } from '../../core/validators.js';
import {
  changePassword,
  getAccountInfo,
  updateAccountProfile
} from '../../services/shared.service.js';

const ROLE_LABELS = {
  admin: 'Quản trị viên (Admin)',
  tutor: 'Gia sư',
  parent: 'Phụ huynh'
};

async function init() {
  const sessionUser = await requireAuth(['admin', 'tutor', 'parent']);
  if (!sessionUser) return;

  await initDashboardLayout({
    activeKey: 'account',
    pageTitle: 'Tài khoản & Bảo mật'
  });

  const basePath = getBasePath();
  const stateEl = document.getElementById('accountPageState');
  const contentRow = document.getElementById('accountContentRow');
  const mustChangeAlert = document.getElementById('mustChangePasswordAlert');
  const roleBadgeEl = document.getElementById('accountRoleBadge');
  const metaBoxEl = document.getElementById('accountMetaBox');
  const quickLinkEl = document.getElementById('accountRoleQuickLink');

  const emailEl = document.getElementById('accountEmail');
  const fullNameEl = document.getElementById('accountFullName');
  const phoneEl = document.getElementById('accountPhone');
  const profileForm = document.getElementById('accountProfileForm');
  const saveProfileBtn = document.getElementById('btnSaveAccountProfile');

  const passwordForm = document.getElementById('changePasswordForm');
  const changePwBtn = document.getElementById('btnChangePassword');

  async function loadAccount() {
    renderState(stateEl, {
      type: 'loading',
      title: 'Đang tải thông tin tài khoản...',
      message: 'Vui lòng chờ trong giây lát.'
    });
    contentRow.classList.add('d-none');

    try {
      const info = await getAccountInfo();
      stateEl.innerHTML = '';
      contentRow.classList.remove('d-none');

      if (!info) return;
      saveProfileBtn.disabled = info.must_change_password;
      if (info.must_change_password) {
        mustChangeAlert.classList.remove('d-none');
      } else {
        mustChangeAlert.classList.add('d-none');
      }

      roleBadgeEl.innerHTML = `<span class="badge bg-primary-subtle text-primary border">${escapeHtml(
        ROLE_LABELS[info.role] || info.role
      )}</span>`;

      let extraSummary = '';
      if (info.role === 'tutor') {
        extraSummary = `<div>Hồ sơ gia sư: ${renderStatusBadge('tutor', info.roleSummary?.tutorStatus || 'pending')}</div>`;
        quickLinkEl.href = `${basePath}pages/tutor/profile.html`;
        quickLinkEl.textContent = 'Đi tới hồ sơ chuyên môn gia sư →';
      } else if (info.role === 'parent') {
        extraSummary = `<div>Số học viên đang quản lý: <strong>${Number(
          info.roleSummary?.studentCount || 0
        )}</strong></div>`;
        quickLinkEl.href = `${basePath}pages/parent/students.html`;
        quickLinkEl.textContent = 'Quản lý danh sách học viên →';
      } else {
        quickLinkEl.href = `${basePath}pages/admin/dashboard.html`;
        quickLinkEl.textContent = 'Về tổng quan quản trị →';
      }

      metaBoxEl.innerHTML = `
        <div class="d-flex flex-wrap justify-content-between gap-2">
          <div>Trạng thái tài khoản: ${renderStatusBadge('user', info.status)}</div>
          <div>Ngày tạo: <strong>${escapeHtml(formatDate(info.created_at))}</strong></div>
        </div>
        ${extraSummary ? `<div class="mt-2">${extraSummary}</div>` : ''}
      `;

      emailEl.value = info.email || '';
      fullNameEl.value = info.full_name || '';
      phoneEl.value = info.phone || '';
    } catch (err) {
      renderState(stateEl, {
        type: 'error',
        title: 'Không tải được thông tin tài khoản',
        message: err.message || 'Vui lòng thử lại.',
        onRetry: loadAccount
      });
    }
  }

  profileForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const full_name = fullNameEl.value.trim();
    const phone = phoneEl.value.trim();

    if (!validateRequired(full_name) || full_name.length < 2) {
      showToast('Họ tên phải có ít nhất 2 ký tự.', 'warning');
      return;
    }
    if (!isValidPhone(phone)) {
      showToast('Số điện thoại không đúng định dạng VN.', 'warning');
      return;
    }

    setButtonLoading(saveProfileBtn, true, 'Đang lưu...');
    try {
      await updateAccountProfile({ full_name, phone });
      showToast('Đã cập nhật thông tin tài khoản. Tải lại trang để đồng bộ thanh tiêu đề.', 'success');
      await loadAccount();
    } catch (err) {
      showToast(err.message || 'Cập nhật thất bại.', 'danger');
    } finally {
      setButtonLoading(saveProfileBtn, false);
    }
  });

  passwordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const currentPassword = document.getElementById('currentPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmPassword').value;

    if (!validateRequired(currentPassword) || !validateRequired(newPassword) || !validateRequired(confirmPassword)) {
      showToast('Vui lòng nhập đầy đủ các trường mật khẩu.', 'warning');
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      showToast('Mật khẩu mới phải dài từ 6 đến 128 ký tự.', 'warning');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('Xác nhận mật khẩu mới không khớp.', 'warning');
      return;
    }

    setButtonLoading(changePwBtn, true, 'Đang cập nhật...');
    try {
      await changePassword({ currentPassword, newPassword, confirmPassword });
      location.replace(basePath + 'login.html?reason=password-changed');
    } catch (err) {
      showToast(err.message || 'Đổi mật khẩu thất bại.', 'danger');
    } finally {
      setButtonLoading(changePwBtn, false);
    }
  });

  document.querySelectorAll('button[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-toggle-pw');
      const input = document.getElementById(targetId);
      if (!input) return;
      const isPw = input.type === 'password';
      input.type = isPw ? 'text' : 'password';
      btn.innerHTML = isPw
        ? '<i class="fa-regular fa-eye-slash"></i>'
        : '<i class="fa-regular fa-eye"></i>';
    });
  });

  await loadAccount();
}

await init();
