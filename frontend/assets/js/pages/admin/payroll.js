import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, formatCurrencyVND, renderStatusBadge } from '../../core/formatters.js';
import { bindSubmit, confirmAction, renderState, runButtonAction, showToast } from '../../core/ui.js';
import { adminService } from '../../services/admin.service.js';

const user = await requireAuth(['admin']);
if (user) {
  initDashboardLayout({ role: 'admin', activeKey: 'payroll', pageTitle: 'Quản lý Bảng lương gia sư' });
  initPayrollPage();
}

function initPayrollPage() {
  const host = document.getElementById('payrollHost');
  const periodForm = document.getElementById('newPeriodForm');
  const payModalEl = document.getElementById('payrollPayModal');
  const payModal = payModalEl ? new window.bootstrap.Modal(payModalEl) : null;
  const payForm = document.getElementById('payrollPayForm');

  async function loadPayroll() {
    renderState(host, { type: 'loading', title: 'Đang tải kỳ lương...' });
    try {
      const res = await adminService.getPayrollData();
      const { periods, items } = res.data;
      if (!periods.length) return renderState(host, { type: 'empty', title: 'Chưa có kỳ lương' });

      host.innerHTML = periods
        .map((period) => {
          const periodItems = items.filter((item) => item.period_id === period.id);
          return `
            <div class="gs-card p-4 mb-4">
              <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 pb-3 border-bottom">
                <div>
                  <strong class="me-2">Kỳ lương ${escapeHtml(period.period_month.slice(0, 7))}</strong>
                  ${renderStatusBadge('payroll', period.status)}
                </div>
                ${
                  period.status === 'open'
                    ? `<div class="d-flex gap-2"><button type="button" class="btn btn-outline-secondary btn-sm" data-calculate-period="${period.id}">Tính lương</button><button type="button" class="btn btn-outline-primary btn-sm" data-lock-period="${period.id}">Khóa kỳ lương</button></div>`
                    : '<span class="small text-secondary">Đã khóa sổ kỳ lương</span>'
                }
              </div>

              <div class="mt-3">
                ${
                  periodItems.length
                    ? `<div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang"><table class="table table-sm align-middle small">
                        <thead class="table-light">
                          <tr><th>Gia sư</th><th>Buổi / Phút</th><th>Lương gốc</th><th>Điều chỉnh</th><th>Thực nhận</th><th>Chi trả</th><th class="text-end">Thao tác</th></tr>
                        </thead>
                        <tbody>
                          ${periodItems
                            .map(
                              (it) => `
                              <tr>
                                <td class="fw-semibold">${escapeHtml(it.tutor_name)}</td>
                                <td>${it.sessions_count} buổi (${it.total_minutes}p)</td>
                                <td>${formatCurrencyVND(it.gross)}</td>
                                <td>
                                  ${formatCurrencyVND(it.adjustments)}
                                  ${it.note ? `<div class="text-secondary">${escapeHtml(it.note)}</div>` : ''}
                                </td>
                                <td class="fw-bold text-primary">${formatCurrencyVND(it.net_amount)}</td>
                                <td>
                                  ${renderStatusBadge('payroll', it.payment_status)}
                                  ${it.payment_reference ? `<div class="text-secondary">${escapeHtml(it.payment_reference)}</div>` : ''}
                                </td>
                                <td class="text-end">
                                  <div class="d-flex justify-content-end gap-1">
                                    ${
                                      period.status === 'open'
                                        ? `<button type="button" class="btn btn-outline-secondary btn-sm" data-adj-item="${it.id}">Điều chỉnh</button>`
                                        : ''
                                    }
                                    ${
                                      it.payment_status === 'pending' && period.status === 'locked'
                                        ? `<button type="button" class="btn btn-outline-success btn-sm" data-pay-item="${it.id}">Xác nhận trả</button>`
                                        : ''
                                    }
                                  </div>
                                </td>
                              </tr>`
                            )
                            .join('')}
                        </tbody>
                      </table></div>`
                    : '<p class="text-secondary small mb-0">Chưa có khoản lương nào trong kỳ này.</p>'
                }
              </div>
            </div>
          `;
        })
        .join('');

      host.querySelectorAll('[data-calculate-period]').forEach((btn) => {
        btn.addEventListener('click', () => runButtonAction(btn, async () => {
          const { data } = await adminService.calculatePayroll(btn.dataset.calculatePeriod);
          showToast(`Đã tính thêm ${data.added} buổi.`, 'success');
          await loadPayroll();
        }));
      });
      host.querySelectorAll('[data-lock-period]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmAction({
            title: 'Khóa kỳ lương?',
            message: 'Sau khi khóa sẽ không thể chỉnh sửa số liệu điều chỉnh trong kỳ này.',
          });
          if (!ok) return;
          await runButtonAction(btn, async () => {
            await adminService.lockPayrollPeriod(btn.dataset.lockPeriod);
            showToast('Đã khóa kỳ lương.', 'success');
            await loadPayroll();
          });
        });
      });

      host.querySelectorAll('[data-adj-item]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const amount = window.prompt('Nhập số tiền điều chỉnh (+ thưởng hoặc - phạt):', '0');
          if (amount === null) return;
          const note = Number(amount) !== 0 ? window.prompt('Nhập ghi chú lý do điều chỉnh:') : '';
          try {
            await adminService.adjustPayrollItem(btn.dataset.adjItem, { adjustments: amount, note });
            showToast('Đã cập nhật điều chỉnh lương.', 'success');
            loadPayroll();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });

      host.querySelectorAll('[data-pay-item]').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.getElementById('prItemId').value = btn.dataset.payItem;
          payModal?.show();
        });
      });
    } catch (err) {
      renderState(host, { type: 'error', title: 'Lỗi tải bảng lương', message: err.message, onRetry: loadPayroll });
    }
  }

  bindSubmit(periodForm, async (e) => {
    e.preventDefault();
    try {
      await adminService.createPayrollPeriod(document.getElementById('newPeriodMonth').value);
      showToast('Đã tạo kỳ lương mới.', 'success');
      loadPayroll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  bindSubmit(payForm, async (e) => {
    e.preventDefault();
    try {
      await adminService.markPayrollPaid(document.getElementById('prItemId').value, {
        payment_method: document.getElementById('prMethod').value,
        payment_reference: document.getElementById('prRef').value,
      });
      payModal?.hide();
      showToast('Đã xác nhận chi trả lương gia sư.', 'success');
      loadPayroll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  loadPayroll();
}
