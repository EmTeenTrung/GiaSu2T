import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml } from '../../core/formatters.js';
import { bindSubmit, renderState, showToast } from '../../core/ui.js';
import { parentService } from '../../services/parent.service.js';

const user = await requireAuth(['parent']);
if (user) {
  initDashboardLayout({ role: 'parent', activeKey: 'reviews', pageTitle: 'Đánh giá gia sư' });
  initReviewsPage();
}

function initReviewsPage() {
  const form = document.getElementById('reviewForm');
  const pairSelect = document.getElementById('revPair');
  const listHost = document.getElementById('parentReviewsHost');

  async function loadData() {
    renderState(listHost, { type: 'loading', title: 'Đang tải danh sách đánh giá...' });
    try {
      const res = await parentService.getReviewData();
      const { pairs, reviews } = res.data;

      pairSelect.innerHTML =
        pairs
          .map((p) => `<option value="${p.tutor_id}|${p.student_id}">${escapeHtml(p.tutor_name)} — dạy ${escapeHtml(p.student_name)} (${escapeHtml(p.subject_name)})</option>`)
          .join('') || '<option value="">Chưa có lớp học để đánh giá</option>';

      if (!reviews.length) {
        renderState(listHost, { type: 'empty', title: 'Bạn chưa gửi đánh giá nào' });
        return;
      }

      listHost.innerHTML = reviews
        .map(
          (r) => `
          <div class="border rounded p-3 mb-2 small">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <strong>Gia sư ${escapeHtml(r.tutor_name)}</strong>
              <span class="text-warning fw-bold">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)} (${r.rating}/5)</span>
            </div>
            <div class="text-secondary mb-1">Học sinh: ${escapeHtml(r.student_name)} • Tháng ${escapeHtml(r.period_month.slice(0, 7))}</div>
            <div>${escapeHtml(r.comment || 'Không có nhận xét.')}</div>
          </div>`
        )
        .join('');
    } catch (err) {
      renderState(listHost, { type: 'error', title: 'Lỗi tải đánh giá', message: err.message, onRetry: loadData });
    }
  }

  bindSubmit(form, async (e) => {
    e.preventDefault();
    const pairVal = pairSelect.value;
    if (!pairVal) return showToast('Chưa có gia sư để đánh giá.', 'warning');
    const [tutor_id, student_id] = pairVal.split('|');

    try {
      await parentService.submitReview({
        tutor_id,
        student_id,
        rating: document.getElementById('revRating').value,
        month_ym: document.getElementById('revMonth').value,
        comment: document.getElementById('revComment').value,
      });
      document.getElementById('revComment').value = '';
      showToast('Đã gửi đánh giá gia sư thành công.', 'success');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  loadData();
}