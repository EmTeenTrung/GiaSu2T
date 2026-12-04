import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { formatChangeType, escapeHtml, formatDateTime, renderStatusBadge } from '../../core/formatters.js';
import { renderState, runButtonAction, showToast } from '../../core/ui.js';
import { adminService } from '../../services/admin.service.js';

const user = await requireAuth(['admin']);
if (user) {
  initDashboardLayout({ role: 'admin', activeKey: 'change-requests', pageTitle: 'Yêu cầu đổi lịch & Báo cáo buổi học' });
  initOperationsPage();
}

function initOperationsPage() {
  const crHost = document.getElementById('adminCrHost');
  const repHost = document.getElementById('adminReportsHost');

  async function loadOperations() {
    renderState(crHost, { type: 'loading', title: 'Đang tải dữ liệu vận hành...' });
    try {
      const res = await adminService.getOperationsData();
      const { changeRequests, reports } = res.data;

      crHost.innerHTML = changeRequests.length
        ? `<div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang"><table class="table table-hover align-middle small">
            <thead class="table-light">
              <tr><th>Lớp &amp; Buổi gốc</th><th>Người gửi &amp; Loại</th><th>Đề xuất mới &amp; Lý do</th><th>Trạng thái</th><th class="text-end">Xử lý</th></tr>
            </thead>
            <tbody>
              ${changeRequests
                .map(
                  (cr) => `
                  <tr>
                    <td>
                      <div class="fw-semibold">${escapeHtml(cr.class_name)}</div>
                      <div class="text-secondary">${formatDateTime(cr.session_start_at)}</div>
                    </td>
                    <td>
                      <div>${escapeHtml(cr.requester_name)}</div>
                      <span class="gs-badge gs-badge-info">${formatChangeType(cr.type)}</span>
                    </td>
                    <td>
                      <div>${cr.proposed_start_at ? `Giờ mới: ${formatDateTime(cr.proposed_start_at)}` : 'Xin nghỉ buổi'}</div>
                      <div class="text-secondary">${escapeHtml(cr.reason)}</div>
                    </td>
                    <td>${renderStatusBadge('request', cr.status)}</td>
                    <td class="text-end">
                      ${
                        cr.status === 'pending'
                          ? `<div class="d-flex justify-content-end gap-1">
                               <button type="button" class="btn btn-outline-success btn-sm" data-cr-id="${cr.id}" data-cr-act="approved">Duyệt</button>
                               <button type="button" class="btn btn-outline-danger btn-sm" data-cr-id="${cr.id}" data-cr-act="rejected">Từ chối</button>
                             </div>`
                          : '<span class="text-secondary">Đã xử lý</span>'
                      }
                    </td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table></div>`
        : '<p class="text-secondary small mb-0">Chưa có yêu cầu đổi lịch nào.</p>';

      repHost.innerHTML = reports.length
        ? reports
            .map(
              (r) => `
              <div class="border rounded p-3 mb-3 small">
                <div class="d-flex justify-content-between align-items-center mb-2">
                  <div>
                    <strong>HS: ${escapeHtml(r.student_name)}</strong> • Gia sư: ${escapeHtml(r.tutor_name)} • Buổi ${formatDateTime(r.session_start_at)}
                  </div>
                  ${renderStatusBadge('report', r.status)}
                </div>
                <div class="text-secondary mb-2">Ghi chú gia sư: ${escapeHtml(r.bullets)}</div>
                <textarea class="form-control form-control-sm mb-2" rows="2" readonly aria-label="Nội dung báo cáo">${escapeHtml(r.final_text || '')}</textarea>
                <div class="d-flex gap-2 justify-content-end">
                  ${r.status === 'draft' && r.final_text ? `<button type="button" class="btn btn-outline-primary btn-sm" data-rep-id="${r.id}" data-rep-act="approve">Duyệt</button>` : ''}
                  ${r.status === 'draft' && !r.final_text ? '<span class="text-secondary">Chờ gia sư hoàn thiện nội dung</span>' : ''}
                  ${r.status === 'approved' ? `<button type="button" class="btn gs-btn-primary btn-sm" data-rep-id="${r.id}" data-rep-act="send">Gửi phụ huynh</button>` : ''}
                </div>
              </div>`
            )
            .join('')
        : '<p class="text-secondary small mb-0">Chưa có báo cáo buổi học nào.</p>';

      crHost.querySelectorAll('[data-cr-id]').forEach((btn) => {
        btn.addEventListener('click', () => runButtonAction(btn, async () => {
            await adminService.handleChangeRequest(btn.dataset.crId, {
              status: btn.dataset.crAct,
              handled_note: btn.dataset.crAct === 'approved' ? 'Admin đã duyệt' : 'Admin từ chối',
            });
            showToast('Đã xử lý yêu cầu đổi lịch.', 'success');
            await loadOperations();
        }));
      });

      repHost.querySelectorAll('[data-rep-id]').forEach((btn) => {
        btn.addEventListener('click', () => runButtonAction(btn, async () => {
          const action = btn.dataset.repAct;
          await adminService.reviewSessionReport(btn.dataset.repId, { action });
          showToast(action === 'send' ? 'Đã gửi báo cáo tới phụ huynh.' : 'Đã duyệt báo cáo.', 'success');
          await loadOperations();
        }));
      });
    } catch (err) {
      renderState(crHost, { type: 'error', title: 'Lỗi tải dữ liệu', message: err.message, onRetry: loadOperations });
    }
  }

  loadOperations();
}
