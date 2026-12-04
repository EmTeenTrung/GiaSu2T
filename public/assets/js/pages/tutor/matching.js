import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, formatDateTime } from '../../core/formatters.js';
import { confirmAction, renderState, showToast } from '../../core/ui.js';
import { tutorService } from '../../services/tutor.service.js';

const user = await requireAuth(['tutor']);
if (user) {
  initDashboardLayout({ role: 'tutor', activeKey: 'matching', pageTitle: 'Đề xuất ghép lớp' });
  loadProposals();
}

async function loadProposals() {
  const host = document.getElementById('tutorMatchingHost');
  renderState(host, { type: 'loading', title: 'Đang tải đề xuất ghép lớp...' });

  try {
    const res = await tutorService.getMatchProposals();
    const list = res.data || [];

    if (!list.length) {
      renderState(host, {
        type: 'empty',
        title: 'Chưa có đề xuất ghép lớp nào',
        message: 'Khi phụ huynh chọn bạn từ gợi ý đã duyệt, đề xuất sẽ hiển thị tại đây để bạn xác nhận.',
      });
      return;
    }

    host.innerHTML = list
      .map(
        (p) => `
        <div class="gs-card p-4 mb-3">
          <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 pb-3 border-bottom">
            <div>
              <h2 class="h6 fw-bold mb-1">
                Đề xuất #${p.id}: ${escapeHtml(p.subject_name)} Lớp ${escapeHtml(p.grade)} — HS ${escapeHtml(p.student_name)}
              </h2>
              <div class="small text-secondary">
                Hình thức: ${p.mode === 'online' ? 'Online' : `Tại nhà (${escapeHtml(p.district_name)})`} • ${p.sessions_per_week} buổi/tuần • Điểm phù hợp: <strong>${p.total_score}/100</strong>
              </div>
            </div>
            <div>
              ${
                p.confirmed_at
                  ? '<span class="gs-badge gs-badge-success">Bạn đã xác nhận</span>'
                  : '<span class="gs-badge gs-badge-warning">Chờ bạn xác nhận</span>'
              }
            </div>
          </div>
          <p class="small text-secondary my-3">${escapeHtml(p.ai_explanation || '')}</p>
          <div class="d-flex justify-content-between align-items-center small">
            <span class="text-secondary">Phụ huynh chọn lúc: ${formatDateTime(p.selected_at)}</span>
            ${
              !p.confirmed_at
                ? `<div class="d-flex gap-2">
                     <button type="button" class="btn gs-btn-primary btn-sm" data-respond-id="${p.id}" data-accept="true">Xác nhận nhận lớp</button>
                   </div>`
                : `<span class="text-success fw-medium">Đã xác nhận lúc ${formatDateTime(p.confirmed_at)}</span>`
            }
          </div>
        </div>`
      )
      .join('');

    host.querySelectorAll('[data-respond-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const accept = btn.dataset.accept === 'true';
        const ok = await confirmAction({
          title: accept ? 'Xác nhận nhận lớp?' : 'Từ chối đề xuất này?',
          message: accept
            ? 'Sau khi xác nhận, Admin sẽ tiến hành tạo lớp chính thức.'
            : 'Bạn có chắc muốn từ chối đề xuất ghép lớp này?',
          confirmVariant: accept ? 'primary' : 'danger',
        });
        if (!ok) return;

        try {
          await tutorService.respondMatchProposal(btn.dataset.respondId, accept);
          showToast(accept ? 'Đã xác nhận nhận lớp.' : 'Đã từ chối đề xuất.', 'success');
          loadProposals();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  } catch (err) {
    renderState(host, { type: 'error', title: 'Lỗi tải đề xuất', message: err.message, onRetry: loadProposals });
  }
}