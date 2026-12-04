import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, formatCurrencyVND, renderStatusBadge } from '../../core/formatters.js';
import { renderState, runButtonAction, showToast } from '../../core/ui.js';
import { adminService } from '../../services/admin.service.js';

const user = await requireAuth(['admin']);
if (user) {
  initDashboardLayout({ role: 'admin', activeKey: 'matching', pageTitle: 'Quản lý Ghép gia sư' });
  initMatchingPage();
}

function initMatchingPage() {
  const host = document.getElementById('matchingHost');

  async function loadMatching() {
    renderState(host, { type: 'loading', title: 'Đang tải danh sách yêu cầu ghép gia sư...' });
    try {
      const res = await adminService.getMatchingData();
      const requests = res.data || [];
      if (!requests.length) {
        renderState(host, { type: 'empty', title: 'Chưa có yêu cầu tìm gia sư nào' });
        return;
      }

      host.innerHTML = requests
        .map(
          (mr) => `
          <div class="gs-card p-4 mb-3">
            <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 pb-3 border-bottom">
              <div>
                <h2 class="h6 fw-bold mb-1">
                  Yêu cầu #${mr.id}: ${escapeHtml(mr.subject_name)} Lớp ${mr.grade} — HS ${escapeHtml(mr.student_name)}
                </h2>
                <div class="small text-secondary">
                  PH: ${escapeHtml(mr.parent_name)} • Hình thức: ${mr.mode === 'online' ? 'Online' : `Tại nhà (${escapeHtml(mr.district_name)})`} • Ngân sách: <strong>${formatCurrencyVND(mr.budget_per_hour)}/h</strong> (tối đa +10%)
                </div>
              </div>
              <div class="d-flex align-items-center gap-2">
                ${renderStatusBadge('request', mr.status === 'new' ? 'pending' : mr.status)}
                ${
                  ['new', 'matched'].includes(mr.status) && !mr.suggestions.some((row) => row.selected_at)
                    ? `<button type="button" class="btn gs-btn-primary btn-sm" data-gen-match="${mr.id}">
                         <i class="fa-solid fa-wand-magic-sparkles me-1"></i>Tạo gợi ý ghép
                       </button>`
                    : ''
                }
              </div>
            </div>

            <div class="mt-3">
              ${
                mr.suggestions.length
                  ? `<div class="row g-3">
                      ${mr.suggestions
                        .map(
                          (s) => `
                          <div class="col-md-4">
                            <div class="border rounded p-3 h-100 d-flex flex-column justify-content-between">
                              <div>
                                <div class="d-flex justify-content-between align-items-center mb-1">
                                  <span class="fw-bold small">Top #${s.rank_no} • ${escapeHtml(s.tutor_name)}</span>
                                  <span class="badge text-bg-primary">${s.total_score}đ</span>
                                </div>
                                <div class="small text-secondary mb-2">Giá đề xuất: ${formatCurrencyVND(s.tutor_rate)}/h</div>
                                <p class="small text-secondary mb-2">${escapeHtml(s.ai_explanation || '')}</p>
                              </div>
                              <div class="d-flex justify-content-between align-items-center pt-2 border-top small">
                                ${renderStatusBadge('request', s.status === 'proposed' ? 'pending' : s.status)}
                                ${
                                  s.status === 'proposed'
                                    ? `<div class="d-flex gap-1">
                                         <button type="button" class="btn btn-outline-success btn-sm" data-rev-sug="${s.id}" data-status="approved">Duyệt</button>
                                         <button type="button" class="btn btn-outline-danger btn-sm" data-rev-sug="${s.id}" data-status="rejected">Từ chối</button>
                                       </div>`
                                    : `<span class="text-secondary">${s.confirmed_at ? 'Gia sư đã xác nhận' : s.selected_at ? 'PH đã chọn' : ''}</span>`
                                }
                              </div>
                            </div>
                          </div>`
                        )
                        .join('')}
                    </div>`
                  : '<p class="text-secondary small mb-0">Chưa có gợi ý gia sư. Nhấn "Tạo gợi ý ghép" để lọc ứng viên đạt chuẩn.</p>'
              }
            </div>
          </div>`
        )
        .join('');

      host.querySelectorAll('[data-gen-match]').forEach((btn) => {
        btn.addEventListener('click', () => runButtonAction(btn, async () => {
          const { data: count } = await adminService.generateMatchSuggestions(btn.dataset.genMatch);
          showToast(count ? `Đã tạo ${count} đề xuất gia sư.` : 'Chưa tìm thấy gia sư phù hợp.', count ? 'success' : 'info');
          await loadMatching();
        }));
      });

      host.querySelectorAll('[data-rev-sug]').forEach((btn) => {
        btn.addEventListener('click', () => runButtonAction(btn, async () => {
          await adminService.reviewSuggestion(btn.dataset.revSug, btn.dataset.status);
          showToast('Đã cập nhật trạng thái đề xuất.', 'success');
          await loadMatching();
        }));
      });
    } catch (err) {
      renderState(host, { type: 'error', title: 'Lỗi tải ghép gia sư', message: err.message, onRetry: loadMatching });
    }
  }

  loadMatching();
}
