import { initPublicLayout } from '../../core/layout.js';
import { escapeHtml, formatCurrencyVND } from '../../core/formatters.js';
import { isValidEmail, isValidGrade, isValidPhone, validateRequired } from '../../core/validators.js';
import { renderState, setButtonLoading, showToast } from '../../core/ui.js';
import { initHeroParallax } from '../../core/motion.js';
import { getBasePath } from '../../core/auth-guard.js';
import { publicService } from '../../services/public.service.js';

initPublicLayout({ activeKey: 'home' });
initHeroParallax('.gs-home-search');

const basePath = getBasePath();
const subjectsHost = document.getElementById('homeSubjectsHost');
const tutorsHost = document.getElementById('homeTutorsHost');
const leadSubjectSelect = document.getElementById('leadSubject');
const leadForm = document.getElementById('leadForm');
const leadSubmitBtn = document.getElementById('leadSubmitBtn');
const leadErrorBox = document.getElementById('leadErrorBox');

function renderRating(tutor) {
  if (!Number(tutor.rating_count)) return 'Chưa có đánh giá';
  return `<span class="fw-semibold"><i class="fa-solid fa-star text-warning me-1" aria-hidden="true"></i>${Number(tutor.rating_avg).toFixed(1)}</span> (${Number(tutor.rating_count)})`;
}

async function loadHomeData() {
  renderState(tutorsHost, { type: 'loading', title: 'Đang tải danh sách gia sư tiêu biểu...' });

  try {
    const [catalogRes, tutorsRes] = await Promise.all([
      publicService.getCatalogs(),
      publicService.getPublicTutors({ sortBy: 'rating_desc' }),
    ]);

    const subjects = catalogRes.data.subjects || [];
    if (subjectsHost) {
      subjectsHost.innerHTML = subjects
        .map(
          (s) => `
          <a href="${basePath}tutors.html?subjectId=${encodeURIComponent(s.id)}" class="gs-home-subject">
            <i class="fa-solid fa-book-open" aria-hidden="true"></i>
            <span>${escapeHtml(s.name)}</span>
          </a>`
        )
        .join('');
    }

    if (leadSubjectSelect) {
      leadSubjectSelect.innerHTML =
        '<option value="">Chọn môn học</option>' +
        subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
    }

    const featured = (tutorsRes.data || []).slice(0, 3);
    if (featured.length === 0) {
      renderState(tutorsHost, {
        type: 'empty',
        title: 'Chưa có gia sư công khai',
        message: 'Trung tâm đang cập nhật hồ sơ gia sư.',
      });
      return;
    }

    tutorsHost.innerHTML = `
      <div class="row g-4">
        ${featured
          .map(
            (t) => `
            <div class="col-md-6 col-lg-4">
              <article class="gs-card gs-home-tutor overflow-hidden h-100">
                <div class="gs-home-portrait-band">
                  <img src="${escapeHtml(t.avatar_url || `${basePath}assets/img/avatar-default.svg`)}" alt="" width="76" height="76" class="gs-home-portrait" />
                </div>
                <div class="gs-home-tutor-body">
                  <h3 class="h5 fw-bold mb-0">${escapeHtml(t.full_name)}</h3>
                  <div class="d-flex flex-wrap gap-2">
                    ${t.subjects.map((s) => `<span class="gs-badge gs-badge-primary">${escapeHtml(s.name)}</span>`).join('')}
                  </div>
                  <div class="gs-home-tutor-meta small">
                    <span class="text-secondary">${renderRating(t)}</span>
                    <strong>${formatCurrencyVND(t.hourly_rate)}/giờ</strong>
                  </div>
                  <a href="${basePath}tutor-detail.html?id=${t.id}" class="btn btn-outline-primary btn-sm">Xem hồ sơ</a>
                </div>
              </article>
            </div>`
          )
          .join('')}
      </div>
    `;
  } catch (err) {
    renderState(tutorsHost, {
      type: 'error',
      title: 'Không tải được gia sư tiêu biểu',
      message: err.message,
      onRetry: loadHomeData,
    });
  }
}

leadForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (leadSubmitBtn.disabled) return;
  if (leadErrorBox) {
    leadErrorBox.textContent = '';
    leadErrorBox.classList.add('d-none');
  }

  const name = document.getElementById('leadName').value.trim();
  const phone = document.getElementById('leadPhone').value.trim();
  const email = document.getElementById('leadEmail').value.trim();
  const subject_id = leadSubjectSelect?.value || null;
  const gradeVal = document.getElementById('leadGrade').value;
  const need_text = document.getElementById('leadNeed').value.trim();

  const showErr = (msg) => {
    if (!leadErrorBox) return;
    leadErrorBox.textContent = msg;
    leadErrorBox.classList.remove('d-none');
  };

  const fieldErrors = {
    leadName: validateRequired(name) ? '' : 'Vui lòng nhập họ tên.',
    leadPhone: isValidPhone(phone) ? '' : 'Nhập số điện thoại hợp lệ, bắt đầu bằng 0 hoặc +84.',
    leadEmail: email && !isValidEmail(email) ? 'Email không đúng định dạng.' : '',
    leadGrade: gradeVal && !isValidGrade(gradeVal) ? 'Khối lớp phải từ 1 đến 12.' : '',
  };
  let firstInvalidField;
  for (const [fieldId, message] of Object.entries(fieldErrors)) {
    const field = document.getElementById(fieldId);
    field.classList.toggle('is-invalid', Boolean(message));
    if (message) {
      field.setAttribute('aria-invalid', 'true');
      firstInvalidField ??= field;
    } else {
      field.removeAttribute('aria-invalid');
    }
    document.getElementById(`${fieldId}Error`).textContent = message;
  }
  if (firstInvalidField) {
    firstInvalidField.focus();
    return;
  }

  setButtonLoading(leadSubmitBtn, true, 'Đang gửi...');
  try {
    await publicService.createLead({
      name,
      phone,
      email: email || null,
      subject_id,
      grade: gradeVal || null,
      need_text,
    });
    leadForm.reset();
    showToast('Đã tiếp nhận yêu cầu tư vấn. Trung tâm sẽ liên hệ bạn sớm nhất!', 'success');
  } catch (err) {
    showErr(err.message || 'Không gửi được yêu cầu.');
  } finally {
    setButtonLoading(leadSubmitBtn, false);
  }
});

loadHomeData();
