import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, formatDate, formatTime, getWeekdayLabel, renderStatusBadge } from '../../core/formatters.js';
import { renderState } from '../../core/ui.js';
import { tutorService } from '../../services/tutor.service.js';

const user = await requireAuth(['tutor']);
if (user) {
  initDashboardLayout({ role: 'tutor', activeKey: 'classes', pageTitle: 'Lớp học đang dạy' });
  loadMyClasses();
}

async function loadMyClasses() {
  const host = document.getElementById('tutorClassesHost');
  renderState(host, { type: 'loading', title: 'Đang tải danh sách lớp...' });

  try {
    const res = await tutorService.getMyClasses();
    const list = res.data || [];

    if (!list.length) {
      renderState(host, { type: 'empty', title: 'Bạn chưa được phân công lớp học nào' });
      return;
    }

    host.innerHTML = list
      .map(
        (c) => `
        <div class="gs-card p-4 mb-3 small">
          <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 pb-3 border-bottom">
            <div>
              <span class="badge text-bg-light border text-secondary me-1">${escapeHtml(c.code)}</span>
              <strong class="fs-6">${escapeHtml(c.name)}</strong>
              <div class="text-secondary mt-1">
                Môn: <strong>${escapeHtml(c.subject_name)}</strong> • Khối lớp ${c.grade} • Khai giảng: ${formatDate(c.start_date)}
              </div>
            </div>
            <div>${renderStatusBadge('class', c.status)}</div>
          </div>

          <div class="row g-3 mt-2">
            <div class="col-md-6">
              <div class="fw-semibold mb-1">Thông tin học sinh (phục vụ giảng dạy)</div>
              <div>Họ tên: <strong>${escapeHtml(c.student.full_name)}</strong> (Lớp ${c.student.grade})</div>
              <div class="text-secondary">Trường: ${escapeHtml(c.student.school || '—')}</div>
              <div class="text-secondary">Địa điểm: ${escapeHtml(c.student.address)} ${c.student.area ? `(${escapeHtml(c.student.area)})` : ''}</div>
              ${c.student.teaching_notes ? `<div class="text-primary mt-1">Lưu ý giảng dạy: ${escapeHtml(c.student.teaching_notes)}</div>` : ''}
            </div>
            <div class="col-md-6">
              <div class="fw-semibold mb-1">Lịch học cố định &amp; Hình thức</div>
              <div class="mb-2">
                Hình thức: <strong>${c.mode === 'online' ? 'Học Online' : 'Dạy tại nhà'}</strong>
                ${c.mode === 'online' && c.meeting_url ? `— <a href="${escapeHtml(c.meeting_url)}" target="_blank" rel="noopener">Mở phòng học Online</a>` : ''}
              </div>
              ${
                c.rules.length
                  ? c.rules
                      .map((r) => `<div>• ${escapeHtml(getWeekdayLabel(r.weekday))}: ${formatTime(r.start_time)} (${r.duration_min} phút)</div>`)
                      .join('')
                  : '<div class="text-secondary">Chưa thiết lập lịch cố định.</div>'
              }
            </div>
          </div>
        </div>`
      )
      .join('');
  } catch (err) {
    renderState(host, { type: 'error', title: 'Lỗi tải lớp học', message: err.message, onRetry: loadMyClasses });
  }
}