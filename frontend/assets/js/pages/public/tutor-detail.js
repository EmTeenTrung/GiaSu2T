import { initPublicLayout } from '../../core/layout.js';
import { escapeHtml, formatCurrencyVND, formatTime, getWeekdayLabel } from '../../core/formatters.js';
import { isValidPhone, validateRequired } from '../../core/validators.js';
import { renderState, setButtonLoading, showToast } from '../../core/ui.js';
import { getBasePath } from '../../core/auth-guard.js';
import { authService } from '../../services/auth.service.js';
import { publicService } from '../../services/public.service.js';

initPublicLayout({ activeKey: 'tutors' });

const basePath = getBasePath();
const detailHost = document.getElementById('tutorDetailHost');

async function loadTutorDetail() {
  const params = new URLSearchParams(window.location.search);
  const tutorId = params.get('id');

  if (!tutorId) {
    renderState(detailHost, {
      type: 'empty',
      title: 'Thiếu mã hồ sơ gia sư',
      message: 'Vui lòng chọn gia sư từ danh sách tìm kiếm.',
      retryLabel: 'Quay lại danh sách gia sư',
      onRetry: () => {
        window.location.href = `${basePath}tutors.html`;
      },
    });
    return;
  }

  renderState(detailHost, { type: 'loading', title: 'Đang tải hồ sơ gia sư...' });

  try {
    const res = await publicService.getPublicTutorById(tutorId);
    const t = res.data;
    const currentUser = authService.getCurrentUser();

    detailHost.innerHTML = `
      <div class="mb-3">
        <a href="${basePath}tutors.html" class="btn btn-outline-secondary btn-sm">
          <i class="fa-solid fa-arrow-left me-1"></i>Quay lại danh sách gia sư
        </a>
      </div>

      <div class="row g-4">
        <div class="col-lg-8">
          <div class="gs-card p-4 mb-4">
            <div class="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-3 pb-3 border-bottom">
              <div class="d-flex align-items-center gap-3">
                <img src="${escapeHtml(t.avatar_url || `${basePath}assets/img/avatar-default.svg`)}" alt="${escapeHtml(t.full_name)}" width="72" height="72" class="rounded-circle border" />
                <div>
                  <h1 class="h4 fw-bold mb-1">${escapeHtml(t.full_name)}</h1>
                  <div class="text-secondary small">${escapeHtml(t.education)}</div>
                  <div class="small mt-1">
                    <span class="text-secondary">${Number(t.rating_count) ? `${t.rating_avg.toFixed(1)} (${t.rating_count} đánh giá)` : 'Chưa có đánh giá'} • ${t.years_experience} năm kinh nghiệm</span>
                  </div>
                </div>
              </div>
              <div class="text-sm-end">
                <div class="fs-4 fw-bold text-primary">${formatCurrencyVND(t.hourly_rate)}</div>
                <div class="small text-secondary">Học phí đề xuất / giờ</div>
              </div>
            </div>

            <div class="mt-3">
              <h2 class="h6 fw-bold">Giới thiệu chuyên môn</h2>
              <p class="text-secondary mb-3">${escapeHtml(t.bio || 'Chưa cập nhật mô tả.')}</p>

              <div class="row g-3 small">
                <div class="col-md-6">
                  <div class="fw-semibold mb-1">Môn giảng dạy</div>
                  <div class="d-flex flex-wrap gap-1">
                    ${t.subjects.map((s) => `<span class="gs-badge gs-badge-primary">${escapeHtml(s.name)}</span>`).join('')}
                  </div>
                </div>
                <div class="col-md-6">
                  <div class="fw-semibold mb-1">Khối lớp nhận dạy</div>
                  <div class="text-secondary">Lớp ${escapeHtml(t.grade_levels.join(', '))}</div>
                </div>
                <div class="col-md-6">
                  <div class="fw-semibold mb-1">Hình thức dạy</div>
                  <div class="d-flex gap-1">
                    ${t.teaching_modes
                      .map((m) => `<span class="gs-badge gs-badge-info">${m === 'online' ? 'Học Online' : 'Dạy tại nhà'}</span>`)
                      .join('')}
                  </div>
                </div>
                <div class="col-md-6">
                  <div class="fw-semibold mb-1">Khu vực phục vụ</div>
                  <div class="text-secondary">
                    ${
                      t.service_areas.length
                        ? t.service_areas.map((sa) => `${escapeHtml(sa.district_name)} (${escapeHtml(sa.ward_name)})`).join(' • ')
                        : `${escapeHtml(t.district_name)}, ${escapeHtml(t.ward_name)}`
                    }
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="gs-card p-4 mb-4">
            <h2 class="h6 fw-bold mb-3">Khung giờ rảnh tham khảo</h2>
            ${
              t.availability.length
                ? `<div class="row g-2">
                    ${t.availability
                      .map(
                        (a) => `
                        <div class="col-sm-6">
                          <div class="border rounded p-2 px-3 small d-flex justify-content-between">
                            <span class="fw-semibold">${escapeHtml(getWeekdayLabel(a.weekday))}</span>
                            <span class="text-secondary">${formatTime(a.start_time)} – ${formatTime(a.end_time)}</span>
                          </div>
                        </div>`
                      )
                      .join('')}
                  </div>`
                : '<p class="text-secondary small mb-0">Gia sư chưa cập nhật lịch rảnh công khai.</p>'
            }
          </div>

          <div class="gs-card p-4">
            <h2 class="h6 fw-bold mb-3">Đánh giá từ phụ huynh (${t.reviews.length})</h2>
            ${
              t.reviews.length
                ? `<div class="vstack gap-3">
                    ${t.reviews
                      .map(
                        (r) => `
                        <div class="border rounded p-3">
                          <div class="d-flex justify-content-between align-items-center mb-1 small">
                            <strong>${escapeHtml(r.parent_label)}</strong>
                            <span class="text-warning fw-semibold"><i class="fa-solid fa-star me-1"></i>${r.rating}/5</span>
                          </div>
                          <p class="small text-secondary mb-0">${escapeHtml(r.comment || 'Không có nhận xét.')}</p>
                        </div>`
                      )
                      .join('')}
                  </div>`
                : '<p class="text-secondary small mb-0">Chưa có đánh giá nào.</p>'
            }
          </div>
        </div>

        <div class="col-lg-4">
          <div class="gs-card p-4">
            <h2 class="h6 fw-bold mb-2">Đăng ký học với gia sư này</h2>
            <p class="small text-secondary mb-3">
              Để lại thông tin để trung tâm kiểm tra lịch trống thực tế và ghép lớp theo đúng quy trình.
            </p>
            ${
              currentUser?.role === 'parent'
                ? `<a href="${basePath}pages/parent/dashboard.html" class="btn gs-btn-primary w-100 mb-3">
                     Vào bảng điều khiển Phụ huynh
                   </a>`
                : `<a href="${basePath}login.html" class="btn btn-outline-primary w-100 mb-3">
                     Đăng nhập Phụ huynh để tạo yêu cầu
                   </a>`
            }

            <div class="alert alert-danger d-none small" id="detailLeadError"></div>
            <form id="detailLeadForm" novalidate>
              <div class="mb-2">
                <label for="detailLeadName" class="form-label small fw-medium">Họ tên phụ huynh</label>
                <input type="text" class="form-control form-control-sm" id="detailLeadName" required />
              </div>
              <div class="mb-2">
                <label for="detailLeadPhone" class="form-label small fw-medium">Số điện thoại</label>
                <input type="tel" class="form-control form-control-sm" id="detailLeadPhone" placeholder="09xxxxxxxx" required />
              </div>
              <div class="mb-3">
                <label for="detailLeadNote" class="form-label small fw-medium">Nhu cầu học</label>
                <textarea class="form-control form-control-sm" id="detailLeadNote" rows="2">Quan tâm gia sư ${escapeHtml(t.full_name)}</textarea>
              </div>
              <button type="submit" class="btn gs-btn-primary btn-sm w-100" id="detailLeadSubmitBtn">
                Gửi yêu cầu tư vấn
              </button>
            </form>
          </div>
        </div>
      </div>
    `;

    const leadForm = document.getElementById('detailLeadForm');
    const leadErr = document.getElementById('detailLeadError');
    const leadBtn = document.getElementById('detailLeadSubmitBtn');

    leadForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      leadErr.classList.add('d-none');

      const name = document.getElementById('detailLeadName').value.trim();
      const phone = document.getElementById('detailLeadPhone').value.trim();
      const need_text = document.getElementById('detailLeadNote').value.trim();

      if (!validateRequired(name)) {
        leadErr.textContent = 'Vui lòng nhập họ tên.';
        leadErr.classList.remove('d-none');
        return;
      }
      if (!isValidPhone(phone)) {
        leadErr.textContent = 'Số điện thoại không hợp lệ (10 số, bắt đầu bằng 0 hoặc +84).';
        leadErr.classList.remove('d-none');
        return;
      }

      setButtonLoading(leadBtn, true, 'Đang gửi...');
      try {
        await publicService.createLead({
          name,
          phone,
          subject_id: t.subjects[0]?.id || null,
          need_text,
        });
        leadForm.reset();
        showToast('Đã gửi yêu cầu tư vấn tới trung tâm.', 'success');
      } catch (err) {
        leadErr.textContent = err.message;
        leadErr.classList.remove('d-none');
      } finally {
        setButtonLoading(leadBtn, false);
      }
    });
  } catch (err) {
    renderState(detailHost, {
      type: 'error',
      title: 'Không thể xem hồ sơ gia sư',
      message: err.message,
      retryLabel: 'Về danh sách gia sư',
      onRetry: () => {
        window.location.href = `${basePath}tutors.html`;
      },
    });
  }
}

loadTutorDetail();
