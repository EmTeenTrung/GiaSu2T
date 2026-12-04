import { initChatbotWidget } from '../components/chatbot.js';
import { initNotificationBell } from '../components/notification-bell.js';
import { authService } from '../services/auth.service.js';
import { getBasePath } from './auth-guard.js';
import { escapeHtml } from './formatters.js';
import { showToast } from './ui.js';
import { initDashboardNavigation } from './dashboard-navigation.js';

const ROLE_LABELS = {
  admin: 'Quản trị viên',
  tutor: 'Gia sư',
  parent: 'Phụ huynh'
};

const MENU_BY_ROLE = {
  admin: [
    { key: 'dashboard', label: 'Tổng quan', icon: 'fa-solid fa-gauge-high', href: 'pages/admin/dashboard.html', ready: true },
    { key: 'users', label: 'Người dùng', icon: 'fa-solid fa-users-gear', href: 'pages/admin/users.html', ready: true },
    { key: 'tutors', label: 'Gia sư', icon: 'fa-solid fa-user-graduate', href: 'pages/admin/tutors.html', ready: true },
    { key: 'students-parents', label: 'Học viên & PH', icon: 'fa-solid fa-children', href: 'pages/admin/students-parents.html', ready: true },
    { key: 'catalogs', label: 'Danh mục & Học phí', icon: 'fa-solid fa-layer-group', href: 'pages/admin/catalogs.html', ready: true },
    { key: 'leads', label: 'Khách tư vấn (Leads)', icon: 'fa-solid fa-phone-volume', href: 'pages/admin/leads.html', ready: true },
    { key: 'matching', label: 'Ghép gia sư', icon: 'fa-solid fa-handshake', href: 'pages/admin/matching.html', ready: true },
    { key: 'classes', label: 'Lớp học', icon: 'fa-solid fa-chalkboard-user', href: 'pages/admin/classes.html', ready: true },
    { key: 'change-requests', label: 'Đổi lịch & Báo cáo', icon: 'fa-solid fa-arrows-rotate', href: 'pages/admin/change-requests.html', ready: true },
    { key: 'invoices', label: 'Hóa đơn học phí', icon: 'fa-solid fa-file-invoice-dollar', href: 'pages/admin/invoices.html', ready: true },
    { key: 'payroll', label: 'Bảng lương gia sư', icon: 'fa-solid fa-wallet', href: 'pages/admin/payroll.html', ready: true },
    { key: 'alerts-logs', label: 'Cảnh báo & Nhật ký', icon: 'fa-solid fa-shield-halved', href: 'pages/admin/alerts-logs.html', ready: true }
  ],
  tutor: [
    { key: 'dashboard', label: 'Tổng quan', icon: 'fa-solid fa-gauge-high', href: 'pages/tutor/dashboard.html', ready: true },
    { key: 'profile', label: 'Hồ sơ gia sư', icon: 'fa-solid fa-id-badge', href: 'pages/tutor/profile.html', ready: true },
    { key: 'matching', label: 'Lời mời ghép lớp', icon: 'fa-solid fa-handshake', href: 'pages/tutor/matching.html', ready: true },
    { key: 'classes', label: 'Lớp đang dạy', icon: 'fa-solid fa-chalkboard-user', href: 'pages/tutor/classes.html', ready: true },
    { key: 'sessions', label: 'Buổi học & Báo cáo', icon: 'fa-solid fa-calendar-check', href: 'pages/tutor/sessions.html', ready: true },
    { key: 'change-requests', label: 'Đổi lịch dạy', icon: 'fa-solid fa-arrows-rotate', href: 'pages/tutor/change-requests.html', ready: true },
    { key: 'payroll', label: 'Bảng lương', icon: 'fa-solid fa-wallet', href: 'pages/tutor/payroll.html', ready: true }
  ],
  parent: [
    { key: 'dashboard', label: 'Tổng quan', icon: 'fa-solid fa-gauge-high', href: 'pages/parent/dashboard.html', ready: true },
    { key: 'students', label: 'Học viên của tôi', icon: 'fa-solid fa-child-reaching', href: 'pages/parent/students.html', ready: true },
    { key: 'find-tutor', label: 'Tìm & Ghép gia sư', icon: 'fa-solid fa-magnifying-glass', href: 'pages/parent/find-tutor.html', ready: true },
    { key: 'classes', label: 'Lớp học & Lịch học', icon: 'fa-solid fa-chalkboard-user', href: 'pages/parent/classes.html', ready: true },
    { key: 'invoices', label: 'Hóa đơn học phí', icon: 'fa-solid fa-file-invoice-dollar', href: 'pages/parent/invoices.html', ready: true },
    { key: 'reviews', label: 'Đánh giá gia sư', icon: 'fa-solid fa-star', href: 'pages/parent/reviews.html', ready: true }
  ]
};

