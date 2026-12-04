import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, renderStatusBadge } from '../../core/formatters.js';
import { isValidGrade, isValidPhone, validateRequired } from '../../core/validators.js';
import { bindSubmit, renderState, showToast } from '../../core/ui.js';
import { parentService } from '../../services/parent.service.js';
import { createAddressPicker } from '../../components/address-picker.js';

const user = await requireAuth(['parent']);
if (user) {
  initDashboardLayout({ role: 'parent', activeKey: 'students', pageTitle: 'Hồ sơ & Thông tin con' });
  initParentStudents();
}

function initParentStudents() {
  const profileForm = document.getElementById('parentProfileForm');
  const studentsHost = document.getElementById('parentStudentsHost');
  const addBtn = document.getElementById('addChildBtn');
  const modalEl = document.getElementById('childModal');
  const modal = modalEl ? new window.bootstrap.Modal(modalEl) : null;
  const childForm = document.getElementById('childForm');
  const districtSelect = document.getElementById('chDistrict');
  const wardSelect = document.getElementById('chWard');
  const addressPicker = createAddressPicker(districtSelect, wardSelect);

  let state = { students: [], districts: [], wards: [] };

  async function loadData() {
    renderState(studentsHost, { type: 'loading', title: 'Đang tải thông tin con...' });
    try {
      const res = await parentService.getProfileAndStudents();
      state = res.data;

      document.getElementById('prFullName').value = state.parent.full_name;
      document.getElementById('prPhone').value = state.parent.phone || '';
      document.getElementById('prEmail').value = state.parent.email;

      addressPicker.setCatalogs(state.districts, state.wards);

      if (!state.students.length) {
        renderState(studentsHost, {
          type: 'empty',
          title: 'Bạn chưa thêm hồ sơ học sinh nào',
          message: 'Nhấn "+ Thêm học sinh" để tạo hồ sơ cho con trước khi tìm gia sư.',
        });
        return;
      }

      studentsHost.innerHTML = `
        <div class="row g-3">
          ${state.students
            .map(
              (s) => `
              <div class="col-md-6">
                <div class="border rounded p-3 h-100 small">
                  <div class="d-flex justify-content-between align-items-start mb-2">
                    <div>
                      <strong class="fs-6">${escapeHtml(s.full_name)}</strong>
                      <div class="text-secondary">Lớp ${s.grade} ${s.birth_year ? `• Sinh năm ${s.birth_year}` : ''}</div>
                    </div>
                    ${renderStatusBadge('student', s.status)}
                  </div>
                  <div class="text-secondary">Trường: ${escapeHtml(s.school || 'Chưa cập nhật')}</div>
                  <div class="text-secondary">Khu vực: ${escapeHtml(s.district_name || '—')} ${s.ward_name ? `, ${escapeHtml(s.ward_name)}` : ''}</div>
                  ${s.notes ? `<div class="mt-2">Ghi chú: ${escapeHtml(s.notes)}</div>` : ''}
                  <div class="mt-3 text-end">
                    <button type="button" class="btn btn-outline-primary btn-sm" data-edit-child="${s.id}">Chỉnh sửa</button>
                  </div>
                </div>
              </div>`
            )
            .join('')}
        </div>
      `;

      studentsHost.querySelectorAll('[data-edit-child]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = state.students.find((x) => x.id === btn.dataset.editChild);
          if (!s) return;
          document.getElementById('chId').value = s.id;
          document.getElementById('chName').value = s.full_name;
          document.getElementById('chBirthYear').value = s.birth_year || '';
          document.getElementById('chGrade').value = s.grade;
          document.getElementById('chSchool').value = s.school || '';
          document.getElementById('chAddress').value = s.address || '';
          document.getElementById('chNotes').value = s.notes || '';
          addressPicker.setAddress(s.district_id, s.ward_id);
          modal?.show();
        });
      });
    } catch (err) {
      renderState(studentsHost, { type: 'error', title: 'Lỗi tải thông tin', message: err.message, onRetry: loadData });
    }
  }

  bindSubmit(profileForm, async (e) => {
    e.preventDefault();
    const full_name = document.getElementById('prFullName').value.trim();
    const phone = document.getElementById('prPhone').value.trim();
    if (!validateRequired(full_name)) return showToast('Vui lòng nhập họ tên.', 'warning');
    if (!isValidPhone(phone)) return showToast('Số điện thoại không hợp lệ.', 'warning');
    try {
      await parentService.updateParentProfile({ full_name, phone });
      showToast('Đã cập nhật thông tin phụ huynh.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  addBtn?.addEventListener('click', () => {
    childForm?.reset();
    document.getElementById('chId').value = '';
    addressPicker.setAddress();
    modal?.show();
  });

  bindSubmit(childForm, async (e) => {
    e.preventDefault();
    const full_name = document.getElementById('chName').value.trim();
    const grade = document.getElementById('chGrade').value;
    if (!validateRequired(full_name)) return showToast('Vui lòng nhập họ tên con.', 'warning');
    if (!isValidGrade(grade)) return showToast('Khối lớp phải từ 1 đến 12.', 'warning');

    try {
      await parentService.saveStudent({
        id: document.getElementById('chId').value || null,
        full_name,
        birth_year: document.getElementById('chBirthYear').value || null,
        grade,
        school: document.getElementById('chSchool').value.trim() || null,
        district_id: districtSelect.value || null,
        ward_id: wardSelect.value || null,
        address: document.getElementById('chAddress').value.trim() || null,
        notes: document.getElementById('chNotes').value.trim() || null,
      });
      modal?.hide();
      showToast('Đã lưu thông tin học sinh.', 'success');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  loadData();
}
