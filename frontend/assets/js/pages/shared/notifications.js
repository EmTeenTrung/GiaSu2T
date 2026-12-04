import { getBasePath, requireAuth } from '../../core/auth-guard.js';
import { escapeHtml, formatDateTime } from '../../core/formatters.js';
import { initDashboardLayout } from '../../core/layout.js';
import { dashboardPageSignal } from '../../core/dashboard-navigation.js';
import { renderState, setButtonLoading, showToast } from '../../core/ui.js';
import { renderPagination } from '../../components/pagination.js';
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from '../../services/shared.service.js';

const TYPE_META = {
  match: { label: 'Ghép gia sư', icon: 'fa-handshake', badge: 'bg-primary' },
  class: { label: 'Lớp học', icon: 'fa-chalkboard-user', badge: 'bg-info text-dark' },
  session: { label: 'Buổi học', icon: 'fa-calendar-check', badge: 'bg-success' },
  report: { label: 'Báo cáo', icon: 'fa-file-lines', badge: 'bg-secondary' },
  change_request: { label: 'Đổi lịch/GS', icon: 'fa-arrows-rotate', badge: 'bg-warning text-dark' },
  invoice: { label: 'Hóa đơn', icon: 'fa-file-invoice-dollar', badge: 'bg-danger' },
  payroll: { label: 'Bảng lương', icon: 'fa-wallet', badge: 'bg-success' },
  review: { label: 'Đánh giá', icon: 'fa-star', badge: 'bg-warning text-dark' },
  lead: { label: 'Lead tư vấn', icon: 'fa-phone-volume', badge: 'bg-info text-dark' },
  system: { label: 'Hệ thống', icon: 'fa-circle-info', badge: 'bg-dark' }
};

const PAGE_SIZE = 8;

const state = {
  onlyUnread: false,
  type: 'all',
  page: 1,
  items: []
};

function buildSafeTargetUrl(rawLink) {
  if (!rawLink) return '';
  const trimmed = String(rawLink).trim();
  if (/^javascript:/i.test(trimmed)) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `${getBasePath()}${trimmed.replace(/^\/+/, '')}`;
}

