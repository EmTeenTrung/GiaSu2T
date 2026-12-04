import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, formatCurrencyVND, formatDateTime, renderStatusBadge } from '../../core/formatters.js';
import { renderState } from '../../core/ui.js';
import { tutorService } from '../../services/tutor.service.js';

const user = await requireAuth(['tutor']);
if (user) {
  initDashboardLayout({ role: 'tutor', activeKey: 'payroll', pageTitle: 'Thu nhập & Bảng lương' });
  loadTutorPayroll();
}

async function loadTutorPayroll() {
  const host = document.getElementById('tutorPayrollHost');
  renderState(host, { type: 'loading', title: 'Đang tải bảng lương của bạn...' });

  try {
    const res = await tutorService.getMyPayroll();
    const list = res.data || [];

    if (!list.length) {
      renderState(host, { type: 'empty', title: 'Chưa có kỳ lương nào được ghi nhận' });
      return;
    }

    host.innerHTML = list
      .map(
        (it) => `
        <div class="gs-card p-4 mb-3 small">
          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 pb-3 border-bottom">
            <div>
              <strong class="fs-6 me-2">Kỳ lương ${escapeHtml(it.period_month.slice(0, 7))}</strong>
              ${renderStatusBadge('payroll', it.period_status)}
              ${renderStatusBadge('payroll', it.payment_status)}
            </div>
            <div class="fs-5 fw-bold text-primary">Thực nhận: ${formatCurrencyVND(it.net_amount)}</div>
          </div>

          <div class="row g-3 my-2">
            <div class="col-md-3"><span class="text-secondary">Số buổi / phút:</span> <strong>${it.sessions_count} buổi (${it.total_minutes}p)</strong></div>
            <div class="col-md-3"><span class="text-secondary">Đơn giá áp dụng:</span> <strong>${formatCurrencyVND(it.rate)}/h</strong></div>
            <div class="col-md-3"><span class="text-secondary">Lương gốc:</span> <strong>${formatCurrencyVND(it.gross)}</strong></div>
            <div class="col-md-3"><span class="text-secondary">Điều chỉnh:</span> <strong>${formatCurrencyVND(it.adjustments)}</strong></div>
          </div>

          ${it.note ? `<div class="text-secondary mb-2">Ghi chú điều chỉnh: ${escapeHtml(it.note)}</div>` : ''}
          ${
            it.payment_status === 'paid'
              ? `<div class="alert alert-success py-2 px-3 mb-2">
                   Đã thanh toán qua <strong>${it.payment_method === 'transfer' ? 'Chuyển khoản' : 'Tiền mặt'}</strong> lúc ${formatDateTime(it.paid_at)} • Mã tham chiếu: <code>${escapeHtml(it.payment_reference)}</code>
                 </div>`
              : ''
          }

          ${
            it.details.length
              ? `<div class="mt-2 pt-2 border-top">
                   <div class="fw-semibold mb-1">Chi tiết buổi tính lương (${it.details.length})</div>
                   <ul class="list-unstyled text-secondary mb-0">
                     ${it.details
                       .map((d) => `<li>• Buổi #${d.session_id} (${d.minutes} phút): <strong>${formatCurrencyVND(d.amount)}</strong> — ${escapeHtml(d.note || '')}</li>`)
                       .join('')}
                   </ul>
                 </div>`
              : ''
          }
        </div>`
      )
      .join('');
  } catch (err) {
    renderState(host, { type: 'error', title: 'Lỗi tải bảng lương', message: err.message, onRetry: loadTutorPayroll });
  }
}