import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { formatChangeType, escapeHtml, formatDateTime, renderStatusBadge } from '../../core/formatters.js';
import { bindSubmit, renderState, showToast } from '../../core/ui.js';
import { tutorService } from '../../services/tutor.service.js';
import { renderChangeSessionOptions } from '../../components/change-session-picker.js';

const user = await requireAuth(['tutor']);
if (user) {
  initDashboardLayout({ role: 'tutor', activeKey: 'change-requests', pageTitle: 'Yêu cầu nghỉ / đổi lịch / học bù' });
  initTutorChangeRequests();
}

function initTutorChangeRequests() {
  const host = document.getElementById('tutorCrHost');
  const form = document.getElementById('tutorCrForm');
  const sessionSelect = document.getElementById('crSessionId');
  const typeSelect = document.getElementById('crType');
  const proposedWrap = document.getElementById('crProposedWrap');
  let allSessions = [];

  typeSelect?.addEventListener('change', () => {
    proposedWrap?.classList.toggle('d-none', typeSelect.value === 'absence');
    renderChangeSessionOptions(sessionSelect, allSessions, typeSelect.value);
    document.getElementById('crProposedStart').required = typeSelect.value !== 'absence';
  });

  async function loadData() {
    renderState(host, { type: 'loading', title: 'Đang tải danh sách yêu cầu...' });
    try {
      const res = await tutorService.getMyChangeRequests();
      const { requests, sessions } = res.data;

      allSessions = sessions;
      typeSelect.dispatchEvent(new Event('change'));

      if (!requests.length) {
        renderState(host, { type: 'empty', title: 'Chưa có yêu cầu thay đổi lịch nào' });
        return;
      }

      host.innerHTML = `
        <div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang"><table class="table table-hover align-middle small">
          <thead class="table-light">
            <tr><th>Lớp &amp; Buổi học</th><th>Loại</th><th>Đề xuất mới &amp; Lý do</th><th>Trạng thái</th><th>Ghi chú xử lý</th></tr>
          </thead>
          <tbody>
            ${requests
              .map(
                (cr) => `
                <tr>
                  <td>
                    <div class="fw-semibold">${escapeHtml(cr.class_name)}</div>
                    <div class="text-secondary">${formatDateTime(cr.session_start_at)}</div>
                  </td>
                  <td><span class="gs-badge gs-badge-info">${formatChangeType(cr.type)}</span></td>
                  <td>
                    <div>${cr.proposed_start_at ? `Giờ đề xuất: ${formatDateTime(cr.proposed_start_at)}` : 'Xin nghỉ buổi'}</div>
                    <div class="text-secondary">${escapeHtml(cr.reason)}</div>
                  </td>
                  <td>${renderStatusBadge('request', cr.status)}</td>
                  <td class="text-secondary">${escapeHtml(cr.handled_note || '—')}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table></div>
      `;
    } catch (err) {
      renderState(host, { type: 'error', title: 'Lỗi tải yêu cầu', message: err.message, onRetry: loadData });
    }
  }

  bindSubmit(form, async (e) => {
    e.preventDefault();
    if (!sessionSelect.value) return showToast('Chưa có buổi phù hợp với loại yêu cầu.', 'warning');
    try {
      await tutorService.createChangeRequest({
        session_id: sessionSelect.value,
        type: typeSelect.value,
        proposed_start_at: document.getElementById('crProposedStart').value || null,
        reason: document.getElementById('crReason').value,
      });
      form.reset();
      proposedWrap?.classList.toggle('d-none', typeSelect.value === 'absence');
      showToast('Đã gửi yêu cầu thay đổi lịch tới trung tâm.', 'success');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  loadData();
}
