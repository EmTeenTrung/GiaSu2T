import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, formatCurrencyVND, renderStatusBadge } from '../../core/formatters.js';
import { renderState, setButtonLoading, showToast } from '../../core/ui.js';
import { adminService } from '../../services/admin.service.js';

const user = await requireAuth(['admin']);
if (user) {
  initDashboardLayout({ role: 'admin', activeKey: 'tutors', pageTitle: 'Quản lý & Duyệt gia sư' });
  initTutorsAdmin();
}

function initTutorsAdmin() {
  const host = document.getElementById('adminTutorsHost');
  const statusEl = document.getElementById('adminTutorStatus');
  const kwEl = document.getElementById('adminTutorKw');
  const filterForm = document.getElementById('adminTutorFilterForm');
  const modalEl = document.getElementById('tutorReviewModal');
  const modal = modalEl ? new window.bootstrap.Modal(modalEl) : null;
  const reviewForm = document.getElementById('tutorReviewForm');

  let currentList = [];

  async function loadTutors() {
    renderState(host, { type: 'loading', title: 'Đang tải danh sách gia sư...' });
    try {
      const res = await adminService.getTutors({ status: statusEl.value, keyword: kwEl.value });
      currentList = res.data || [];
      if (!currentList.length) {
        renderState(host, { type: 'empty', title: 'Không có hồ sơ gia sư phù hợp' });
        return;
      }

      host.innerHTML = `
        <div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang">
          <table class="table table-hover align-middle small">
            <thead class="table-light">
              <tr>
                <th>Gia sư</th>
                <th>Môn &amp; Khu vực</th>
                <th>Giá đề xuất / Chi trả nội bộ</th>
                <th>Đánh giá</th>
                <th>Trạng thái HS</th>
                <th class="text-end">Xử lý</th>
              </tr>
            </thead>
            <tbody>
              ${currentList
                .map(
                  (t) => `
                  <tr>
                    <td>
                      <div class="fw-semibold">${escapeHtml(t.full_name)}</div>
                      <div class="text-secondary">${escapeHtml(t.education)} (${t.years_experience} năm)</div>
                    </td>
                    <td>
                      <div>${t.subjects.map((s) => `<span class="gs-badge gs-badge-primary me-1">${escapeHtml(s.name)}</span>`).join('')}</div>
                      <div class="text-secondary mt-1">${escapeHtml(t.district_name)}, ${escapeHtml(t.ward_name)}</div>
                    </td>
                    <td>
                      <div>Thu: <strong>${formatCurrencyVND(t.hourly_rate)}</strong>/h</div>
                      <div class="text-secondary">Trả: ${formatCurrencyVND(t.pay_rate_per_hour)}/h</div>
                    </td>
                    <td>${t.rating_avg.toFixed(1)} <i class="fa-solid fa-star text-warning"></i> (${t.rating_count})</td>
                    <td>
                      ${renderStatusBadge('tutor', t.status)}
                      ${t.rejection_reason ? `<div class="text-danger mt-1">${escapeHtml(t.rejection_reason)}</div>` : ''}
                    </td>
                    <td class="text-end">
                      <button type="button" class="btn btn-outline-primary btn-sm" data-open-review="${t.id}">
                        Xem &amp; Duyệt
                      </button>
                    </td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;

      host.querySelectorAll('[data-open-review]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const t = currentList.find((x) => x.id === btn.dataset.openReview);
          if (!t || !modal) return;
          document.getElementById('revTutorId').value = t.id;
          document.getElementById('revTutorSummary').textContent = `${t.full_name} — ${t.education || 'Chưa cập nhật trình độ'} (${t.email} | ${t.phone || 'Chưa có số điện thoại'})`;
          document.getElementById('revTutorStatus').value = t.status;
          document.getElementById('revPayRate').value = t.pay_rate_per_hour;
          document.getElementById('revError').textContent = '';
          document.getElementById('revRejectReason').value = t.rejection_reason || '';
          modal.show();
        });
      });
    } catch (err) {
      renderState(host, { type: 'error', title: 'Lỗi tải gia sư', message: err.message, onRetry: loadTutors });
    }
  }

  reviewForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById('revSaveBtn');
    if (saveBtn.disabled) return;
    document.getElementById('revError').textContent = '';
    const tutorId = document.getElementById('revTutorId').value;
    const status = document.getElementById('revTutorStatus').value;
    const pay_rate_per_hour = document.getElementById('revPayRate').value;
    const rejection_reason = document.getElementById('revRejectReason').value;

    setButtonLoading(saveBtn, true, 'Đang lưu...');
    try {
      await adminService.reviewTutor(tutorId, { status, pay_rate_per_hour, rejection_reason });
      modal?.hide();
      showToast('Đã cập nhật hồ sơ gia sư.', 'success');
      loadTutors();
    } catch (err) {
      document.getElementById('revError').textContent = err.message;
      showToast(err.message, 'error');
    } finally {
      setButtonLoading(saveBtn, false);
    }
  });

  filterForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    loadTutors();
  });
  statusEl?.addEventListener('change', loadTutors);
  loadTutors();
}
