import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, formatCurrencyVND, formatDate, renderStatusBadge } from '../../core/formatters.js';
import { renderState } from '../../core/ui.js';
import { parentService } from '../../services/parent.service.js';

const user = await requireAuth(['parent']);
if (user) {
  initDashboardLayout({ role: 'parent', activeKey: 'invoices', pageTitle: 'Hóa đơn & Học phí' });
  loadMyInvoices();
}

async function loadMyInvoices() {
  const host = document.getElementById('parentInvoicesHost');
  renderState(host, { type: 'loading', title: 'Đang tải danh sách hóa đơn...' });

  try {
    const res = await parentService.getMyInvoices();
    const list = res.data || [];

    if (!list.length) {
      renderState(host, { type: 'empty', title: 'Chưa có hóa đơn học phí nào' });
      return;
    }

    host.innerHTML = list
      .map(
        (inv) => `
        <div class="gs-card p-4 mb-3 small">
          <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 pb-3 border-bottom">
            <div>
              <span class="badge text-bg-light border text-secondary me-1">${escapeHtml(inv.code)}</span>
              <strong class="fs-6">${escapeHtml(inv.student_name)}</strong>
              ${renderStatusBadge('invoice', inv.status)}
              <div class="text-secondary mt-1">${escapeHtml(inv.description)} • Ngày lập: ${formatDate(inv.issued_date)} • Hạn nộp: ${formatDate(inv.due_date)}</div>
            </div>
            <div class="text-end">
              <div>Tổng hóa đơn: <strong>${formatCurrencyVND(inv.amount)}</strong></div>
              <div>Đã thanh toán: <span class="text-success fw-semibold">${formatCurrencyVND(inv.paid_amount)}</span></div>
              <div>Còn lại: <strong class="text-danger">${formatCurrencyVND(inv.remaining_amount)}</strong></div>
            </div>
          </div>

          <div class="row g-3 mt-2">
            <div class="col-md-6">
              <div class="fw-semibold mb-1">Chi tiết các dòng học phí</div>
              <ul class="list-unstyled text-secondary mb-0">
                ${inv.items.map((it) => `<li>• ${escapeHtml(it.description)}: <strong>${formatCurrencyVND(it.amount)}</strong></li>`).join('')}
              </ul>
            </div>
            <div class="col-md-6">
              <div class="fw-semibold mb-1">Lịch sử thanh toán đã ghi nhận</div>
              ${
                inv.payments.length
                  ? `<ul class="list-unstyled text-secondary mb-0">
                      ${inv.payments
                        .map(
                          (p) => `<li>• ${formatDate(p.paid_at)}: <strong>${formatCurrencyVND(p.amount)}</strong> (${p.method === 'transfer' ? 'Chuyển khoản' : 'Tiền mặt'}) ${p.note ? `— ${escapeHtml(p.note)}` : ''}</li>`
                        )
                        .join('')}
                    </ul>`
                  : '<div class="text-secondary">Chưa ghi nhận thanh toán nào.</div>'
              }
            </div>
          </div>

          ${
            inv.remaining_amount > 0
              ? '<div class="alert alert-light border mt-3 mb-0 py-2">Vui lòng chuyển khoản hoặc đóng học phí trực tiếp cho trung tâm kèm mã hóa đơn để Admin đối soát ghi nhận.</div>'
              : ''
          }
        </div>`
      )
      .join('');
  } catch (err) {
    renderState(host, { type: 'error', title: 'Lỗi tải hóa đơn', message: err.message, onRetry: loadMyInvoices });
  }
}