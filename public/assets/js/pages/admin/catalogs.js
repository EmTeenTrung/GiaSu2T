import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, formatCurrencyVND } from '../../core/formatters.js';
import { bindSubmit, renderState, showToast } from '../../core/ui.js';
import { adminService } from '../../services/admin.service.js';

const user = await requireAuth(['admin']);
if (user) {
  initDashboardLayout({ role: 'admin', activeKey: 'catalogs', pageTitle: 'Danh mục & Gói học phí' });
  initCatalogsPage();
}

function initCatalogsPage() {
  const subjectsHost = document.getElementById('catSubjectsHost');
  const areasHost = document.getElementById('catAreasHost');
  const plansHost = document.getElementById('catPlansHost');
  const addSubForm = document.getElementById('addSubjectForm');
  const addPlanForm = document.getElementById('addPlanForm');
  const planSubSelect = document.getElementById('planSubject');
  const planKindSelect = document.getElementById('planKind');
  const planSessionsInput = document.getElementById('planSessions');

  planKindSelect?.addEventListener('change', () => {
    const isPkg = planKindSelect.value === 'package';
    planSessionsInput.disabled = !isPkg;
    if (!isPkg) planSessionsInput.value = '';
  });

  async function loadCatalogs() {
    renderState(subjectsHost, { type: 'loading', title: 'Đang tải danh mục...' });
    try {
      const res = await adminService.getCatalogs();
      const { subjects, districts, wards, tuition_plans } = res.data;

      planSubSelect.innerHTML =
        '<option value="">Áp dụng nhiều môn</option>' +
        subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');

      subjectsHost.innerHTML = `
        <div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang"><table class="table table-sm align-middle">
          <thead class="table-light"><tr><th>Tên môn</th><th>Màu</th><th>Trạng thái</th><th class="text-end">Thao tác</th></tr></thead>
          <tbody>
            ${subjects
              .map(
                (s) => `
                <tr>
                  <td class="fw-semibold">${escapeHtml(s.name)}</td>
                  <td><span class="badge" style="background:${escapeHtml(s.color || '#1E40AF')}">${escapeHtml(s.color)}</span></td>
                  <td>${s.active === 1 ? '<span class="gs-badge gs-badge-success">Đang dùng</span>' : '<span class="gs-badge gs-badge-muted">Tạm ẩn</span>'}</td>
                  <td class="text-end">
                    <button type="button" class="btn btn-outline-secondary btn-sm" data-toggle-sub="${s.id}">
                      ${s.active === 1 ? 'Ẩn' : 'Kích hoạt'}
                    </button>
                  </td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table></div>
      `;

      subjectsHost.querySelectorAll('[data-toggle-sub]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await adminService.toggleSubjectActive(subjects.find((subject) => subject.id === btn.dataset.toggleSub));
          showToast('Đã cập nhật môn học.', 'success');
          loadCatalogs();
        });
      });

      areasHost.innerHTML = `
        <div class="row g-3 small">
          ${districts
            .map((d) => {
              const wList = wards.filter((w) => w.district_id === d.id);
              return `
                <div class="col-md-6">
                  <div class="border rounded p-3">
                    <div class="fw-bold mb-1">${escapeHtml(d.name)} (${escapeHtml(d.city)})</div>
                    <div class="text-secondary">${wList.map((w) => escapeHtml(w.name)).join(', ') || 'Chưa có phường'}</div>
                  </div>
                </div>`;
            })
            .join('')}
        </div>
      `;

      plansHost.innerHTML = `
        <div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang"><table class="table table-sm align-middle">
          <thead class="table-light"><tr><th>Tên gói</th><th>Lớp</th><th>Hình thức</th><th>Loại</th><th class="text-end">Giá</th></tr></thead>
          <tbody>
            ${tuition_plans
              .map(
                (p) => `
                <tr>
                  <td class="fw-semibold">${escapeHtml(p.name)}</td>
                  <td>${p.grade_from}–${p.grade_to}</td>
                  <td>${p.mode === 'online' ? 'Online' : 'Tại nhà'}</td>
                  <td>${p.kind === 'package' ? `Gói ${p.sessions_count} buổi` : 'Theo buổi'}</td>
                  <td class="text-end fw-bold text-primary">${formatCurrencyVND(p.price)}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table></div>
      `;
    } catch (err) {
      renderState(subjectsHost, { type: 'error', title: 'Lỗi tải danh mục', message: err.message, onRetry: loadCatalogs });
    }
  }

  bindSubmit(addSubForm, async (e) => {
    e.preventDefault();
    try {
      await adminService.addSubject({
        name: document.getElementById('newSubName').value,
        color: document.getElementById('newSubColor').value,
      });
      addSubForm.reset();
      showToast('Đã thêm môn học mới.', 'success');
      loadCatalogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  bindSubmit(addPlanForm, async (e) => {
    e.preventDefault();
    try {
      await adminService.addTuitionPlan({
        name: document.getElementById('planName').value,
        subject_id: planSubSelect.value || null,
        grade_from: document.getElementById('planGradeFrom').value,
        grade_to: document.getElementById('planGradeTo').value,
        mode: document.getElementById('planMode').value,
        kind: planKindSelect.value,
        sessions_count: planSessionsInput.value || null,
        price: document.getElementById('planPrice').value,
      });
      addPlanForm.reset();
      planSessionsInput.disabled = true;
      showToast('Đã thêm gói học phí.', 'success');
      loadCatalogs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  loadCatalogs();
}