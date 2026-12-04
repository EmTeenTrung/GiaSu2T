import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { formatAttendance, escapeHtml, formatDateTime, renderStatusBadge } from '../../core/formatters.js';
import { bindSubmit, renderState, setButtonLoading, showToast } from '../../core/ui.js';
import { tutorService } from '../../services/tutor.service.js';

const user = await requireAuth(['tutor']);
if (user) {
  initDashboardLayout({ role: 'tutor', activeKey: 'sessions', pageTitle: 'Buổi học, Điểm danh & Báo cáo' });
  initSessionsPage();
}

function initSessionsPage() {
  const host = document.getElementById('tutorSessionsHost');
  const filterSelect = document.getElementById('sessionStatusFilter');

  const attModalEl = document.getElementById('attendanceModal');
  const attModal = attModalEl ? new window.bootstrap.Modal(attModalEl) : null;
  const attForm = document.getElementById('attendanceForm');

  const repModalEl = document.getElementById('reportModal');
  const repModal = repModalEl ? new window.bootstrap.Modal(repModalEl) : null;
  const repForm = document.getElementById('reportForm');
  const aiDraftBtn = document.getElementById('repAiDraftBtn');

  let currentSessions = [];

  async function loadSessions() {
    renderState(host, { type: 'loading', title: 'Đang tải danh sách buổi học...' });
    try {
      const res = await tutorService.getMySessions(filterSelect.value);
      currentSessions = res.data || [];

      if (!currentSessions.length) {
        renderState(host, { type: 'empty', title: 'Không có buổi học nào phù hợp' });
        return;
      }

      host.innerHTML = `
        <div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang"><table class="table table-hover align-middle small">
          <thead class="table-light">
            <tr><th>Thời gian</th><th>Lớp &amp; Học sinh</th><th>Trạng thái</th><th>Điểm danh</th><th>Báo cáo</th><th class="text-end">Thao tác</th></tr>
          </thead>
          <tbody>
            ${currentSessions
              .map(
                (s) => `
                <tr>
                  <td>
                    <div class="fw-semibold">${formatDateTime(s.start_at)}</div>
                    <div class="text-secondary">${s.mode === 'online' ? 'Online' : 'Tại nhà'}</div>
                  </td>
                  <td>
                    <div class="fw-semibold">${escapeHtml(s.class_name)}</div>
                    <div class="text-secondary">HS: ${escapeHtml(s.student_name)}</div>
                  </td>
                  <td>${renderStatusBadge('session', s.status)}</td>
                  <td>${formatAttendance(s.attendance_status)}</td>
                  <td>${s.report ? renderStatusBadge('report', s.report.status) : '<span class="text-secondary">Chưa viết</span>'}</td>
                  <td class="text-end">
                    <div class="d-flex justify-content-end gap-1">
                      ${
                        s.status === 'scheduled' && Date.parse(s.end_at) <= Date.now()
                          ? `<button type="button" class="btn btn-outline-primary btn-sm" data-att-id="${s.id}">Điểm danh</button>`
                          : ''
                      }
                      ${
                        s.status === 'done'
                          ? `<button type="button" class="btn btn-outline-success btn-sm" data-rep-id="${s.id}">Báo cáo</button>`
                          : ''
                      }
                    </div>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table></div>
      `;

      host.querySelectorAll('[data-att-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = currentSessions.find((x) => x.id === btn.dataset.attId);
          if (!s) return;
          document.getElementById('attSessionId').value = s.id;
          document.getElementById('attStatus').value = s.attendance_status || 'present';
          document.getElementById('attNote').value = s.attendance_note || '';
          document.getElementById('attContent').value = s.content_bullets || '';
          attModal?.show();
        });
      });

      host.querySelectorAll('[data-rep-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = currentSessions.find((x) => x.id === btn.dataset.repId);
          if (!s) return;
          document.getElementById('repSessionId').value = s.id;
          document.getElementById('repBullets').value = s.report?.bullets || s.content_bullets || '';
          document.getElementById('repAiDraft').value = s.report?.ai_draft || '';
          document.getElementById('repFinalText').value = s.report?.final_text || '';
          const locked = s.report?.status === 'sent';
          document.getElementById('repSaveBtn').disabled = locked;
          aiDraftBtn.disabled = locked;
          repModal?.show();
        });
      });
    } catch (err) {
      renderState(host, { type: 'error', title: 'Lỗi tải buổi học', message: err.message, onRetry: loadSessions });
    }
  }

  bindSubmit(attForm, async (e) => {
    e.preventDefault();
    try {
      await tutorService.markAttendance(document.getElementById('attSessionId').value, {
        attendance_status: document.getElementById('attStatus').value,
        attendance_note: document.getElementById('attNote').value,
        content_bullets: document.getElementById('attContent').value,
      });
      attModal?.hide();
      showToast('Đã lưu điểm danh buổi học.', 'success');
      loadSessions();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  aiDraftBtn?.addEventListener('click', async () => {
    const sid = document.getElementById('repSessionId').value;
    const bullets = document.getElementById('repBullets').value;
    setButtonLoading(aiDraftBtn, true, 'Đang tạo...');
    try {
      const res = await tutorService.generateAiReportDraft(sid, bullets);
      document.getElementById('repAiDraft').value = res.data.ai_draft;
      showToast(res.data.ai_mode === 'mock' ? 'Đã tạo bản nháp AI mô phỏng. Hãy đọc lại trước khi lưu.' : 'Đã tạo bản nháp AI. Hãy đọc lại trước khi lưu.', 'info');
      if (!document.getElementById('repFinalText').value.trim()) {
        document.getElementById('repFinalText').value = res.data.ai_draft;
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setButtonLoading(aiDraftBtn, false);
    }
  });

  bindSubmit(repForm, async (e) => {
    e.preventDefault();
    try {
      await tutorService.saveSessionReport(document.getElementById('repSessionId').value, {
        bullets: document.getElementById('repBullets').value,
        ai_draft: document.getElementById('repAiDraft').value,
        final_text: document.getElementById('repFinalText').value,
      });
      repModal?.hide();
      showToast('Đã lưu bản nháp báo cáo và gửi Admin kiểm duyệt.', 'success');
      loadSessions();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  filterSelect?.addEventListener('change', loadSessions);
  loadSessions();
}
