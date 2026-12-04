import { initPublicLayout } from '../../core/layout.js';
import { escapeHtml, formatCurrencyVND } from '../../core/formatters.js';
import { renderState } from '../../core/ui.js';
import { getBasePath } from '../../core/auth-guard.js';
import { renderPagination } from '../../components/pagination.js';
import { publicService } from '../../services/public.service.js';
import { createAddressPicker } from '../../components/address-picker.js';

initPublicLayout({ activeKey: 'tutors' });

const basePath = getBasePath();
const filterForm = document.getElementById('tutorFilterForm');
const keywordInput = document.getElementById('filterKeyword');
const subjectSelect = document.getElementById('filterSubject');
const gradeSelect = document.getElementById('filterGrade');
const districtSelect = document.getElementById('filterDistrict');
const wardSelect = document.getElementById('filterWard');
const modeSelect = document.getElementById('filterMode');
const maxRateInput = document.getElementById('filterMaxRate');
const allowToleranceCheck = document.getElementById('filterTolerance');
const sortSelect = document.getElementById('filterSort');
const clearBtn = document.getElementById('clearFilterBtn');
const resultCountEl = document.getElementById('tutorResultCount');
const listHost = document.getElementById('tutorListHost');
const paginationHost = document.getElementById('tutorPaginationHost');

const addressPicker = createAddressPicker(districtSelect, wardSelect, {
  districtPlaceholder: 'Tất cả quận',
  wardPlaceholder: 'Tất cả phường',
});
let currentPage = 1;
const PAGE_SIZE = 6;

function readFiltersFromForm() {
  return {
    keyword: keywordInput?.value.trim() || '',
    subjectId: subjectSelect?.value || '',
    grade: gradeSelect?.value || '',
    districtId: districtSelect?.value || '',
    wardId: wardSelect?.value || '',
    mode: modeSelect?.value || '',
    maxRate: maxRateInput?.value || '',
    allowTenPercent: Boolean(allowToleranceCheck?.checked),
    sortBy: sortSelect?.value || 'rating_desc',
  };
}

async function loadTutors() {
  renderState(listHost, { type: 'loading', title: 'Đang tìm kiếm gia sư phù hợp...' });
  if (paginationHost) paginationHost.innerHTML = '';

  try {
    const res = await publicService.getPublicTutors(readFiltersFromForm());
    const items = res.data || [];

    if (resultCountEl) {
      resultCountEl.textContent = `Tìm thấy ${items.length} gia sư phù hợp`;
    }

    if (items.length === 0) {
      renderState(listHost, {
        type: 'empty',
        title: 'Không tìm thấy gia sư nào phù hợp',
        message: 'Hãy thử nới lỏng điều kiện lọc hoặc xóa bộ lọc hiện tại.',
        retryLabel: 'Xóa bộ lọc',
        onRetry: () => {
          filterForm?.reset();
          addressPicker.setAddress();
          currentPage = 1;
          loadTutors();
        },
      });
      return;
    }

    const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;

    const start = (currentPage - 1) * PAGE_SIZE;
    const paged = items.slice(start, start + PAGE_SIZE);

    listHost.innerHTML = `
      <div class="row g-4">
        ${paged
          .map(
            (t) => `
            <div class="col-md-6">
              <div class="gs-card p-4 h-100 d-flex flex-column">
                <div class="d-flex justify-content-between align-items-start gap-3 mb-3">
                  <div class="d-flex align-items-center gap-3">
                    <img src="${escapeHtml(t.avatar_url || `${basePath}assets/img/avatar-default.svg`)}" alt="${escapeHtml(t.full_name)}" width="54" height="54" class="rounded-circle border" />
                    <div>
                      <h2 class="h6 fw-bold mb-1">${escapeHtml(t.full_name)}</h2>
                      <div class="small text-secondary">${escapeHtml(t.education)}</div>
                      <div class="small text-secondary mt-1">
                        <i class="fa-solid fa-location-dot me-1"></i>${escapeHtml(t.district_name)}${t.ward_name ? `, ${escapeHtml(t.ward_name)}` : ''}
                      </div>
                    </div>
                  </div>
                  <div class="text-end">
                    <div class="fw-bold text-primary">${formatCurrencyVND(t.hourly_rate)}</div>
                    <div class="small text-secondary">/giờ</div>
                  </div>
                </div>

                <div class="d-flex flex-wrap gap-1 mb-2">
                  ${t.subjects.map((s) => `<span class="gs-badge gs-badge-primary">${escapeHtml(s.name)}</span>`).join('')}
                  ${t.teaching_modes
                    .map(
                      (m) =>
                        `<span class="gs-badge gs-badge-muted">${m === 'online' ? 'Online' : 'Tại nhà'}</span>`
                    )
                    .join('')}
                </div>

                <p class="small text-secondary mb-3 flex-grow-1">${escapeHtml(t.bio)}</p>

                <div class="d-flex justify-content-between align-items-center pt-3 border-top small">
                  <div>
                    <span class="text-secondary">${Number(t.rating_count) ? `${t.rating_avg.toFixed(1)} (${t.rating_count} đánh giá)` : 'Chưa có đánh giá'} • ${t.years_experience} năm kinh nghiệm</span>
                  </div>
                  <a href="${basePath}tutor-detail.html?id=${t.id}" class="btn btn-outline-primary btn-sm">
                    Chi tiết
                  </a>
                </div>
              </div>
            </div>`
          )
          .join('')}
      </div>
    `;

    renderPagination({
      container: paginationHost,
      currentPage,
      totalItems: items.length,
      pageSize: PAGE_SIZE,
      onPageChange: (nextPage) => {
        currentPage = nextPage;
        loadTutors();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
    });
  } catch (err) {
    renderState(listHost, {
      type: 'error',
      title: 'Không thể tải danh sách gia sư',
      message: err.message,
      onRetry: loadTutors,
    });
  }
}

async function initPage() {
  try {
    const catRes = await publicService.getCatalogs();
    const { subjects, districts, wards } = catRes.data;
    addressPicker.setCatalogs(districts, wards);

    if (subjectSelect) {
      subjectSelect.innerHTML =
        '<option value="">Tất cả môn học</option>' +
        subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
    }
    if (gradeSelect) {
      let opts = '<option value="">Tất cả khối lớp</option>';
      for (let g = 1; g <= 12; g += 1) {
        opts += `<option value="${g}">Lớp ${g}</option>`;
      }
      gradeSelect.innerHTML = opts;
    }
    const params = new URLSearchParams(window.location.search);
    if (keywordInput) keywordInput.value = (params.get('keyword') ?? '').slice(0, 120);
    if (params.get('subjectId') && subjectSelect) {
      subjectSelect.value = params.get('subjectId');
    }
  } catch {
    // Sẽ hiển thị lỗi khi loadTutors chạy
  }

  districtSelect?.addEventListener('change', () => {
    currentPage = 1;
    loadTutors();
  });

  filterForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    currentPage = 1;
    loadTutors();
  });

  [subjectSelect, gradeSelect, wardSelect, modeSelect, sortSelect, allowToleranceCheck].forEach((el) => {
    el?.addEventListener('change', () => {
      currentPage = 1;
      loadTutors();
    });
  });

  clearBtn?.addEventListener('click', () => {
    filterForm?.reset();
    addressPicker.setAddress();
    currentPage = 1;
    loadTutors();
  });

  loadTutors();
}

initPage();