const SHARED_MENU_ITEMS = [
  { key: 'notifications', label: 'Thông báo', icon: 'fa-regular fa-bell', href: 'pages/shared/notifications.html', ready: true },
  { key: 'account', label: 'Tài khoản & Mật khẩu', icon: 'fa-solid fa-user-gear', href: 'pages/shared/account.html', ready: true }
];

function askLogoutConfirm() {
  return new Promise((resolve) => {
    const existing = document.getElementById('giasu2tLogoutModal');
    if (existing) existing.remove();

    const modalEl = document.createElement('div');
    modalEl.id = 'giasu2tLogoutModal';
    modalEl.className = 'modal fade';
    modalEl.tabIndex = -1;
    modalEl.innerHTML = `
      <div class="modal-dialog modal-dialog-centered modal-sm">
        <div class="modal-content">
          <div class="modal-header py-2">
            <h5 class="modal-title fs-6">Xác nhận đăng xuất</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Đóng"></button>
          </div>
          <div class="modal-body small">Bạn có chắc chắn muốn đăng xuất khỏi hệ thống GiaSu2T?</div>
          <div class="modal-footer py-2">
            <button type="button" class="btn btn-light btn-sm" data-bs-dismiss="modal">Hủy</button>
            <button type="button" class="btn btn-danger btn-sm" id="confirmLogoutYesBtn">Đăng xuất</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modalEl);

    if (!window.bootstrap?.Modal) {
      modalEl.remove();
      resolve(true);
      return;
    }

    let decided = false;
    const bsModal = new window.bootstrap.Modal(modalEl);
    modalEl.querySelector('#confirmLogoutYesBtn')?.addEventListener('click', () => {
      decided = true;
      bsModal.hide();
      resolve(true);
    });
    modalEl.addEventListener('hidden.bs.modal', () => {
      modalEl.remove();
      if (!decided) resolve(false);
    });
    bsModal.show();
  });
}

async function performLogout(basePath) {
  const confirmed = await askLogoutConfirm();
  if (!confirmed) return;

  let reason = '';
  try {
    await authService.logout();
  } catch (error) {
    if (error.status !== 401) reason = '?reason=logout-unconfirmed';
  }
  window.location.replace(basePath + 'login.html' + reason);
}

function isLinkActive(item, activeKey) {
  if (activeKey && item.key === activeKey) return true;
  const pathname = window.location.pathname.replace(/\\/g, '/');
  return pathname.endsWith(`/${item.href}`) || pathname.endsWith(item.href);
}

/**
 * Khởi tạo Header, Footer và Chatbot cho các trang Public
 */
export function initPublicLayout(options = {}) {
  const basePath = getBasePath();
  const activeKey = typeof options === 'string' ? options : (options?.activeKey || options?.activePage || '');
  const currentUser = authService.getCurrentUser();

  const headerEl = document.getElementById('publicHeader');
  const footerEl = document.getElementById('publicFooter');

  const publicLinks = [
    { key: 'home', label: 'Trang chủ', href: 'index.html' },
    { key: 'about', label: 'Giới thiệu', href: 'about.html' },
    { key: 'tutors', label: 'Tìm gia sư', href: 'tutors.html' }
  ];

  if (headerEl) {
    const navItemsHtml = publicLinks
      .map((item) => {
        const active = isLinkActive(item, activeKey) ? 'active fw-semibold text-primary' : '';
        return `
          <li class="nav-item">
            <a class="nav-link ${active}" href="${basePath}${item.href}">${escapeHtml(item.label)}</a>
          </li>
        `;
      })
      .join('');

    const rightActionHtml = currentUser
      ? `
        <div class="d-flex flex-wrap align-items-center gap-2">
          <a href="${basePath}${authService.getHomePathByRole(currentUser.role)}" class="btn gs-btn-primary btn-sm">
            <i class="fa-solid fa-table-columns me-1"></i>Vào bảng điều khiển
          </a>
          <button type="button" class="btn btn-outline-secondary btn-sm" id="publicLogoutBtn">
            <i class="fa-solid fa-right-from-bracket me-1"></i>Đăng xuất
          </button>
        </div>
      `
      : `
        <div class="d-flex align-items-center gap-2">
          <a href="${basePath}login.html" class="btn btn-outline-primary btn-sm">Đăng nhập</a>
          <a href="${basePath}register.html" class="btn gs-btn-primary btn-sm">Đăng ký</a>
        </div>
      `;

    headerEl.innerHTML = `
      <nav class="navbar navbar-expand-lg navbar-light bg-white border-bottom sticky-top public-navbar">
        <div class="container">
          <a class="navbar-brand d-flex align-items-center gap-2 fw-bold text-primary" href="${basePath}index.html">
            <img src="${basePath}assets/img/logo.svg" alt="GiaSu2T" width="32" height="32" onerror="this.style.display='none'">
            <span>GiaSu2T</span>
          </a>
          <button class="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#publicNavCollapse" aria-controls="publicNavCollapse" aria-expanded="false" aria-label="Mở menu">
            <span class="navbar-toggler-icon"></span>
          </button>
          <div class="collapse navbar-collapse" id="publicNavCollapse">
            <ul class="navbar-nav me-auto mb-2 mb-lg-0">
              ${navItemsHtml}
            </ul>
            ${rightActionHtml}
          </div>
        </div>
      </nav>
    `;

    headerEl.querySelector('#publicLogoutBtn')?.addEventListener('click', () => performLogout(basePath));
  }

  if (footerEl) {
    footerEl.innerHTML = `
      <footer class="public-footer py-5 mt-5">
        <div class="container">
          <div class="row g-3 align-items-center">
            <div class="col-md-6">
              <div class="gs-footer-title fs-5 mb-1">GiaSu2T – Trung Tâm Gia Sư Uy Tín</div>
              <div class="small text-secondary">
                Kết nối gia sư chất lượng cao 1 kèm 1 tại nhà và trực tuyến (Lớp 1–12).
              </div>
            </div>
            <div class="col-md-6 text-md-end small">
              <a href="${basePath}index.html" class="text-decoration-none me-3">Trang chủ</a>
              <a href="${basePath}about.html" class="text-decoration-none me-3">Giới thiệu</a>
              <a href="${basePath}tutors.html" class="text-decoration-none me-3">Tìm gia sư</a>
              <a href="${basePath}login.html" class="text-decoration-none">Đăng nhập</a>
              <div class="text-secondary mt-2">© ${new Date().getFullYear()} GiaSu2T. All rights reserved.</div>
            </div>
          </div>
        </div>
      </footer>
    `;
  }

  initChatbotWidget({ role: currentUser?.role === 'parent' ? 'parent' : 'guest' });
  return { user: currentUser, basePath };
}

/**
 * Khởi tạo Sidebar, Topbar, Notification Bell & Chatbot cho Dashboard
 */
export async function initDashboardLayout(options = {}, fallbackTitle = '') {
  const basePath = getBasePath();
  const activeKey = typeof options === 'string' ? options : (options?.activeKey || options?.activeNav || '');
  const pageTitle =
    typeof options === 'string'
      ? fallbackTitle || 'Bảng điều khiển'
      : (options?.pageTitle || options?.title || 'Bảng điều khiển');

  const user = authService.getCurrentUser();
  if (!user) return null;

  const sidebarEl = document.getElementById('dashboardSidebar') || document.getElementById('appSidebar');
  const topbarEl = document.getElementById('dashboardTopbar') || document.getElementById('appTopbar');
  const backdropEl = document.getElementById('sidebarBackdrop');

  initDashboardNavigation();
  // Đổi tab chỉ cập nhật tiêu đề và mục đang chọn, giữ menu và chuông thông báo.
  const existingTitle = topbarEl?.querySelector('[data-dashboard-title]');
  if (existingTitle) {
    existingTitle.textContent = pageTitle;
    sidebarEl?.querySelectorAll('.gs-sidebar-link').forEach(link => {
      const active = link.dataset.navKey === activeKey || new URL(link.href).pathname === location.pathname;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    return { user, basePath };
  }

  const roleItems = MENU_BY_ROLE[user.role] || [];

  const closeMobileSidebar = () => {
    sidebarEl?.classList.remove('show');
    backdropEl?.classList.remove('show');
  };

  if (sidebarEl) {
    const renderNavGroup = (items) =>
      items
        .map((item) => {
          const active = isLinkActive(item, activeKey);
          return `
            <a href="${basePath}${item.href}" data-nav-key="${item.key}" class="gs-sidebar-link ${active ? 'active' : ''}" ${active ? 'aria-current="page"' : ''}>
              <span class="d-flex align-items-center gap-2">
                <i class="${item.icon} fa-fw"></i>
                <span>${escapeHtml(item.label)}</span>
              </span>
            </a>
          `;
        })
        .join('');

    sidebarEl.innerHTML = `
      <div class="gs-sidebar-header">
        <a href="${basePath}index.html" class="d-flex align-items-center gap-2 fw-bold text-primary">
          <img src="${basePath}assets/img/logo.svg" alt="GiaSu2T" width="28" height="28" onerror="this.style.display='none'">
          <span>GiaSu2T</span>
        </a>
        <button type="button" class="btn btn-sm btn-outline-secondary d-lg-none" id="closeSidebarMobileBtn" aria-label="Đóng menu">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <div class="gs-sidebar-nav">
        <div class="p-2 rounded bg-light border mb-3 small">
          <div class="fw-semibold text-truncate">${escapeHtml(user.full_name || 'Người dùng')}</div>
          <div class="text-muted">${escapeHtml(ROLE_LABELS[user.role] || user.role)}</div>
        </div>

        <div class="gs-sidebar-group-title">Nghiệp vụ</div>
        ${renderNavGroup(roleItems)}

        <div class="gs-sidebar-group-title mt-2">Dùng chung</div>
        ${renderNavGroup(SHARED_MENU_ITEMS)}
      </div>

      <div class="gs-sidebar-footer d-grid gap-2">
        <a href="${basePath}index.html" class="btn btn-outline-secondary btn-sm">
          <i class="fa-solid fa-globe me-1"></i>Về trang chủ
        </a>
        <button type="button" class="btn btn-outline-danger btn-sm" id="sidebarLogoutBtn">
          <i class="fa-solid fa-right-from-bracket me-1"></i>Đăng xuất
        </button>
      </div>
    `;

    sidebarEl.querySelector('#sidebarLogoutBtn')?.addEventListener('click', () => performLogout(basePath));
    sidebarEl.querySelector('#closeSidebarMobileBtn')?.addEventListener('click', closeMobileSidebar);
  }

  backdropEl?.addEventListener('click', closeMobileSidebar);

  if (topbarEl) {
    topbarEl.innerHTML = `
      <div class="d-flex align-items-center gap-2">
        <button type="button" class="btn btn-light btn-sm border d-lg-none" id="toggleSidebarMobileBtn" aria-label="Mở menu">
          <i class="fa-solid fa-bars"></i>
        </button>
        <span class="fw-semibold text-dark" data-dashboard-title>${escapeHtml(pageTitle)}</span>
      </div>

      <div class="d-flex align-items-center gap-2">
        <div id="topbarNotifBell"></div>
        <a href="${basePath}pages/shared/account.html" data-dashboard-tab class="btn btn-light btn-sm border d-flex align-items-center gap-2">
          <img src="${basePath}assets/img/avatar-default.svg" alt="Avatar" width="22" height="22" class="rounded-circle" onerror="this.style.display='none'">
          <span class="d-none d-sm-inline small fw-medium">${escapeHtml(user.full_name || user.email)}</span>
        </a>
        <button type="button" class="btn btn-outline-danger btn-sm" id="topbarLogoutBtn" title="Đăng xuất">
          <i class="fa-solid fa-right-from-bracket"></i>
        </button>
      </div>
    `;

    topbarEl.querySelector('#toggleSidebarMobileBtn')?.addEventListener('click', () => {
      sidebarEl?.classList.toggle('show');
      backdropEl?.classList.toggle('show');
    });

    topbarEl.querySelector('#topbarLogoutBtn')?.addEventListener('click', () => performLogout(basePath));

    const bellSlot = topbarEl.querySelector('#topbarNotifBell');
    if (bellSlot) {
      await initNotificationBell(bellSlot);
    }
  }

  if (user.role === 'parent') {
    initChatbotWidget({ role: 'parent' });
  }

  return { user, basePath };
}