async function init() {
  const sessionUser = await requireAuth(['admin', 'tutor', 'parent']);
  if (!sessionUser) return;

  await initDashboardLayout({
    activeKey: 'notifications',
    pageTitle: 'Thông báo của tôi'
  });

  const containerEl = document.getElementById('notificationsContainer');
  const paginationEl = document.getElementById('notificationsPagination');
  const countAllEl = document.getElementById('countAllNotifs');
  const countUnreadEl = document.getElementById('countUnreadNotifs');
  const markAllBtn = document.getElementById('btnMarkAllNotifs');
  const refreshBtn = document.getElementById('btnRefreshNotifs');
  const typeSelect = document.getElementById('filterNotifType');
  const filterButtons = document.querySelectorAll('[data-read-filter]');

  async function loadNotifications() {
    renderState(containerEl, {
      type: 'loading',
      title: 'Đang tải thông báo...',
      message: 'Vui lòng chờ trong giây lát.'
    });
    paginationEl.innerHTML = '';

    try {
      const res = await getMyNotifications({
        onlyUnread: state.onlyUnread,
        type: state.type
      });

      state.items = res.items || [];
      countAllEl.textContent = String(res.total || 0);
      countUnreadEl.textContent = String(res.unreadCount || 0);
      markAllBtn.disabled = Number(res.unreadCount || 0) === 0;

      renderCurrentPage();
    } catch (err) {
      renderState(containerEl, {
        type: 'error',
        title: 'Không thể tải danh sách thông báo',
        message: err.message || 'Đã xảy ra lỗi khi tải thông báo.',
        onRetry: loadNotifications
      });
    }
  }

  function renderCurrentPage() {
    if (state.items.length === 0) {
      renderState(containerEl, {
        type: 'empty',
        title: 'Chưa có thông báo',
        message: state.onlyUnread
          ? 'Bạn đã đọc hết tất cả thông báo.'
          : 'Hiện chưa có thông báo nào phù hợp bộ lọc.'
      });
      paginationEl.innerHTML = '';
      return;
    }

    const totalPages = Math.max(1, Math.ceil(state.items.length / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;

    const start = (state.page - 1) * PAGE_SIZE;
    const pageItems = state.items.slice(start, start + PAGE_SIZE);

    containerEl.innerHTML = `
      <div class="list-group list-group-flush">
        ${pageItems
          .map((item) => {
            const meta = TYPE_META[item.type] || TYPE_META.system;
            const isUnread = !Number(item.is_read);
            const targetUrl = buildSafeTargetUrl(item.link);

            return `
              <div class="list-group-item px-0 py-3 ${isUnread ? 'notification-row-unread' : ''}">
                <div class="d-flex flex-wrap justify-content-between align-items-start gap-2">
                  <div class="d-flex align-items-start gap-3">
                    <span class="badge ${meta.badge} p-2 mt-1">
                      <i class="fa-solid ${meta.icon}"></i>
                    </span>
                    <div>
                      <div class="d-flex flex-wrap align-items-center gap-2">
                        <span class="fw-semibold">${escapeHtml(item.title)}</span>
                        <span class="badge bg-light text-dark border">${escapeHtml(meta.label)}</span>
                        ${isUnread ? '<span class="badge bg-primary">Chưa đọc</span>' : ''}
                      </div>
                      <p class="mb-1 mt-1 text-secondary small">${escapeHtml(item.body)}</p>
                      <small class="text-muted">
                        <i class="fa-regular fa-clock me-1"></i>${escapeHtml(formatDateTime(item.created_at))}
                      </small>
                    </div>
                  </div>
                  <div class="d-flex align-items-center gap-2">
                    ${
                      isUnread
                        ? `<button type="button" class="btn btn-outline-primary btn-sm" data-mark-read="${item.id}">
                             <i class="fa-solid fa-check me-1"></i>Đã đọc
                           </button>`
                        : ''
                    }
                    ${
                      targetUrl
                        ? `<a href="${escapeHtml(targetUrl)}" class="btn btn-light btn-sm border" data-open-link="${item.id}" data-is-read="${Number(item.is_read) ? '1' : '0'}">
                             Mở mục liên quan <i class="fa-solid fa-arrow-up-right-from-square ms-1"></i>
                           </a>`
                        : ''
                    }
                  </div>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    renderPagination({
      container: paginationEl,
      currentPage: state.page,
      totalItems: state.items.length,
      pageSize: PAGE_SIZE,
      onPageChange: (nextPage) => {
        state.page = nextPage;
        renderCurrentPage();
      }
    });
  }

  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      filterButtons.forEach((b) => {
        b.classList.remove('btn-primary', 'active');
        b.classList.add('btn-outline-primary');
      });
      btn.classList.remove('btn-outline-primary');
      btn.classList.add('btn-primary', 'active');

      state.onlyUnread = btn.getAttribute('data-read-filter') === 'unread';
      state.page = 1;
      loadNotifications();
    });
  });

  typeSelect.addEventListener('change', () => {
    state.type = typeSelect.value;
    state.page = 1;
    loadNotifications();
  });

  refreshBtn.addEventListener('click', () => loadNotifications());

  markAllBtn.addEventListener('click', async () => {
    setButtonLoading(markAllBtn, true, 'Đang xử lý...');
    try {
      await markAllNotificationsRead();
      showToast('Đã đánh dấu tất cả thông báo là đã đọc.', 'success');
      window.dispatchEvent(new CustomEvent('giasu2t:notifications-updated'));
      await loadNotifications();
    } catch (err) {
      showToast(err.message || 'Không thể cập nhật thông báo.', 'danger');
    } finally {
      setButtonLoading(markAllBtn, false);
    }
  });

  containerEl.addEventListener('click', async (event) => {
    const readBtn = event.target.closest('button[data-mark-read]');
    if (readBtn) {
      const id = readBtn.getAttribute('data-mark-read');
      setButtonLoading(readBtn, true, '...');
      try {
        await markNotificationRead(id);
        window.dispatchEvent(new CustomEvent('giasu2t:notifications-updated'));
        await loadNotifications();
      } catch (err) {
        showToast(err.message || 'Lỗi đánh dấu đã đọc.', 'danger');
        setButtonLoading(readBtn, false);
      }
      return;
    }

    const linkEl = event.target.closest('a[data-open-link]');
    if (linkEl && linkEl.getAttribute('data-is-read') === '0') {
      const id = linkEl.getAttribute('data-open-link');
      try {
        await markNotificationRead(id);
      } catch {
        // Không chặn điều hướng nếu lỗi phụ
      }
    }
  });

  window.addEventListener('giasu2t:notifications-updated', loadNotifications, { signal: dashboardPageSignal() });

  await loadNotifications();
}

await init();
