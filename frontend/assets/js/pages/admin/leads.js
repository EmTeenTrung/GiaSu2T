import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml } from '../../core/formatters.js';
import { renderState, runButtonAction, showToast } from '../../core/ui.js';
import { adminService } from '../../services/admin.service.js';

const user = await requireAuth(['admin']);
if (user) {
  initDashboardLayout({ role: 'admin', activeKey: 'leads', pageTitle: 'Khách hàng tiềm năng (Leads)' });
  initLeadsPage();
}

function initLeadsPage() {
  const host = document.getElementById('leadsHost');
  const statusFilter = document.getElementById('leadFilterStatus');
  const sourceFilter = document.getElementById('leadFilterSource');

  async function loadLeads() {
    renderState(host, { type: 'loading', title: 'Đang tải danh sách khách tiềm năng...' });
    try {
      const [res, parentResponse] = await Promise.all([
        adminService.getLeads({ status: statusFilter.value, source: sourceFilter.value }),
        adminService.getUsers({ role: 'parent', status: 'active' }),
      ]);
      const list = res.data || [];
      if (!list.length) {
        renderState(host, { type: 'empty', title: 'Chưa có khách hàng tiềm năng nào' });
        return;
      }

      host.innerHTML = `
        <div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang"><table class="table table-hover align-middle small">
          <thead class="table-light">
            <tr><th>Khách hàng</th><th>Môn &amp; Lớp</th><th>Nhu cầu</th><th>Nguồn</th><th>Trạng thái &amp; Ghi chú</th></tr>
          </thead>
          <tbody>
            ${list
              .map(
                (l) => `
                <tr>
                  <td>
                    <div class="fw-semibold">${escapeHtml(l.name)}</div>
                    <div class="text-secondary">${escapeHtml(l.phone)} ${l.email ? `• ${escapeHtml(l.email)}` : ''}</div>
                  </td>
                  <td>${escapeHtml(l.subject_name)} ${l.grade ? `(Lớp ${l.grade})` : ''}</td>
                  <td style="max-width:260px">${escapeHtml(l.need_text || '—')}</td>
                  <td><span class="gs-badge gs-badge-info">${l.source === 'chatbot' ? 'Chatbot' : 'Form web'}</span></td>
                  <td>
                    <div class="d-flex gap-2 align-items-center">
                      <select class="form-select form-select-sm" style="width:140px" data-lead-status="${l.id}">
                        <option value="new" ${l.status === 'new' ? 'selected' : ''}>Mới</option>
                        <option value="contacted" ${l.status === 'contacted' ? 'selected' : ''}>Đã liên hệ</option>
                        <option value="enrolled" ${l.status === 'enrolled' ? 'selected' : ''}>Đã đăng ký</option>
                        <option value="lost" ${l.status === 'lost' ? 'selected' : ''}>Không học</option>
                      </select>
                      <input type="text" class="form-control form-control-sm" placeholder="Ghi chú..." value="${escapeHtml(l.note || '')}" data-lead-note="${l.id}" />
                      <select class="form-select form-select-sm" data-lead-parent="${l.id}" aria-label="Tài khoản phụ huynh đã đăng ký">
                        <option value="">Liên kết phụ huynh (khi đã đăng ký)</option>
                        ${parentResponse.data.map((parent) => `<option value="${parent.id}" ${parent.id === l.converted_user_id ? 'selected' : ''}>${escapeHtml(parent.full_name)}</option>`).join('')}
                      </select>
                      <button type="button" class="btn btn-outline-primary btn-sm" data-save-lead="${l.id}">Lưu</button>
                    </div>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table></div>
      `;

      host.querySelectorAll('[data-save-lead]').forEach((btn) => {
        btn.addEventListener('click', () => runButtonAction(btn, async () => {
          const id = btn.dataset.saveLead;
          const status = host.querySelector(`[data-lead-status="${id}"]`).value;
          const note = host.querySelector(`[data-lead-note="${id}"]`).value;
          const converted_user_id = host.querySelector(`[data-lead-parent="${id}"]`).value || null;
          await adminService.updateLead(id, { status, note, converted_user_id });
          showToast('Đã cập nhật trạng thái khách tiềm năng.', 'success');
          await loadLeads();
        }));
      });
    } catch (err) {
      renderState(host, { type: 'error', title: 'Lỗi tải leads', message: err.message, onRetry: loadLeads });
    }
  }

  [statusFilter, sourceFilter].forEach((el) => el?.addEventListener('change', loadLeads));
  loadLeads();
}
