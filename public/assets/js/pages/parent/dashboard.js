import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { formatAttendance, escapeHtml, formatCurrencyVND, formatDateTime, renderStatusBadge } from '../../core/formatters.js';
import { renderState } from '../../core/ui.js';
import { parentService } from '../../services/parent.service.js';

const user = await requireAuth(['parent']);
if (user) {
  initDashboardLayout({ role: 'parent', activeKey: 'dashboard', pageTitle: 'Bảng điều khiển Phụ huynh' });
  loadDashboard();
}

async function loadDashboard() {
  const host = document.getElementById('pageContent');
  renderState(host, { type: 'loading', title: 'Đang tải thông tin học tập...' });

  try {
    const res = await parentService.getDashboardData();
    const d = res.data;

    host.innerHTML = `
      <div class="row g-3 mb-4">
        <div class="col-sm-6 col-xl-3">
          <div class="gs-kpi-card">
            <div class="text-secondary small">Tổng số con theo học</div>
            <div class="fs-3 fw-bold text-primary mt-1">${d.students.length}</div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="gs-kpi-card">
            <div class="text-secondary small">Lớp đang học</div>
            <div class="fs-3 fw-bold text-success mt-1">${d.activeClassesCount}</div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="gs-kpi-card">
            <div class="text-secondary small">Buổi học sắp tới</div>
            <div class="fs-3 fw-bold text-info mt-1">${d.upcomingSessions.length}</div>
          </div>
        </div>
        <div class="col-sm-6 col-xl-3">
          <div class="gs-kpi-card">
            <div class="text-secondary small">Học phí chưa thanh toán</div>
            <div class="fs-4 fw-bold text-danger mt-1">${formatCurrencyVND(d.totalUnpaidAmount)}</div>
            <div class="small text-secondary">${d.unpaidInvoicesCount} hóa đơn</div>
          </div>
        </div>
      </div>

      <div class="row g-4">
        <div class="col-lg-7">
          <div class="gs-card p-4 mb-4">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h2 class="h6 fw-bold mb-0">Lịch học sắp tới</h2>
              <a href="./classes.html" class="btn btn-outline-primary btn-sm">Chi tiết lớp học</a>
            </div>
            ${
              d.upcomingSessions.length
                ? `<div class="vstack gap-2 small">
                    ${d.upcomingSessions
                      .map(
                        (s) => `
                        <div class="border rounded p-2 px-3 d-flex justify-content-between align-items-center">
                          <div>
                            <div class="fw-semibold">${escapeHtml(s.class_name)}</div>
                            <div class="text-secondary">Học sinh: ${escapeHtml(s.student_name)}</div>
                          </div>
                          <div class="fw-semibold text-primary">${formatDateTime(s.start_at)}</div>
                        </div>`
                      )
                      .join('')}
                  </div>`
                : '<p class="text-secondary small mb-0">Chưa có buổi học nào sắp tới.</p>'
            }
          </div>

          <div class="gs-card p-4">
            <h2 class="h6 fw-bold mb-3">Tình trạng học tập các con</h2>
            <div class="vstack gap-2 small">
              ${d.students
                .map(
                  (st) => `
                  <div class="border rounded p-2 px-3 d-flex justify-content-between align-items-center">
                    <div><strong>${escapeHtml(st.full_name)}</strong> (Lớp ${st.grade}) — ${escapeHtml(st.school || '')}</div>
                    ${renderStatusBadge('student', st.status)}
                  </div>`
                )
                .join('') || '<p class="text-secondary mb-0">Chưa có thông tin học sinh.</p>'}
            </div>
          </div>
        </div>

        <div class="col-lg-5">
          <div class="gs-card p-4 mb-4">
            <h2 class="h6 fw-bold mb-3">Buổi học gần đây</h2>
            ${
              d.recentSessions.length
                ? `<div class="vstack gap-2 small">
                    ${d.recentSessions
                      .map(
                        (s) => `
                        <div class="border-bottom pb-2">
                          <div class="fw-semibold">${escapeHtml(s.class_name)}</div>
                          <div class="text-secondary">${formatDateTime(s.start_at)} • Điểm danh: ${formatAttendance(s.attendance_status)}</div>
                        </div>`
                      )
                      .join('')}
                  </div>`
                : '<p class="text-secondary small mb-0">Chưa có buổi học nào hoàn thành.</p>'
            }
          </div>

          <div class="gs-card p-4">
            <h2 class="h6 fw-bold mb-3">Thông báo</h2>
            ${
              d.notifications.length
                ? `<div class="vstack gap-2 small">
                    ${d.notifications
                      .map(
                        (n) => `
                        <div class="border-bottom pb-2">
                          <div class="fw-semibold">${escapeHtml(n.title)}</div>
                          <div class="text-secondary">${escapeHtml(n.body)}</div>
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