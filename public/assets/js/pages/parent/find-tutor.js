import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { escapeHtml, formatCurrencyVND, renderStatusBadge } from '../../core/formatters.js';
import { bindSubmit, confirmAction, renderState, showToast } from '../../core/ui.js';
import { parentService } from '../../services/parent.service.js';
import { createAddressPicker } from '../../components/address-picker.js';

const user = await requireAuth(['parent']);
if (user) {
  initDashboardLayout({ role: 'parent', activeKey: 'find-tutor', pageTitle: 'Tìm & Chọn gia sư' });
  initFindTutor();
}

function initFindTutor() {
  const form = document.getElementById('matchRequestForm');
  const studentSelect = document.getElementById('mrStudent');
  const subjectSelect = document.getElementById('mrSubject');
  const modeSelect = document.getElementById('mrMode');
  const areaWrap = document.getElementById('mrAreaWrap');
  const districtSelect = document.getElementById('mrDistrict');
  const wardSelect = document.getElementById('mrWard');
  const requestsHost = document.getElementById('parentMatchRequestsHost');

  const addressPicker = createAddressPicker(districtSelect, wardSelect);

  modeSelect?.addEventListener('change', () => {
    areaWrap?.classList.toggle('d-none', modeSelect.value !== 'home');
  });

  async function loadMatchData() {
    renderState(requestsHost, { type: 'loading', title: 'Đang tải yêu cầu & đề xuất gia sư...' });
    try {
      const res = await parentService.getFindTutorData();
      const { students, subjects, districts, wards, requests } = res.data;
      addressPicker.setCatalogs(districts, wards);

      studentSelect.innerHTML = students
        .map((s) => `<option value="${s.id}">${escapeHtml(s.full_name)} (Lớp ${s.grade})</option>`)
        .join('');
      subjectSelect.innerHTML = subjects
        .map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`)
        .join('');
      if (!requests.length) {
        renderState(requestsHost, { type: 'empty', title: 'Bạn chưa tạo yêu cầu tìm gia sư nào' });
        return;
      }

      requestsHost.innerHTML = requests
        .map((mr) => {
          const hasSelected = mr.suggestions.some((s) => s.selected_at !== null);
          return `
            <div class="gs-card p-4 mb-3">
              <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 pb-2 border-bottom">
                <div>
                  <h2 class="h6 fw-bold mb-1">
                    Yêu cầu #${mr.id}: ${escapeHtml(mr.subject_name)} Lớp ${mr.grade} — ${escapeHtml(mr.student_name)}
                  </h2>
                  <div class="small text-secondary">
                    ${mr.mode === 'online' ? 'Học Online' : `Tại nhà (${escapeHtml(mr.district_name)})`} • ${mr.sessions_per_week} buổi/tuần • Ngân sách: ${formatCurrencyVND(mr.budget_per_hour)}/h
                  </div>
                </div>
                ${renderStatusBadge('request', mr.status === 'new' ? 'pending' : mr.status)}
              </div>

              <div class="mt-3">
                ${
                  mr.suggestions.length
                    ? `<div class="row g-3">
                        ${mr.suggestions
                          .map(
                            (s) => `
                            <div class="col-md-4">
                              <div class="border rounded p-3 h-100 d-flex flex-column justify-content-between small ${s.selected_at ? 'border-primary bg-light' : ''}">
                                <div>
                                  <div class="d-flex justify-content-between align-items-center mb-1">
                                    <strong>${escapeHtml(s.tutor_name)}</strong>
                                    <span class="badge text-bg-primary">${s.total_score}đ</span>
                                  </div>
                                  <div class="text-secondary mb-1">${escapeHtml(s.tutor_education)}</div>
                                  <div class="mb-2">
                                    Học phí: <strong class="text-primary">${formatCurrencyVND(s.tutor_rate)}/h</strong> • ★ ${Number(s.tutor_rating).toFixed(1)}
                                  </div>
                                  <p class="text-secondary mb-2">${escapeHtml(s.ai_explanation || '')}</p>
                                </div>
                                <div class="d-flex justify-content-between align-items-center pt-2 border-top">
                                  <a href="../../tutor-detail.html?id=${s.tutor_id}" target="_blank" rel="noopener">Xem hồ sơ</a>
                                  ${
                                    s.selected_at
                                      ? `<span class="gs-badge gs-badge-success">${s.confirmed_at ? 'Gia sư đã nhận' : 'Bạn đã chọn'}</span>`
                                      : !hasSelected
                                      ? `<button type="button" class="btn gs-btn-primary btn-sm" data-select-sug="${s.id}">Chọn gia sư</button>`
                                      : '<span class="text-secondary">—</span>'
                                  }
                                </div>
                              </div>
                            </div>`
                          )
                          .join('')}
                      </div>`
                    : '<p class="text-secondary small mb-0">Đang chờ trung tâm rà soát và gửi gợi ý gia sư phù hợp.</p>'
                }
              </div>
            </div>
          `;
        })
        .join('');

      requestsHost.querySelectorAll('[data-select-sug]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmAction({
            title: 'Chọn gia sư này?',
            message: 'Sau khi bạn chọn, hệ thống sẽ gửi thông báo để gia sư xác nhận trước khi Admin mở lớp.',
          });
          if (!ok) return;
          try {
            await parentService.selectSuggestion(btn.dataset.selectSug);
            showToast('Đã chọn gia sư. Vui lòng chờ gia sư xác nhận.', 'success');
            loadMatchData();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      renderState(requestsHost, { type: 'error', title: 'Lỗi tải dữ liệu', message: err.message, onRetry: loadMatchData });
    }
  }

  bindSubmit(form, async (e) => {
    e.preventDefault();
    try {
      await parentService.createMatchRequest({
        student_id: studentSelect.value,
        subject_id: subjectSelect.value,
        grade: document.getElementById('mrGrade').value,
        mode: modeSelect.value,
        district_id: modeSelect.value === 'home' ? districtSelect.value || null : null,
        ward_id: modeSelect.value === 'home' ? wardSelect.value || null : null,
        sessions_per_week: document.getElementById('mrSessionsPerWeek').value,
        budget_per_hour: document.getElementById('mrBudget').value,
      });
      form.reset();
      addressPicker.setAddress();
      areaWrap?.classList.remove('d-none');
      showToast('Đã gửi yêu cầu tìm gia sư tới trung tâm.', 'success');
      loadMatchData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  loadMatchData();
}
