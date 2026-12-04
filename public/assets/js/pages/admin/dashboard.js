import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, formatCurrencyVND, formatDateTime } from '../../core/formatters.js';
import { renderState } from '../../core/ui.js';
import { adminService } from '../../services/admin.service.js';

const user = await requireAuth(['admin']);

if (user) {
  initDashboardLayout({
    role: 'admin',
    activeKey: 'dashboard',
    pageTitle: 'Tổng quan trung tâm',
  });
  loadDashboard();
}

async function loadDashboard() {
  const host = document.getElementById('pageContent');
  renderState(host, { type: 'loading', title: 'Đang tải số liệu tổng quan...' });

  try {
    const res = await adminService.getDashboardStats();
    const d = res.data;
    const maxFinance = Math.max(d.totalRevenue, d.totalDebt, d.pendingPayroll, 1);
    const pct = (v) => Math.round((v / maxFinance) * 100);

    host.innerHTML = `
      <div class="row g-3 mb-4">
        <div class="col-sm-6 col-xl-3">
          <div class="gs-kpi-card">
            <div class="d-flex justify-content-between align-items-center">
              <span class="text-secondary small">Học viên đang học</span>
              <span class="gs-kpi-icon bg-primary-subtle text-primary"><i class="fa-solid fa-user-graduate"></i></span>
            </div>
            <div class="fs-3 fw-bold mt-2">${d.activeStudents}</div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="gs-kpi-card">
            <div class="d-flex justify-content-between align-items-center">
              <span class="text-secondary small">Gia sư đã duyệt / Chờ</span>
              <span class="gs-kpi-icon bg-success-subtle text-success"><i class="fa-solid fa-chalkboard-user"></i></span>
            </div>
            <div class="fs-3 fw-bold mt-2">${d.approvedTutors} <span class="fs-6 text-warning fw-normal">/ ${d.pendingTutors} chờ</span></div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="gs-kpi-card">
            <div class="d-flex justify-content-between align-items-center">
              <span class="text-secondary small">Lớp đang mở / Buổi sắp tới</span>
              <span class="gs-kpi-icon bg-info-subtle text-info"><i class="fa-solid fa-book-open"></i></span>
            </div>
            <div class="fs-3 fw-bold mt-2">${d.activeClasses} <span class="fs-6 text-secondary fw-normal">/ ${d.scheduledSessions} buổi</span></div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="gs-kpi-card">
            <div class="d-flex justify-content-between align-items-center">
              <span class="text-secondary small">Doanh thu đã thu</span>
              <span class="gs-kpi-icon bg-warning-subtle text-warning"><i class="fa-solid fa-coins"></i></span>
            </div>
            <div class="fs-4 fw-bold text-success mt-2">${formatCurrencyVND(d.totalRevenue)}</div>
          </div>
        </div>
      </div>

      <div class="row g-4">
        <div class="col-lg-7">
          <div class="gs-card p-4 h-100">
            <h2 class="h6 fw-bold mb-3">Tình hình tài chính</h2>
            <div class="mb-3">
              <div class="d-flex justify-content-between small mb-1">
                <span>Doanh thu đã ghi nhận</span>
                <strong class="text-success">${formatCurrencyVND(d.totalRevenue)}</strong>
              </div>
              <div class="progress" style="height: 10px;">
                <div class="progress-bar bg-success" style="width: ${pct(d.totalRevenue)}%"></div>
              </div>
            </div>
            <div class="mb-3">
              <div class="d-flex justify-content-between small mb-1">
                <span>Công nợ học phí chưa thu</span>
                <strong class="text-danger">${formatCurrencyVND(d.totalDebt)}</strong>
              </div>
              <div class="progress" style="height: 10px;">
                <div class="progress-bar bg-danger" style="width: ${pct(d.totalDebt)}%"></div>
              </div>
            </div>
            <div>
              <div class="d-flex justify-content-between small mb-1">
                <span>Lương gia sư chờ chi trả</span>
                <strong class="text-warning">${formatCurrencyVND(d.pendingPayroll)}</strong>
              </div>
              <div class="progress" style="height: 10px;">
                <div class="progress-bar bg-warning" style="width: ${pct(d.pendingPayroll)}%"></div>
              </div>
            </div>

            <hr class="my-4" />
            <h3 class="h6 fw-bold mb-3">Việc cần xử lý nhanh</h3>
            <div class="row g-2 small">
              <div class="col-6 col-md-3">
                <a href="./tutors.html" class="border rounded p-2 d-block text-center text-dark">
                  <div class="fs-5 fw-bold text-warning">${d.pendingTutors}</div>
                  <div>HS gia sư chờ</div>
                </a>
              </div>
              <div class="col-6 col-md-3">
                <a href="./change-requests.html" class="border rounded p-2 d-block text-center text-dark">
                  <div class="fs-5 fw-bold text-primary">${d.pendingChangeRequests}</div>
                  <div>Yêu cầu đổi lịch</div>
                </a>
              </div>
              <div class="col-6 col-md-3">
                <a href="./leads.html" class="border rounded p-2 d-block text-center text-dark">
                  <div class="fs-5 fw-bold text-info">${d.newLeads}</div>
                  <div>Lead mới</div>
                </a>
              </div>
              <div class="col-6 col-md-3">
                <a href="./change-requests.html" class="border rounded p-2 d-block text-center text-dark">
                  <div class="fs-5 fw-bold text-secondary">${d.pendingReports}</div>
                  <div>Báo cáo nháp</div>
                </a>
              </div>
            </div>
          </div>
        </div>

        <div class="col-lg-5">
          <div class="gs-card p-4 h-100">
            <h2 class="h6 fw-bold mb-3">Thông báo hệ thống gần đây</h2>
            ${
              d.recentNotifications.length
                ? `<div class="vstack gap-3">
                    ${d.recentNotifications
                      .map(
                        (n) => `
                        <div class="border-bottom pb-2 small">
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