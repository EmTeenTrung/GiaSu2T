import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, renderStatusBadge } from '../../core/formatters.js';
import { isValidGrade, validateRequired } from '../../core/validators.js';
import { bindSubmit, renderState, setButtonLoading, showToast } from '../../core/ui.js';
import { adminService } from '../../services/admin.service.js';
import { createAddressPicker } from '../../components/address-picker.js';

const user = await requireAuth(['admin']);
if (user) {
  initDashboardLayout({ role: 'admin', activeKey: 'students', pageTitle: 'Quản lý Phụ huynh & Học sinh' });
  initPage();
}

function initPage() {
  const studentsHost = document.getElementById('studentsHost');
  const parentsHost = document.getElementById('parentsHost');
  const addBtn = document.getElementById('addStudentBtn');
  const modalEl = document.getElementById('studentModal');
  const modal = modalEl ? new window.bootstrap.Modal(modalEl) : null;
  const form = document.getElementById('studentForm');
  const districtSelect = document.getElementById('stDistrict');
  const wardSelect = document.getElementById('stWard');
  const addressPicker = createAddressPicker(districtSelect, wardSelect);
  const parentSelect = document.getElementById('stParent');

  let state = { students: [], parents: [], districts: [], wards: [] };

  async function loadData() {
    renderState(studentsHost, { type: 'loading', title: 'Đang tải danh sách học sinh...' });
    try {
      const res = await adminService.getStudentsAndParents();
      state = res.data;

      parentSelect.innerHTML =
        '<option value="">-- Chọn phụ huynh --</option>' +
        state.parents.map((p) => `<option value="${p.id}">${escapeHtml(p.full_name)} (${escapeHtml(p.phone || '')})</option>`).join('');

      addressPicker.setCatalogs(state.districts, state.wards);

      studentsHost.innerHTML = state.students.length
        ? `<div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang"><table class="table table-hover align-middle small">
            <thead class="table-light">
              <tr><th>Học sinh</th><th>Lớp &amp; Trường</th><th>Phụ huynh</th><th>Khu vực</th><th>Trạng thái</th><th class="text-end">Sửa</th></tr>
            </thead>
            <tbody>
              ${state.students
                .map(
                  (s) => `
                  <tr>
                    <td class="fw-semibold">${escapeHtml(s.full_name)}</td>
                    <td>Lớp ${s.grade} — ${escapeHtml(s.school || 'Chưa cập nhật')}</td>
                    <td>${escapeHtml(s.parent_name)} ${s.relation ? `(${escapeHtml(s.relation)})` : ''}</td>
                    <td>${escapeHtml(s.district_name || '—')}</td>
                    <td>${renderStatusBadge('student', s.status)}</td>
                    <td class="text-end">
                      <button type="button" class="btn btn-outline-primary btn-sm" data-edit-st="${s.id}">Sửa</button>
                    </td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table></div>`
        : '<p class="text-secondary small mb-0">Chưa có học sinh nào.</p>';

      parentsHost.innerHTML = state.parents.length
        ? `<div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang"><table class="table table-hover align-middle small">
            <thead class="table-light">
              <tr><th>Phụ huynh</th><th>Email</th><th>SĐT</th><th>Số học sinh</th><th>Trạng thái</th></tr>
            </thead>
            <tbody>
              ${state.parents
                .map(
                  (p) => `
                  <tr>
                    <td class="fw-semibold">${escapeHtml(p.full_name)}</td>
                    <td>${escapeHtml(p.email)}</td>
                    <td>${escapeHtml(p.phone || '—')}</td>
                    <td>${p.childrenCount}</td>
                    <td>${renderStatusBadge('user', p.status)}</td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table></div>`
        : '<p class="text-secondary small mb-0">Chưa có phụ huynh nào.</p>';

      studentsHost.querySelectorAll('[data-edit-st]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = state.students.find((x) => x.id === btn.dataset.editSt);
          if (!s) return;
          document.getElementById('stId').value = s.id;
          document.getElementById('stName').value = s.full_name;
          document.getElementById('stGrade').value = s.grade;
          document.getElementById('stSchool').value = s.school || '';
          document.getElementById('stStatus').value = s.status;
          parentSelect.value = s.parent_user_id || '';
          addressPicker.setAddress(s.district_id, s.ward_id);
          document.getElementById('stNotes').value = s.notes || '';
          modal?.show();
        });
      });
    } catch (err) {
      renderState(studentsHost, { type: 'error', title: 'Lỗi tải dữ liệu', message: err.message, onRetry: loadData });
    }
  }

  addBtn?.addEventListener('click', () => {
    form?.reset();
    document.getElementById('stId').value = '';
    addressPicker.setAddress();
    modal?.show();
  });

  bindSubmit(form, async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById('stSaveBtn');
    const full_name = document.getElementById('stName').value.trim();
    const grade = document.getElementById('stGrade').value;

    if (!validateRequired(full_name)) return showToast('Vui lòng nhập họ tên học sinh.', 'warning');
    if (!isValidGrade(grade)) return showToast('Khối lớp phải từ 1 đến 12.', 'warning');

    setButtonLoading(saveBtn, true, 'Đang lưu...');
    try {
      await adminService.saveStudent({
        id: document.getElementById('stId').value || null,
        full_name,
        grade,
        school: document.getElementById('stSchool').value.trim() || null,
        status: document.getElementById('stStatus').value,
        parent_user_id: parentSelect.value || null,
        district_id: districtSelect.value || null,
        ward_id: wardSelect.value || null,
        notes: document.getElementById('stNotes').value.trim() || null,
      });
      modal?.hide();
      showToast('Đã lưu thông tin học sinh.', 'success');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setButtonLoading(saveBtn, false);
    }
  });

  loadData();
}
