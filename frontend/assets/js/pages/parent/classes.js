import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { formatAttendance, formatChangeType, escapeHtml, formatDate, formatDateTime, formatTime, getWeekdayLabel, renderStatusBadge } from '../../core/formatters.js';
import { bindSubmit, renderState, showToast } from '../../core/ui.js';
import { parentService } from '../../services/parent.service.js';
import { renderChangeSessionOptions } from '../../components/change-session-picker.js';

const user = await requireAuth(['parent']);
if (user) {
  initDashboardLayout({ role: 'parent', activeKey: 'classes', pageTitle: 'Lớp học, Lịch học & Báo cáo' });
  initParentClasses();
}

function initParentClasses() {
  const classesHost = document.getElementById('parentClassesHost');
  const crHost = document.getElementById('parentCrHost');
  const crForm = document.getElementById('parentCrForm');
  const crSessionSelect = document.getElementById('pCrSession');
  const crTypeSelect = document.getElementById('pCrType');
  const crProposedWrap = document.getElementById('pCrProposedWrap');
  let allSessions = [];

  crTypeSelect?.addEventListener('change', () => {
    crProposedWrap?.classList.toggle('d-none', crTypeSelect.value === 'absence');
    renderChangeSessionOptions(crSessionSelect, allSessions, crTypeSelect.value);
    document.getElementById('pCrProposedStart').required = crTypeSelect.value !== 'absence';
  });

  async function loadData() {
    renderState(classesHost, { type: 'loading', title: 'Đang tải danh sách lớp học...' });
    try {
      const res = await parentService.getClassesAndSessions();
      const { classes, changeRequests } = res.data;

      allSessions = classes.flatMap((c) => c.sessions.map((s) => ({ ...s, class_name: c.name })));
      crTypeSelect.dispatchEvent(new Event('change'));

      if (!classes.length) {
        renderState(classesHost, { type: 'empty', title: 'Hiện chưa có lớp học nào' });
      } else {
        classesHost.innerHTML = classes
          .map(
            (c) => `
            <div class="gs-card p-4 mb-3 small">
              <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 pb-2 border-bottom">
                <div>
                  <span class="badge text-bg-light border text-secondary me-1">${escapeHtml(c.code)}</span>
                  <strong class="fs-6">${escapeHtml(c.name)}</strong>
                  <div class="text-secondary mt-1">
                    Học sinh: <strong>${escapeHtml(c.student_name)}</strong> • Gia sư: <strong>${escapeHtml(c.tutor_name)}</strong> • Khai giảng: ${formatDate(c.start_date)}
                  </div>
                </div>
                <div class="text-end">
                  ${renderStatusBadge('class', c.status)}
                  ${c.mode === 'online' && c.meeting_url ? `<div class="mt-1"><a href="${escapeHtml(c.meeting_url)}" target="_blank" rel="noopener">Link học Online</a></div>` : ''}
                </div>
              </div>

              <div class="mt-2 mb-3 text-secondary">
                Lịch cố định: ${c.rules.map((r) => `${escapeHtml(getWeekdayLabel(r.weekday))} (${formatTime(r.start_time)})`).join(', ') || 'Linh hoạt'}
              </div>

              <div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang"><table class="table table-sm align-middle mb-0">
                <thead class="table-light"><tr><th>Buổi học</th><th>Trạng thái</th><th>Điểm danh</th><th>Báo cáo từ trung tâm</th></tr></thead>
                <tbody>
                  ${
                    c.sessions.length
                      ? c.sessions
                          .map(
                            (s) => `
                            <tr>
                              <td>${formatDateTime(s.start_at)}</td>
                              <td>${renderStatusBadge('session', s.status)}</td>
                              <td>${formatAttendance(s.attendance_status)}</td>
                              <td>
                                ${
                                  s.report
                                    ? `<div><span class="gs-badge gs-badge-success mb-1">Đã gửi</span><div>${escapeHtml(s.report.final_text)}</div></div>`
                                    : '<span class="text-secondary">Chưa có báo cáo chính thức</span>'
                                }
                              </td>
                            </tr>`
                          )
                          .join('')
                      : '<tr><td colspan="4" class="text-secondary">Chưa có buổi học.</td></tr>'
                  }
                </tbody>
              </table></div>
            </div>`
          )
          .join('');
      }

      crHost.innerHTML = changeRequests.length
        ? `<div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang"><table class="table table-sm align-middle small mb-0">
            <thead class="table-light"><tr><th>Lớp &amp; Buổi học</th><th>Loại</th><th>Đề xuất &amp; Lý do</th><th>Trạng thái</th><th>Phản hồi trung tâm</th></tr></thead>
            <tbody>
              ${changeRequests
                .map(
                  (cr) => `
                  <tr>
                    <td><div class="fw-semibold">${escapeHtml(cr.class_name)}</div><div class="text-secondary">${formatDateTime(cr.session_start_at)}</div></td>
                    <td><span class="gs-badge gs-badge-info">${formatChangeType(cr.type)}</span></td>
                    <td><div>${cr.proposed_start_at ? formatDateTime(cr.proposed_start_at) : 'Xin nghỉ'}</div><div class="text-secondary">${escapeHtml(cr.reason)}</div></td>
                    <td>${renderStatusBadge('request', cr.status)}</td>
                    <td class="text-secondary">${escapeHtml(cr.handled_note || '—')}</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table></div>`
        : '<p class="text-secondary small mb-0">Chưa có yêu cầu nghỉ/đổi lịch nào.</p>';
    } catch (err) {
      renderState(classesHost, { type: 'error', title: 'Lỗi tải lớp học', message: err.message, onRetry: loadData });
    }
  }

  bindSubmit(crForm, async (e) => {
    e.preventDefault();
    if (!crSessionSelect.value) return showToast('Chưa có buổi phù hợp với loại yêu cầu.', 'warning');
    try {
      await parentService.createChangeRequest({
        session_id: crSessionSelect.value,
        type: crTypeSelect.value,
        proposed_start_at: document.getElementById('pCrProposedStart').value || null,
        reason: document.getElementById('pCrReason').value,
      });
      crForm.reset();
      crProposedWrap?.classList.toggle('d-none', crTypeSelect.value === 'absence');
      showToast('Đã gửi yêu cầu thay đổi lịch. Trung tâm sẽ xem xét và phản hồi.', 'success');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  loadData();
}
