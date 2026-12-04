import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, formatDateTime, renderStatusBadge } from '../../core/formatters.js';
import { confirmAction, renderState, runButtonAction, setButtonLoading, showToast } from '../../core/ui.js';
import { adminService } from '../../services/admin.service.js';

const user = await requireAuth(['admin']);
if (user) {
  initDashboardLayout({ role: 'admin', activeKey: 'users', pageTitle: 'Quản lý tài khoản' });
  initUsersPage();
}

function initUsersPage() {
  const host = document.getElementById('usersTableHost');
  const filterForm = document.getElementById('usersFilterForm');
  const kwEl = document.getElementById('userKeyword');
  const roleEl = document.getElementById('userRole');
  const statusEl = document.getElementById('userStatus');

  async function loadUsers() {
    renderState(host, { type: 'loading', title: 'Đang tải danh sách tài khoản...' });
    try {
      const res = await adminService.getUsers({
        keyword: kwEl.value,
        role: roleEl.value,
        status: statusEl.value,
      });
      const list = res.data || [];
      if (!list.length) {
        renderState(host, { type: 'empty', title: 'Không có tài khoản phù hợp' });
        return;
      }

      host.innerHTML = `
        <div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang">
          <table class="table table-hover align-middle small">
            <thead class="table-light">
              <tr>
                <th>ID</th>
                <th>Họ tên</th>
                <th>Email &amp; SĐT</th>
                <th>Vai trò</th>
                <th>Trạng thái</th>
                <th>Đăng nhập gần nhất</th>
                <th class="text-end">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              ${list
                .map(
                  (u) => `
                  <tr>
                    <td>#${u.id}</td>
                    <td class="fw-semibold">${escapeHtml(u.full_name)}</td>
                    <td>
                      <div>${escapeHtml(u.email)}</div>
                      <div class="text-secondary">${escapeHtml(u.phone || '—')}</div>
                    </td>
                    <td>${renderStatusBadge('role', u.role)}</td>
                    <td>${renderStatusBadge('user', u.status)}</td>
                    <td>${formatDateTime(u.last_login_at)}</td>
                    <td class="text-end">
                      ${
                        u.role === 'admin'
                          ? '<span class="text-secondary">Mặc định</span>'
                          : `<button type="button" class="btn btn-sm ${u.status === 'locked' ? 'btn-outline-success' : 'btn-outline-danger'}" data-toggle-id="${u.id}" data-name="${escapeHtml(u.full_name)}" data-locked="${u.status === 'locked'}">
                               ${u.status === 'locked' ? 'Mở khóa' : 'Khóa'}
                             </button>
                             ${u.must_change_password ? '<span class="small text-secondary ms-1">Chờ đổi mật khẩu</span>' : `<button type="button" class="btn btn-outline-secondary btn-sm" data-require-password="${u.id}">Yêu cầu đổi mật khẩu</button>`}`
                      }
                    </td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;

      host.querySelectorAll('[data-toggle-id]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const isLocked = btn.dataset.locked === 'true';
          const ok = await confirmAction({
            title: isLocked ? 'Mở khóa tài khoản?' : 'Khóa tài khoản?',
            message: `Xác nhận ${isLocked ? 'mở khóa' : 'khóa'} tài khoản ${btn.dataset.name}?`,
            confirmVariant: isLocked ? 'success' : 'danger',
          });
          if (!ok) return;
          try {
            await adminService.toggleUserLock(list.find((row) => row.id === btn.dataset.toggleId));
            showToast('Đã cập nhật trạng thái tài khoản.', 'success');
            loadUsers();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
      host.querySelectorAll('[data-require-password]').forEach((button) => {
        button.addEventListener('click', () => runButtonAction(button, async () => {
          const account = list.find((row) => row.id === button.dataset.requirePassword);
          await adminService.requirePasswordChange(account);
          showToast('Đã yêu cầu đổi mật khẩu.', 'success');
          await loadUsers();
        }));
      });
    } catch (err) {
      renderState(host, { type: 'error', title: 'Lỗi tải tài khoản', message: err.message, onRetry: loadUsers });
    }
  }

  const createForm = document.getElementById('createUserForm');
  createForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = createForm.querySelector('button[type="submit"]');
    if (button.disabled) return;
    const payload = Object.fromEntries(new FormData(createForm));
    setButtonLoading(button, true);
    try {
      await adminService.createAccount(payload);
      createForm.reset();
      showToast('Đã tạo tài khoản.', 'success');
      await loadUsers();
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setButtonLoading(button, false);
    }
  });

  filterForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    loadUsers();
  });
  [roleEl, statusEl].forEach((el) => el?.addEventListener('change', loadUsers));
  loadUsers();
}
