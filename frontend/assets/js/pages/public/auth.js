import { initPublicLayout } from '../../core/layout.js';
import { redirectIfAuthenticated, getBasePath } from '../../core/auth-guard.js';
import { isValidEmail, isValidPhone } from '../../core/validators.js';
import { escapeHtml } from '../../core/formatters.js';
import { bindSubmit, setButtonLoading } from '../../core/ui.js';
import { authService } from '../../services/auth.service.js';
import { publicService } from '../../services/public.service.js';
import { createAddressPicker } from '../../components/address-picker.js';

const basePath = getBasePath();
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
initPublicLayout({ activeKey: registerForm ? 'register' : 'login' });

if (loginForm) {
  const emailInput = document.getElementById('loginEmail');
  const passwordInput = document.getElementById('loginPassword');
  const toggle = document.getElementById('toggleLoginPwd');
  const submit = document.getElementById('loginSubmitBtn');
  const errorBox = document.getElementById('loginErrorAlert');
  let submitting = false;

  const showError = (message) => {
    errorBox.textContent = message;
    errorBox.classList.toggle('d-none', !message);
  };
  if (new URLSearchParams(location.search).get('reason') === 'expired') showError('Phiên đã hết hạn. Vui lòng đăng nhập lại.');
  if (new URLSearchParams(location.search).get('reason') === 'password-changed') showError('Đã đổi mật khẩu. Hãy đăng nhập bằng mật khẩu mới.');
  if (new URLSearchParams(location.search).get('reason') === 'logout-unconfirmed') showError('Phiên đã xóa trên trình duyệt. Máy chủ chưa xác nhận thu hồi token.');

  redirectIfAuthenticated().catch((error) => {
    if (error.status !== 401) showError(error.message);
  });
  toggle?.addEventListener('click', () => {
    const show = passwordInput.type === 'password';
    passwordInput.type = show ? 'text' : 'password';
    toggle.innerHTML = '<i class="fa-regular ' + (show ? 'fa-eye-slash' : 'fa-eye') + '"></i>';
  });
  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitting) return;
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    if (!isValidEmail(email) || !password) return showError('Vui lòng nhập email hợp lệ và mật khẩu.');
    showError('');
    submitting = true;
    setButtonLoading(submit, true, 'Đang đăng nhập...');
    try {
      const { data } = await authService.login({ email, password });
      location.replace(basePath + data.redirectPath);
    } catch (error) {
      showError(error.message);
    } finally {
      submitting = false;
      setButtonLoading(submit, false);
    }
  });
} else if (registerForm) {
  initRegistration(registerForm);
} else {
  const box = document.getElementById('forgotErrorAlert');
  if (box) {
    box.textContent = 'Website chưa hỗ trợ đặt lại mật khẩu qua email. Hãy liên hệ trung tâm để được hỗ trợ.';
    box.classList.remove('d-none');
  }
}

function initRegistration(form) {
  const field = (id) => document.getElementById(id);
  const value = (id) => field(id).value.trim();
  const checked = (name) => [...form.querySelectorAll('input[name="' + name + '"]:checked')].map((input) => input.value);
  const errorBox = field('registerErrorAlert');
  const successBox = field('registerSuccessAlert');
  const submit = field('registerSubmitBtn');
  const catalogStatus = field('regCatalogStatus');
  const district = field('regDistrict');
  const ward = field('regWard');
  const addressPicker = createAddressPicker(district, ward);
  let catalogs = null;
  let catalogRequest = null;

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.toggle('d-none', !message);
  }

  function checkbox(name, key, label) {
    const id = name + '_' + key;
    return `<label for="${id}" class="form-check form-check-inline small">
      <input id="${id}" name="${name}" value="${key}" type="checkbox" class="form-check-input"> ${escapeHtml(label)}
    </label>`;
  }

  async function showTutorFields() {
    const tutor = checked('regRole')[0] === 'tutor';
    field('tutorExtraFields').classList.toggle('d-none', !tutor);
    if (!tutor || catalogs) return;
    catalogStatus.textContent = 'Đang tải môn học và địa bàn…';
    try {
      catalogRequest ??= publicService.getCatalogs();
      const { data } = await catalogRequest;
      catalogs = data;
      addressPicker.setCatalogs(data.districts, data.wards);
      field('regSubjectsHost').innerHTML = data.subjects.map((item) => checkbox('regSubject', item.id, item.name)).join('');
      catalogStatus.textContent = data.subjects.length && data.wards.some((row) => row.selectable)
        ? ''
        : 'Chưa có môn học hoặc địa bàn. Admin cần thêm danh mục trước khi gia sư đăng ký.';
    } catch (error) {
      catalogStatus.textContent = error.message + ' Hãy chọn lại vai trò gia sư để thử lại.';
    } finally {
      catalogRequest = null;
    }
  }

  field('regGradesHost').innerHTML = Array.from({ length: 12 }, (_, index) => checkbox('regGrade', index + 1, 'Lớp ' + (index + 1))).join('');
  form.querySelectorAll('[name="regRole"]').forEach((input) => input.addEventListener('change', showTutorFields));
  form.hidden = false;
  showTutorFields();

  bindSubmit(form, async () => {
    showError('');
    const role = checked('regRole')[0];
    const full_name = value('regFullName');
    const email = value('regEmail');
    const phone = value('regPhone') || null;
    const password = field('regPassword').value;
    if (!full_name || !isValidEmail(email)) return showError('Nhập họ tên và email hợp lệ.');
    if (phone && !isValidPhone(phone)) return showError('Số điện thoại không đúng định dạng.');
    if (password.length < 6 || password.length > 128) return showError('Mật khẩu phải dài từ 6 đến 128 ký tự.');
    if (password !== field('regConfirmPassword').value) return showError('Mật khẩu nhập lại chưa khớp.');

    const payload = { role, full_name, email, phone, password };
    if (role === 'tutor') {
      const grade_levels = checked('regGrade').map(Number);
      const teaching_modes = checked('regMode');
      const subject_ids = checked('regSubject');
      const hourly_rate = value('regHourlyRate');
      if (!catalogs) return showError('Chưa tải được danh mục gia sư.');
      if (!district.value || !ward.value || !subject_ids.length || !grade_levels.length || !teaching_modes.length) {
        return showError('Chọn quận, phường, môn dạy, khối lớp và hình thức dạy.');
      }
      if (!hourly_rate || !field('regHourlyRate').checkValidity() || !field('regYearsExp').checkValidity()) {
        return showError('Kiểm tra học phí theo giờ và số năm kinh nghiệm.');
      }
      payload.tutor_profile = {
        district_id: district.value, ward_id: ward.value, subject_ids, grade_levels, teaching_modes, hourly_rate,
        years_experience: Number(value('regYearsExp') || 0), education: value('regEducation') || null,
        bio: value('regBio') || null,
      };
    }
    setButtonLoading(submit, true, 'Đang đăng ký...');
    try {
      await authService.register(payload);
      form.reset();
      form.hidden = true;
      successBox.textContent = role === 'tutor'
        ? 'Đã tạo tài khoản. Bạn có thể đăng nhập để xem hồ sơ trong thời gian chờ duyệt.'
        : 'Đã tạo tài khoản. Bạn có thể đăng nhập bằng email và mật khẩu vừa đăng ký.';
      successBox.classList.remove('d-none');
    } catch (error) {
      showError(error.message);
    } finally {
      setButtonLoading(submit, false);
    }
  });
}
