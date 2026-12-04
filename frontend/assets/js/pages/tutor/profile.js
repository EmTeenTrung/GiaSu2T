import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, formatTime, getWeekdayLabel, renderStatusBadge } from '../../core/formatters.js';
import { isPositiveNumber, isValidPhone, validateRequired } from '../../core/validators.js';
import { bindSubmit, renderState, runButtonAction, setButtonLoading, showToast } from '../../core/ui.js';
import { tutorService } from '../../services/tutor.service.js';
import { createAddressPicker } from '../../components/address-picker.js';

const user = await requireAuth(['tutor']);
if (user) {
  initDashboardLayout({ role: 'tutor', activeKey: 'profile', pageTitle: 'Hồ sơ & Lịch rảnh Gia sư' });
  initTutorProfile();
}

function initTutorProfile() {
  const statusBanner = document.getElementById('tutorStatusBanner');
  const profileForm = document.getElementById('tutorProfileForm');
  const districtSelect = document.getElementById('tpDistrict');
  const wardSelect = document.getElementById('tpWard');
  const subjectsHost = document.getElementById('tpSubjectsHost');
  const gradesHost = document.getElementById('tpGradesHost');
  const availHost = document.getElementById('tpAvailabilityHost');
  const availForm = document.getElementById('tpAvailabilityForm');
  const areaHost = document.getElementById('tpAreasHost');
  const areaForm = document.getElementById('tpAreaForm');
  const areaDistrictSelect = document.getElementById('tpAreaDistrict');
  const areaWardSelect = document.getElementById('tpAreaWard');

  const profileAddress = createAddressPicker(districtSelect, wardSelect);
  const serviceAddress = createAddressPicker(areaDistrictSelect, areaWardSelect, { wardPlaceholder: 'Toàn quận' });

  async function loadProfile() {
    renderState(availHost, { type: 'loading', title: 'Đang tải hồ sơ...' });
    try {
      const res = await tutorService.getProfileData();
      const { user: u, tutor, subjectIds, availability, serviceAreas, catalogs, hasProfile } = res.data;
      availForm.querySelector('button[type="submit"]').disabled = !hasProfile;
      areaForm.querySelector('button[type="submit"]').disabled = !hasProfile;

      statusBanner.innerHTML = `
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div>
            <strong>Trạng thái xét duyệt hồ sơ:</strong> ${renderStatusBadge('tutor', tutor.status)}
            ${tutor.rejection_reason ? `<div class="text-danger small mt-1">Lý do từ chối: ${escapeHtml(tutor.rejection_reason)}</div>` : ''}
          </div>
          ${tutor.status === 'rejected' ? '<button type="button" class="btn btn-outline-primary btn-sm" id="resubmitProfile">Gửi hồ sơ duyệt lại</button>' : '<span class="small text-secondary">Trạng thái duyệt do Admin quyết định</span>'}
        </div>
      `;

      statusBanner.querySelector('#resubmitProfile')?.addEventListener('click', (event) => runButtonAction(event.currentTarget, async () => {
        await tutorService.resubmitProfile();
        showToast('Đã gửi lại hồ sơ để duyệt.', 'success');
        await loadProfile();
      }));
      document.getElementById('tpFullName').value = u.full_name;
      document.getElementById('tpPhone').value = u.phone || '';
      document.getElementById('tpEmail').value = u.email;
      document.getElementById('tpEducation').value = tutor.education || '';
      document.getElementById('tpYearsExp').value = tutor.years_experience;
      document.getElementById('tpHourlyRate').value = tutor.hourly_rate;
      document.getElementById('tpBio').value = tutor.bio || '';

      profileAddress.setCatalogs(catalogs.districts, catalogs.wards);
      profileAddress.setAddress(tutor.district_id, tutor.ward_id);
      serviceAddress.setCatalogs(catalogs.districts, catalogs.wards);

      subjectsHost.innerHTML = catalogs.subjects
        .map(
          (s) => `
          <div class="form-check form-check-inline">
            <input class="form-check-input" type="checkbox" name="tpSubject" id="tpSub_${s.id}" value="${s.id}" ${subjectIds.includes(s.id) ? 'checked' : ''} />
            <label class="form-check-label small" for="tpSub_${s.id}">${escapeHtml(s.name)}</label>
          </div>`
        )
        .join('');

      let gradeHtml = '';
      for (let g = 1; g <= 12; g += 1) {
        const checked = tutor.grade_levels.map(Number).includes(g) ? 'checked' : '';
        gradeHtml += `
          <div class="form-check form-check-inline">
            <input class="form-check-input" type="checkbox" name="tpGrade" id="tpG_${g}" value="${g}" ${checked} />
            <label class="form-check-label small" for="tpG_${g}">Lớp ${g}</label>
          </div>`;
      }
      gradesHost.innerHTML = gradeHtml;

      document.getElementById('tpModeHome').checked = tutor.teaching_modes.includes('home');
      document.getElementById('tpModeOnline').checked = tutor.teaching_modes.includes('online');

      availHost.innerHTML = availability.length
        ? `<div class="vstack gap-2 small">
            ${availability
              .map(
                (a) => `
                <div class="border rounded p-2 px-3 d-flex justify-content-between align-items-center">
                  <span><strong>${escapeHtml(getWeekdayLabel(a.weekday))}</strong>: ${formatTime(a.start_time)} – ${formatTime(a.end_time)}</span>
                  <button type="button" class="btn btn-outline-danger btn-sm" data-del-avail="${a.id}">Xóa</button>
                </div>`
              )
              .join('')}
          </div>`
        : '<p class="text-secondary small mb-0">Chưa có khung giờ rảnh nào.</p>';

      availHost.querySelectorAll('[data-del-avail]').forEach((btn) => {
        btn.addEventListener('click', () => runButtonAction(btn, async () => {
          await tutorService.deleteAvailability(btn.dataset.delAvail);
          showToast('Đã xóa khung giờ rảnh.', 'success');
          await loadProfile();
        }));
      });

      areaHost.innerHTML = serviceAreas.length
        ? `<div class="vstack gap-2 small">
            ${serviceAreas
              .map(
                (sa) => `
                <div class="border rounded p-2 px-3 d-flex justify-content-between align-items-center">
                  <span>${escapeHtml(sa.district_name)} — ${escapeHtml(sa.ward_name ?? 'Toàn quận')}</span>
                  <button type="button" class="btn btn-outline-danger btn-sm" data-del-area="${sa.id}">Xóa</button>
                </div>`
              )
              .join('')}
          </div>`
        : '<p class="text-secondary small mb-0">Chưa thêm khu vực phục vụ mở rộng.</p>';

      areaHost.querySelectorAll('[data-del-area]').forEach((btn) => {
        btn.addEventListener('click', () => runButtonAction(btn, async () => {
          await tutorService.deleteServiceArea(btn.dataset.delArea);
          showToast('Đã xóa khu vực phục vụ.', 'success');
          await loadProfile();
        }));
      });
    } catch (err) {
      renderState(availHost, { type: 'error', title: 'Lỗi tải hồ sơ', message: err.message, onRetry: loadProfile });
    }
  }

  bindSubmit(profileForm, async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById('tpSaveBtn');
    const full_name = document.getElementById('tpFullName').value.trim();
    const phone = document.getElementById('tpPhone').value.trim();
    const hourly_rate = document.getElementById('tpHourlyRate').value;

    if (!validateRequired(full_name)) return showToast('Vui lòng nhập họ tên.', 'warning');
    if (phone && !isValidPhone(phone)) return showToast('Số điện thoại không hợp lệ.', 'warning');
    if (!isPositiveNumber(hourly_rate)) return showToast('Học phí đề xuất phải > 0.', 'warning');

    const subjectIds = Array.from(document.querySelectorAll('input[name="tpSubject"]:checked')).map((el) => el.value);
    const grade_levels = Array.from(document.querySelectorAll('input[name="tpGrade"]:checked')).map((el) => Number(el.value));
    const teaching_modes = Array.from(document.querySelectorAll('input[name="tpMode"]:checked')).map((el) => el.value);

    setButtonLoading(saveBtn, true, 'Đang lưu...');
    try {
      await tutorService.updateProfile({
        full_name,
        phone: phone || null,
        education: document.getElementById('tpEducation').value.trim() || null,
        years_experience: document.getElementById('tpYearsExp').value,
        hourly_rate,
        district_id: districtSelect.value,
        ward_id: wardSelect.value,
        subjectIds,
        grade_levels,
        teaching_modes,
        bio: document.getElementById('tpBio').value.trim() || null,
      });
      showToast('Đã cập nhật hồ sơ gia sư.', 'success');
      loadProfile();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setButtonLoading(saveBtn, false);
    }
  });

  bindSubmit(availForm, async (e) => {
    e.preventDefault();
    try {
      await tutorService.addAvailability({
        weekday: document.getElementById('availWeekday').value,
        start_time: document.getElementById('availStart').value,
        end_time: document.getElementById('availEnd').value,
      });
      showToast('Đã thêm khung giờ rảnh.', 'success');
      loadProfile();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  bindSubmit(areaForm, async (e) => {
    e.preventDefault();
    try {
      await tutorService.addServiceArea({
        district_id: areaDistrictSelect.value,
        ward_id: areaWardSelect.value || null,
      });
      serviceAddress.setAddress();
      showToast('Đã thêm khu vực nhận dạy.', 'success');
      loadProfile();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  loadProfile();
}
