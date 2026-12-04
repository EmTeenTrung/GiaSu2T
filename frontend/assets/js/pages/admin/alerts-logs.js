import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, formatDateTime } from '../../core/formatters.js';
import { renderState, runButtonAction, showToast } from '../../core/ui.js';
import { adminService } from '../../services/admin.service.js';

const user = await requireAuth(['admin']);
if (user) {
  initDashboardLayout({ role: 'admin', activeKey: 'alerts', pageTitle: 'Cảnh báo, Đánh giá, AI & Nhật ký' });
  initAlertsLogs();
}

function initAlertsLogs() {
  const risksHost = document.getElementById('risksHost');
  const reviewsHost = document.getElementById('reviewsHost');
  const aiHost = document.getElementById('aiUsageHost');
  const logsHost = document.getElementById('auditLogsHost');

  async function loadAll() {
    renderState(risksHost, { type: 'loading', title: 'Đang tải dữ liệu giám sát...' });
    try {
      const res = await adminService.getAlertsAndLogsData();
      const { studentRisks, alertContacts, reviews, aiUsage, auditLogs } = res.data;

      risksHost.innerHTML = `
        <div class="gs-table-wrap mb-3"><table class="table table-sm align-middle small">
          <thead class="table-light"><tr><th>Học sinh</th><th>Phụ huynh</th><th>Điểm đã ghi</th><th>Mức độ</th><th class="text-end">Ghi nhận liên hệ</th></tr></thead>
          <tbody>
            ${studentRisks
              .map(
                (r) => `
                <tr>
                  <td class="fw-semibold">${escapeHtml(r.student_name)}</td>
                  <td>${escapeHtml(r.parent_name)} (${escapeHtml(r.parent_phone)})</td>
                  <td><strong>${r.risk_score == null ? 'Chưa ghi' : r.risk_score + '/100'}</strong></td>
                  <td><span class="gs-badge ${r.risk_level === 'high' ? 'gs-badge-danger' : r.risk_level === 'medium' ? 'gs-badge-warning' : 'gs-badge-muted'}">${r.risk_level || '—'}</span></td>
                  <td class="text-end">
                    <button type="button" class="btn btn-outline-primary btn-sm" data-contact-st="${r.student_id}" data-score="${r.risk_score ?? ''}" ${r.parent_user_id ? '' : 'disabled'}>
                      Ghi nhận đã liên hệ
                    </button>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table></div>
        <h3 class="h6 fw-bold mb-2">Lịch sử liên hệ cảnh báo</h3>
        <ul class="list-unstyled small text-secondary mb-0">
          ${alertContacts.map((ac) => `<li>• ${formatDateTime(ac.contacted_at)} — HS <strong>${escapeHtml(ac.student_name)}</strong> (${ac.contact_method}): ${escapeHtml(ac.note || '')}</li>`).join('') || '<li>Chưa có lịch sử liên hệ.</li>'}
        </ul>
      `;

      risksHost.querySelectorAll('[data-contact-st]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const score = window.prompt('Nhập điểm nguy cơ do trung tâm đánh giá (0–100):', btn.dataset.score);
          if (score === null) return;
          if (!/^\d{1,3}$/.test(score.trim()) || Number(score) > 100) return showToast('Điểm nguy cơ phải từ 0 đến 100.', 'warning');
          const note = window.prompt('Nhập nội dung trao đổi với phụ huynh:');
          if (note === null) return;
          await runButtonAction(btn, async () => {
            await adminService.recordAlertContact({
              student_id: btn.dataset.contactSt, risk_score: score, contact_method: 'phone', note,
            });
            showToast('Đã lưu vết liên hệ cảnh báo.', 'success');
            await loadAll();
          });
        });
      });

      reviewsHost.innerHTML = reviews.length
        ? reviews
            .map(
              (rv) => `
              <div class="border rounded p-2 mb-2 small">
                <strong>${escapeHtml(rv.tutor_name)}</strong> — ${rv.rating}/5 ★ (bởi ${escapeHtml(rv.parent_name)})
                <div class="text-secondary">${escapeHtml(rv.comment || '')}</div>
              </div>`
            )
            .join('')
        : '<p class="text-secondary small mb-0">Chưa có đánh giá.</p>';

      aiHost.innerHTML = aiUsage.length
        ? `<div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang"><table class="table table-sm small mb-0">
            <thead class="table-light"><tr><th>User ID</th><th>Tính năng</th><th>Ngày</th><th>Số lượt</th></tr></thead>
            <tbody>${aiUsage.map((a) => `<tr><td>#${a.user_id || 'Guest'}</td><td>${escapeHtml(a.feature)}</td><td>${escapeHtml(a.usage_date)}</td><td>${a.used_count}</td></tr>`).join('')}</tbody>
          </table></div>`
        : '<p class="text-secondary small mb-0">Chưa có dữ liệu hạn mức AI.</p>';

      logsHost.innerHTML = auditLogs.length
        ? `<div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang"><table class="table table-sm small mb-0">
            <thead class="table-light"><tr><th>Thời gian</th><th>Người thực hiện</th><th>Hành động</th><th>Đối tượng</th></tr></thead>
            <tbody>${auditLogs.map((l) => `<tr><td>${formatDateTime(l.created_at)}</td><td>${escapeHtml(l.actor_name)}</td><td><code>${escapeHtml(l.action)}</code></td><td>${escapeHtml(l.entity)} #${l.entity_id || ''}</td></tr>`).join('')}</tbody>
          </table></div>`
        : '<p class="text-secondary small mb-0">Chưa có nhật ký.</p>';
    } catch (err) {
      renderState(risksHost, { type: 'error', title: 'Lỗi tải dữ liệu giám sát', message: err.message, onRetry: loadAll });
    }
  }

  loadAll();
}
