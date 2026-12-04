import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, formatCurrencyVND, formatDate, renderStatusBadge } from '../../core/formatters.js';
import { renderState, runButtonAction, setButtonLoading, showToast } from '../../core/ui.js';
import { adminService } from '../../services/admin.service.js';
import { dateInVietnam, localDateTimeVN } from '../../services/data-adapters.js';

const user = await requireAuth(['admin']);
if (user) {
  initDashboardLayout({ role: 'admin', activeKey: 'invoices', pageTitle: 'Quản lý Hóa đơn & Thanh toán' });
  initInvoicesPage();
}

function initInvoicesPage() {
  const host = document.getElementById('invoicesHost');
  const unbilledHost = document.getElementById('unbilledSessionsHost');
  const createForm = document.getElementById('createInvoiceForm');
  const payModalEl = document.getElementById('paymentModal');
  const payModal = payModalEl ? new window.bootstrap.Modal(payModalEl) : null;
  const payForm = document.getElementById('paymentForm');
  const dueDate = document.getElementById('invDueDate');
  dueDate.value = dateInVietnam();

  let unbilled = [];
  let invoiceData = null;
  const classFilter = document.getElementById('invoiceClass');
  const monthFilter = document.getElementById('invoiceMonth');
  monthFilter.value = dateInVietnam().slice(0, 7);
  classFilter.addEventListener('change', () => loadInvoices(false));
  monthFilter.addEventListener('change', () => loadInvoices(false));
  document.getElementById('selectMonthSessions').addEventListener('click', () => {
    if (!classFilter.value) return showToast('Chọn một lớp trước để tránh lập hóa đơn lẫn lớp.', 'warning');
    unbilledHost.querySelectorAll('input').forEach((input) => { input.checked = true; });
  });

  async function loadInvoices(refresh = true) {
    renderState(host, { type: 'loading', title: 'Đang tải danh sách hóa đơn...' });
    try {
      if (refresh || !invoiceData) {
        invoiceData = (await adminService.getInvoicesData()).data;
        const selected = classFilter.value;
        classFilter.innerHTML = '<option value="">Tất cả lớp</option>' + invoiceData.classes.map((row) =>
          `<option value="${row.id}">${escapeHtml(row.name)}</option>`).join('');
        classFilter.value = selected;
      }
      const invoices = invoiceData.invoices.filter((row) =>
        (!classFilter.value || row.class_id === classFilter.value) &&
        (!monthFilter.value || row.study_months.includes(monthFilter.value)));
      unbilled = invoiceData.unbilledSessions.filter((row) =>
        (!classFilter.value || row.class_id === classFilter.value) &&
        (!monthFilter.value || row.start_at.slice(0, 7) === monthFilter.value));

      unbilledHost.innerHTML = unbilled.length
        ? unbilled
            .map(
              (s) => `
              <div class="form-check small">
                <input class="form-check-input" type="checkbox" name="unbilledSession" id="ub_${s.id}" value="${s.id}" data-class="${s.class_id}" />
                <label class="form-check-label" for="ub_${s.id}">
                  HS ${escapeHtml(s.student_name)} — ${escapeHtml(s.class_name)} (${formatDate(s.start_at)}) — <strong>${formatCurrencyVND(s.price_per_session)}</strong>
                </label>
              </div>`
            )
            .join('')
        : '<span class="text-secondary small">Không có buổi chưa lập hóa đơn trong phạm vi đã chọn.</span>';

      if (!invoices.length) {
        renderState(host, { type: 'empty', title: 'Không có hóa đơn trong lớp/tháng đã chọn' });
        return;
      }

      host.innerHTML = invoices
        .map(
          (inv) => `
          <div class="gs-card p-4 mb-3 small">
            <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 pb-2 border-bottom">
              <div>
                <span class="badge text-bg-light border text-secondary me-1">${escapeHtml(inv.code)}</span>
                <strong>${escapeHtml(inv.student_name)}</strong> (PH: ${escapeHtml(inv.parent_name)})
                ${renderStatusBadge('invoice', inv.status)}
                <div class="text-secondary mt-1">${escapeHtml(inv.description)} • Hạn: ${formatDate(inv.due_date)}</div>
              </div>
              <div class="text-end">
                <div>Tổng: <strong>${formatCurrencyVND(inv.amount)}</strong> | Đã thu: <span class="text-success">${formatCurrencyVND(inv.paid_amount)}</span></div>
                <div>Còn nợ: <strong class="text-danger">${formatCurrencyVND(inv.remaining_amount)}</strong></div>
              </div>
            </div>

            <div class="row g-3 mt-2">
              <div class="col-md-6">
                <div class="fw-semibold mb-1">Chi tiết dòng phí (${inv.items.length})</div>
                <ul class="list-unstyled mb-0 text-secondary">
                  ${inv.items.map((it) => `<li>• ${escapeHtml(it.description)}: ${formatCurrencyVND(it.amount)}</li>`).join('')}
                </ul>
              </div>
              <div class="col-md-6">
                <div class="fw-semibold mb-1">Lịch sử thanh toán (${inv.payments.length})</div>
                ${
                  inv.payments.length
                    ? inv.payments
                        .map((p) => `<div class="text-secondary">• ${formatDate(p.paid_at)}: <strong>${formatCurrencyVND(p.amount)}</strong> (${p.method === 'transfer' ? 'Chuyển khoản' : 'Tiền mặt'}) ${p.is_void ? '· Đã vô hiệu' : `<button type="button" class="btn btn-outline-danger btn-sm" data-void-payment="${p.id}">Vô hiệu khoản thu</button>`}</div>`)
                        .join('')
                    : '<div class="text-secondary">Chưa có giao dịch thanh toán.</div>'
                }
              </div>
            </div>

            ${
              inv.status !== 'void' && inv.status !== 'paid'
                ? `<div class="d-flex justify-content-end gap-2 mt-3 pt-2 border-top">
                     <button type="button" class="btn btn-outline-success btn-sm" data-pay-inv="${inv.id}" data-max="${inv.remaining_amount}">Ghi nhận thanh toán</button>
                     <button type="button" class="btn btn-outline-danger btn-sm" data-void-inv="${inv.id}">Hủy (Void)</button>
                   </div>`
                : adminService.pendingPayment(inv.id)
                ? `<button type="button" class="btn btn-outline-primary btn-sm mt-3" data-pay-inv="${inv.id}">Kiểm tra lại khoản thu vừa gửi</button>`
                : inv.void_reason
                ? `<div class="text-danger mt-2">Lý do hủy: ${escapeHtml(inv.void_reason)}</div>`
                : ''
            }
          </div>`
        )
        .join('');

      host.querySelectorAll('[data-pay-inv]').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.getElementById('payInvoiceId').value = btn.dataset.payInv;
          const pending = adminService.pendingPayment(btn.dataset.payInv);
          document.getElementById('payAmount').value = pending?.amount ?? btn.dataset.max;
          document.getElementById('payMethod').value = pending?.method ?? 'transfer';
          document.getElementById('payNote').value = pending?.note ?? '';
          document.getElementById('payAt').value = pending?.paymentTime || localDateTimeVN();
          payModal?.show();
        });
      });

      host.querySelectorAll('[data-void-payment]').forEach((button) => {
        button.addEventListener('click', () => {
          const reason = window.prompt('Nhập lý do vô hiệu khoản thu sai:');
          if (!reason?.trim()) return;
          return runButtonAction(button, async () => {
            await adminService.voidPayment(button.dataset.voidPayment, reason);
            showToast('Đã vô hiệu khoản thu.', 'success');
            await loadInvoices();
          });
        });
      });

      host.querySelectorAll('[data-void-inv]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const reason = window.prompt('Nhập lý do hủy hóa đơn (void ≠ hoàn tiền):');
          if (!reason) return;
          await runButtonAction(btn, async () => {
            await adminService.voidInvoice(btn.dataset.voidInv, reason);
            showToast('Đã hủy hóa đơn.', 'success');
            await loadInvoices();
          });
        });
      });
    } catch (err) {
      unbilledHost.textContent = 'Chưa tải được danh sách buổi học. Vui lòng thử lại.';
      invoiceData = null;
      renderState(host, { type: 'error', title: 'Lỗi tải hóa đơn', message: err.message, onRetry: loadInvoices });
    }
  }

  createForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const checked = Array.from(document.querySelectorAll('input[name="unbilledSession"]:checked'));
    if (!checked.length) return showToast('Vui lòng chọn buổi học cần xuất hóa đơn.', 'warning');
    const classIds = new Set(checked.map((c) => c.dataset.class));
    if (classIds.size > 1) return showToast('Các buổi trong một hóa đơn phải thuộc cùng lớp.', 'warning');
    const button = createForm.querySelector('button[type="submit"]');
    if (button.disabled) return;
    setButtonLoading(button, true);

    try {
      await adminService.createInvoiceFromSessions({
        class_id: [...classIds][0],
        description: document.getElementById('invDesc').value || (monthFilter.value ? 'Học phí tháng ' + monthFilter.value : ''),
        due_date: document.getElementById('invDueDate').value,
        session_ids: checked.map((c) => c.value),
      });
      const selectedClass = classFilter.value;
      const selectedMonth = monthFilter.value;
      createForm.reset();
      classFilter.value = selectedClass;
      monthFilter.value = selectedMonth;
      dueDate.value = dateInVietnam();
      showToast('Đã tạo hóa đơn mới.', 'success');
      loadInvoices();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setButtonLoading(button, false);
    }
  });

  payForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = payForm.querySelector('button[type="submit"]');
    if (button.disabled) return;
    setButtonLoading(button, true);
    try {
      await adminService.recordPayment(document.getElementById('payInvoiceId').value, {
        amount: document.getElementById('payAmount').value,
        method: document.getElementById('payMethod').value,
        note: document.getElementById('payNote').value,
        paymentTime: document.getElementById('payAt').value,
      });
      payModal?.hide();
      showToast('Đã ghi nhận thanh toán.', 'success');
      loadInvoices();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setButtonLoading(button, false);
    }
  });

  loadInvoices();
}
