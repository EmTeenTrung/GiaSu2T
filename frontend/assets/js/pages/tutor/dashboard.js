import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, formatCurrencyVND, formatDateTime, renderStatusBadge } from '../../core/formatters.js';
import { renderState } from '../../core/ui.js';
import { tutorService } from '../../services/tutor.service.js';

const user = await requireAuth(['tutor']);
if (user) {
  initDashboardLayout({ role: 'tutor', activeKey: 'dashboard', pageTitle: 'Bảng điều khiển Gia sư' });
  loadDashboard();
}

async function loadDashboard() {
  const host = document.getElementById('pageContent');
  renderState(host, { type: 'loading', title: 'Đang tải thông tin gia sư...' });

  try {
    const res = await tutorService.getDashboardData();
    const d = res.data;

    host.innerHTML = `
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
        <div>
          <span class="text-secondary small me-2">Trạng thái hồ sơ:</span>
          ${renderStatusBadge('tutor', d.tutorStatus)}
        </div>
        ${
          d.pendingConfirmProposals > 0
            ? `<a href="./matching.html" class="btn gs-btn-primary btn-sm">
                 <i class="fa-solid fa-handshake me-1"></i>Có ${d.pendingConfirmProposals} đề xuất lớp chờ bạn xác nhận
               </a>`
            : ''
        }
      </div>

      <div class="row g-3 mb-4">
        <div class="col-sm-6 col-xl-3">
          <div class="gs-kpi-card">
            <div class="text-secondary small">Lớp đang dạy</div>
            <div class="fs-3 fw-bold text-primary mt-1">${d.activeClassesCount}</div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="gs-kpi-card">
            <div class="text-secondary small">Buổi sắp tới</div>
            <div class="fs-3 fw-bold text-info mt-1">${d.upcomingSessions.length}</div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="gs-kpi-card">
            <div class="text-secondary small">Buổi đã hoàn thành</div>
            <div class="fs-3 fw-bold text-success mt-1">${d.doneSessionsCount}</div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="gs-kpi-card">
            <div class="text-secondary small">Lương chờ chi trả</div>
            <div class="fs-4 fw-bold text-warning mt-1">${formatCurrencyVND(d.pendingPayrollAmount)}</div>
          </div>
        </div>
      </div>

      <div class="row g-4">
        <div class="col-lg-7">
          <div class="gs-card p-4 h-100">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h2 class="h6 fw-bold mb-0">Lịch dạy sắp tới</h2>
              <a href="./sessions.html" class="btn btn-outline-primary btn-sm">Điểm danh &amp; Báo cáo</a>
            </div>
            ${
              d.upcomingSessions.length
                ? `<div class="vstack gap-2 small">
                    ${d.upcomingSessions
                      .map(
                        (s) => `
                        <div class="border rounded p-3 d-flex justify-content-between align-items-center">
                          <div>
                            <div class="fw-semibold">${escapeHtml(s.class_name)}</div>
                            <div class="text-secondary">Học sinh: ${escapeHtml(s.student_name)} • ${s.mode === 'online' ? 'Online' : 'Tại nhà'}</div>
                          </div>
                          <div class="text-end">
                            <div class="fw-semibold text-primary">${formatDateTime(s.start_at)}</div>
                          </div>
                        </div>`
                      )
                      .join('')}
                  </div>`
                : '<p class="text-secondary small mb-0">Hiện chưa có buổi dạy nào sắp tới.</p>'
            }
          </div>
        </div>

        <div class="col-lg-5">
          <div class="gs-card p-4 h-100">
            <h2 class="h6 fw-bold mb-3">Thông báo dành cho bạn</h2>
            ${
              d.notifications.length
                ? `<div class="vstack gap-3 small">
                    ${d.notifications
                      .map(
                        (n) => `
                        <div class="border-bottom pb-2">
                          <div class="fw-semibold">${escapeHtml(n.title)}</div>
                          <div class="text-secondary">${escapeHtml(n.body)}</div>
                          <div class="text-muted mt-1">${formatDateTime(n.created_at)}</div>
                        </div>`
                      )
                      .join('')}
                  </div>`
                : '<p class="text-secondary small mb-0">Chưa có thông báo mới.</p>'
            }
          </div>
        </div>
      </div>
    `;
  } catch (err) {
    renderState(host, { type: 'error', title: 'Lỗi tải bảng điều khiển', message: err.message, onRetry: loadDashboard });
  }
}