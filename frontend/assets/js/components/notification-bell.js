import { getBasePath } from '../core/auth-guard.js';
import { escapeHtml, formatDateTime } from '../core/formatters.js';
import { showToast } from '../core/ui.js';
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from '../services/shared.service.js';

function resolveSafeLink(rawLink) {
  if (!rawLink) return '';
  const trimmed = String(rawLink).trim();
  if (/^javascript:/i.test(trimmed)) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const clean = trimmed.replace(/^\/+/, '');
  return `${getBasePath()}${clean}`;
}

export async function initNotificationBell(container) {
  if (!container) return;

  const basePath = getBasePath();
  container.innerHTML = `
    <div class="dropdown notification-bell-wrap">
      <button
        type="button"
        class="btn btn-light btn-sm position-relative border notification-bell-btn"
        data-bs-toggle="dropdown"
        data-bs-auto-close="outside"
        aria-expanded="false"
        aria-label="Thông báo"
      >
        <i class="fa-regular fa-bell"></i>
        <span class="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger d-none" id="notifBellBadge">0</span>
      </button>
      <div class="dropdown-menu dropdown-menu-end shadow-sm p-0 notification-bell-dropdown">
        <div class="d-flex align-items-center justify-content-between px-3 py-2 border-bottom bg-light">
          <span class="fw-semibold small">Thông báo mới</span>
          <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none" id="notifBellMarkAllBtn">
            Đọc tất cả
          </button>
        </div>
        <div id="notifBellList" class="notification-bell-list">
          <div class="p-3 text-center text-muted small">Đang tải...</div>
        </div>
        <div class="border-top text-center py-2 bg-light">
          <a href="${basePath}pages/shared/notifications.html" class="small fw-semibold text-decoration-none">
            Xem tất cả thông báo <i class="fa-solid fa-arrow-right ms-1"></i>
          </a>
        </div>
      </div>
    </div>
  `;

  const badgeEl = container.querySelector('#notifBellBadge');
  const listEl = container.querySelector('#notifBellList');
  const markAllBtn = container.querySelector('#notifBellMarkAllBtn');

  async function refreshBell() {
    try {
      const { items, unreadCount } = await getMyNotifications({ onlyUnread: false });

      if (unreadCount > 0) {
        badgeEl.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
        badgeEl.classList.remove('d-none');
      } else {
        badgeEl.classList.add('d-none');
      }

      markAllBtn.disabled = unreadCount === 0;

      const topItems = (items || []).slice(0, 5);
      if (topItems.length === 0) {
        listEl.innerHTML = `
          <div class="p-3 text-center text-muted small">
            <i class="fa-regular fa-bell-slash d-block fs-5 mb-1"></i>
            Chưa có thông báo nào.
          </div>
        `;
        return;
      }

      listEl.innerHTML = topItems
        .map((item) => {
          const isUnread = !Number(item.is_read);
          return `
            <button
              type="button"
              class="dropdown-item text-wrap py-2 px-3 border-bottom notification-bell-item ${isUnread ? 'notification-item-unread' : ''}"
              data-notif-id="${item.id}"
              data-notif-read="${Number(item.is_read) ? '1' : '0'}"
              data-notif-link="${escapeHtml(item.link || '')}"
            >
              <div class="d-flex justify-content-between align-items-start gap-2">
                <div class="fw-semibold small">${escapeHtml(item.title)}</div>
                ${isUnread ? '<span class="badge bg-primary rounded-pill">Mới</span>' : ''}
              </div>
              <div class="text-muted small text-truncate-2 mt-1">${escapeHtml(item.body)}</div>
              <div class="text-muted mt-1 notification-bell-time">${escapeHtml(formatDateTime(item.created_at))}</div>
            </button>
          `;
        })
        .join('');
    } catch {
      listEl.innerHTML = '<div class="p-3 text-center text-danger small">Không tải được thông báo.</div>';
    }
  }

  listEl.addEventListener('click', async (event) => {
    const itemBtn = event.target.closest('[data-notif-id]');
    if (!itemBtn) return;

    const notifId = itemBtn.getAttribute('data-notif-id');
    const isRead = itemBtn.getAttribute('data-notif-read') === '1';
    const rawLink = itemBtn.getAttribute('data-notif-link');

    try {
      if (!isRead) {
        await markNotificationRead(notifId);
        window.dispatchEvent(new CustomEvent('giasu2t:notifications-updated'));
      }
      const targetUrl = resolveSafeLink(rawLink);
      if (targetUrl) {
        window.location.href = targetUrl;
      } else {
        await refreshBell();
      }
    } catch (err) {
      showToast(err.message || 'Không thể cập nhật thông báo.', 'danger');
    }
  });

  markAllBtn.addEventListener('click', async () => {
    try {
      await markAllNotificationsRead();
      showToast('Đã đánh dấu tất cả thông báo là đã đọc.', 'success');
      window.dispatchEvent(new CustomEvent('giasu2t:notifications-updated'));
    } catch (err) {
      showToast(err.message || 'Thao tác thất bại.', 'danger');
    }
  });

  if (!window.__giasu2tBellListenerAdded) {
    window.addEventListener('giasu2t:notifications-updated', () => {
      const currentList = document.querySelector('#notifBellList');
      if (currentList) {
        refreshBell();
      }
    });
    window.__giasu2tBellListenerAdded = true;
  }

  await refreshBell();
}
