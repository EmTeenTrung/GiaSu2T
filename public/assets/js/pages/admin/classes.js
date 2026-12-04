import { requireAuth } from '../../core/auth-guard.js';
import { initDashboardLayout } from '../../core/layout.js';
import { formatAttendance, escapeHtml, formatCurrencyVND, formatDateTime, renderStatusBadge } from '../../core/formatters.js';
import { bindSubmit, confirmAction, renderState, runButtonAction, showToast } from '../../core/ui.js';
import { adminService } from '../../services/admin.service.js';
import { dateInVietnam } from '../../services/data-adapters.js';

const user = await requireAuth(['admin']);
if (user) {
  initDashboardLayout({ role: 'admin', activeKey: 'classes', pageTitle: 'Quản lý Lớp học & Buổi học' });
  initClassesPage();
}

function initClassesPage() {
  const host = document.getElementById('classesHost');
  const createForm = document.getElementById('createClassForm');
  const modeSelect = document.getElementById('clsMode');
  const urlWrap = document.getElementById('clsMeetingUrlWrap');
  const sessionModalEl = document.getElementById('addSessionModal');
  const sessionModal = sessionModalEl ? new window.bootstrap.Modal(sessionModalEl) : null;
  const sessionForm = document.getElementById('addSessionForm');
  const proposalSelect = document.getElementById('clsProposal');
  const scheduleClass = document.getElementById('scheduleClass');
  const startDate = document.getElementById('clsStartDate');
  let proposals = [];
  let classrooms = [];
  let studentRows = [];
  let tuitionPlans = [];
  const planSelect = document.getElementById('clsPlan');
  const priceInput = document.getElementById('clsPrice');

  function showPlanPrice() {
    const plan = tuitionPlans.find((row) => row.id === planSelect.value);
    priceInput.disabled = Boolean(plan);
    priceInput.required = !plan;
    let hint = 'Nhập giá cho một buổi. Backend chốt học phí khi tạo lớp.';
    if (plan) {
      hint = plan.kind === 'package'
        ? `${formatCurrencyVND(plan.price)} cho ${plan.sessions_count} buổi của một môn. Khi lập hóa đơn phải chọn đủ số buổi của gói.`
        : `${formatCurrencyVND(plan.price)}/buổi. Có thể lập hóa đơn theo số buổi trong tháng.`;
    }
    document.getElementById('clsPlanHint').textContent = hint;
  }

  function refreshPlans() {
    const student = studentRows.find((row) => row.id === document.getElementById('clsStudent').value);
    document.getElementById('clsGrade').value = student?.grade ?? '';
    const subjectId = document.getElementById('clsSubject').value;
    const selected = planSelect.value;
    const available = tuitionPlans.filter((plan) => Number(plan.active) && student &&
      (!plan.subject_id || plan.subject_id === subjectId) && plan.mode === modeSelect.value &&
      plan.grade_from <= student.grade && plan.grade_to >= student.grade);
    planSelect.innerHTML = '<option value="">Nhập giá riêng mỗi buổi</option>' + available.map((plan) =>
      `<option value="${plan.id}">${escapeHtml(plan.name)} · ${formatCurrencyVND(plan.price)}</option>`).join('');
    if (available.some((plan) => plan.id === selected)) planSelect.value = selected;
    showPlanPrice();
  }
  planSelect.addEventListener('change', showPlanPrice);
  for (const field of ['clsStudent', 'clsSubject', 'clsMode']) {
    document.getElementById(field).addEventListener('change', refreshPlans);
  }
  startDate.value = dateInVietnam();
  document.getElementById('scheduleFrom').value = startDate.value;
  document.getElementById('scheduleTo').value = startDate.value;

  proposalSelect.addEventListener('change', () => {
    const proposal = proposals.find((row) => row.id === proposalSelect.value);
    if (!proposal) return;
    document.getElementById('clsSubject').value = proposal.subject_id;
    document.getElementById('clsTutor').value = proposal.tutor_id;
    document.getElementById('clsStudent').value = proposal.student_id;
    modeSelect.value = proposal.mode;
    modeSelect.dispatchEvent(new Event('change'));
  });

  modeSelect?.addEventListener('change', () => {
    urlWrap?.classList.toggle('d-none', modeSelect.value !== 'online');
  });

  async function loadClasses() {
    renderState(host, { type: 'loading', title: 'Đang tải lớp học...' });
    try {
      const res = await adminService.getClassesData();
      const { classes, tutors, students, subjects } = res.data;
      proposals = res.data.proposals;
      classrooms = classes;
      studentRows = students;
      tuitionPlans = res.data.tuitionPlans;
      const selectedClass = scheduleClass.value;
      scheduleClass.innerHTML = classes.filter((row) => ['draft', 'active'].includes(row.status))
        .map((row) => `<option value="${row.id}">${escapeHtml(row.name)}</option>`).join('');
      if (classes.some((row) => row.id === selectedClass)) scheduleClass.value = selectedClass;
      proposalSelect.innerHTML = '<option value="">Tạo lớp trực tiếp</option>' + proposals.map((row) => {
        const student = students.find((item) => item.id === row.student_id);
        return `<option value="${row.id}">${escapeHtml(row.full_name)} · ${escapeHtml(student?.full_name)} (#${row.id})</option>`;
      }).join('');

      document.getElementById('clsSubject').innerHTML = subjects
        .map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`)
        .join('');
      document.getElementById('clsTutor').innerHTML = tutors
        .map((t) => `<option value="${t.id}">${escapeHtml(t.full_name)}</option>`)
        .join('');
      document.getElementById('clsStudent').innerHTML = students
        .map((s) => `<option value="${s.id}">${escapeHtml(s.full_name)} (Lớp ${s.grade})</option>`)
        .join('');
      refreshPlans();

      if (!classes.length) {
        renderState(host, { type: 'empty', title: 'Chưa có lớp học nào' });
        return;
      }

      host.innerHTML = classes
        .map(
          (c) => `
          <div class="gs-card p-4 mb-3">
            <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 pb-2 border-bottom">
              <div>
                <span class="badge text-bg-light border text-secondary me-1">${escapeHtml(c.code)}</span>
                <strong class="me-2">${escapeHtml(c.name)}</strong>
                ${renderStatusBadge('class', c.status)}
                <div class="small text-secondary mt-1">
                  Môn: ${escapeHtml(c.subject_name)} • Gia sư: ${escapeHtml(c.tutor_name)} • HS: ${escapeHtml(c.student_name)} • ${formatCurrencyVND(c.price_per_session)}/buổi
                  ${c.mode === 'online' ? `• Link: <a href="${escapeHtml(c.meeting_url)}" target="_blank" rel="noopener">Phòng Online</a>` : '• Tại nhà'}
                </div>
              </div>
              <div class="d-flex flex-wrap gap-2">
                ${c.status === 'draft' ? `<button type="button" class="btn btn-outline-success btn-sm" data-confirm-cls="${c.id}">Xác nhận mở lớp</button>` : ''}
                ${c.status === 'active' ? `<button type="button" class="btn btn-outline-primary btn-sm" data-add-ses="${c.id}">+ Thêm buổi học</button>` : ''}
                ${c.status === 'active' ? `<button type="button" class="btn btn-outline-secondary btn-sm" data-close-class="${c.id}" data-action="complete">Kết thúc lớp</button>` : ''}
                ${['active', 'draft'].includes(c.status) ? `<button type="button" class="btn btn-outline-danger btn-sm" data-close-class="${c.id}" data-action="cancel">Hủy lớp</button>` : ''}
              </div>
            </div>

            <div class="mt-3">
              <div class="small fw-semibold mb-2">Danh sách buổi học (${c.sessions.length})</div>
              ${
                c.sessions.length
                  ? `<div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang"><table class="table table-sm align-middle small">
                      <thead class="table-light"><tr><th>Bắt đầu</th><th>Kết thúc</th><th>Trạng thái</th><th>Điểm danh</th><th class="text-end">Thao tác</th></tr></thead>
                      <tbody>
                        ${c.sessions
                          .map(
                            (s) => `
                            <tr>
                              <td>${formatDateTime(s.start_at)}</td>
                              <td>${formatDateTime(s.end_at)}</td>
                              <td>${renderStatusBadge('session', s.status)}</td>
                              <td>${formatAttendance(s.attendance_status)}</td>
                              <td class="text-end">
                                ${
                                  s.status === 'scheduled'
                                    ? `<button type="button" class="btn btn-outline-danger btn-sm" data-cancel-ses="${s.id}">Hủy buổi</button>`
                                    : `<span class="text-secondary">${escapeHtml(s.cancel_reason || 'Hoàn tất')}</span>`
                                }
                              </td>
                            </tr>`
                          )
                          .join('')}
                      </tbody>
                    </table></div>`
                  : '<p class="text-secondary small mb-0">Chưa có buổi học nào.</p>'
              }
            </div>
          </div>`
        )
        .join('');

      host.querySelectorAll('[data-confirm-cls]').forEach((btn) => {
        btn.addEventListener('click', () => runButtonAction(btn, async () => {
          await adminService.confirmClass(btn.dataset.confirmCls);
          showToast('Đã xác nhận lớp học.', 'success');
          await loadClasses();
        }));
      });

      host.querySelectorAll('[data-add-ses]').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.getElementById('sesClassId').value = btn.dataset.addSes;
          sessionModal?.show();
        });
      });

      host.querySelectorAll('[data-close-class]').forEach((button) => {
        button.addEventListener('click', async () => {
          const confirmed = await confirmAction({
            title: button.dataset.action === 'complete' ? 'Kết thúc lớp?' : 'Hủy lớp?',
            message: 'Cần hoàn thành hoặc hủy các buổi chưa điểm danh trước. Lịch sử học phí và lương được giữ lại.',
          });
          if (!confirmed) return;
          await runButtonAction(button, async () => {
            await adminService.closeClass(button.dataset.closeClass, button.dataset.action);
            showToast('Đã cập nhật trạng thái lớp.', 'success');
            await loadClasses();
          });
        });
      });

      host.querySelectorAll('[data-cancel-ses]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmAction({
            title: 'Hủy buổi học này?',
            message: 'Buổi học sẽ chuyển sang trạng thái Đã hủy bởi trung tâm.',
            confirmVariant: 'danger',
          });
          if (!ok) return;
          await runButtonAction(btn, async () => {
            await adminService.cancelSession(btn.dataset.cancelSes, 'Trung tâm điều chỉnh lịch theo yêu cầu');
            showToast('Đã hủy buổi học.', 'success');
            await loadClasses();
          });
        });
      });
    } catch (err) {
      renderState(host, { type: 'error', title: 'Lỗi tải lớp học', message: err.message, onRetry: loadClasses });
    }
  }

  bindSubmit(createForm, async (e) => {
    e.preventDefault();
    try {
      await adminService.createClass({
        match_suggestion_id: proposalSelect.value || null,
        name: document.getElementById('clsName').value,
        subject_id: document.getElementById('clsSubject').value,
        tutor_id: document.getElementById('clsTutor').value,
        student_id: document.getElementById('clsStudent').value,
        mode: modeSelect.value,
        meeting_url: modeSelect.value === 'online' ? document.getElementById('clsMeetingUrl').value : null,
        tuition_plan_id: planSelect.value || null,
        price_per_session: planSelect.value ? undefined : priceInput.value,
        start_date: document.getElementById('clsStartDate').value,
        activateNow: document.getElementById('clsActivateNow').checked,
      });
      createForm.reset();
      startDate.value = dateInVietnam();
      urlWrap?.classList.add('d-none');
      showToast('Đã tạo lớp học mới.', 'success');
      loadClasses();
    } catch (err) {
      showToast(err.message, 'error');
      await loadClasses();
    }
  });

  bindSubmit(sessionForm, async (e) => {
    e.preventDefault();
    try {
      await adminService.addSessionToClass(document.getElementById('sesClassId').value, {
        start_at: document.getElementById('sesStartAt').value,
        duration_min: document.getElementById('sesDuration').value,
      });
      sessionModal?.hide();
      showToast('Đã thêm buổi học mới.', 'success');
      loadClasses();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  bindSubmit(document.getElementById('classScheduleForm'), async () => {
    const classroom = classrooms.find((row) => row.id === scheduleClass.value);
    if (!classroom) return showToast('Hãy chọn lớp trước.', 'warning');
    const weekday = Number(document.getElementById('scheduleWeekday').value);
    const rule = {
      weekday,
      start_time: document.getElementById('scheduleStart').value,
      duration_min: Number(document.getElementById('scheduleDuration').value),
    };
    await adminService.setScheduleRules(classroom.id, [...classroom.rules.filter((row) => row.weekday !== weekday), rule]);
    showToast('Đã lưu lịch học cố định.', 'success');
    await loadClasses();
  });

  for (const [buttonId, preview] of [['previewSchedule', true], ['generateSchedule', false]]) {
    const button = document.getElementById(buttonId);
    button.addEventListener('click', () => runButtonAction(button, async () => {
      const from = document.getElementById('scheduleFrom').value;
      const to = document.getElementById('scheduleTo').value;
      if (!scheduleClass.value || !from || !to) return showToast('Chọn lớp và khoảng ngày.', 'warning');
      const { data } = await adminService.generateSessions(scheduleClass.value, { from, to, preview });
      showToast(`Đã tạo ${data.created.length} · Có thể tạo ${data.available.length} · Đã có ${data.existing.length} · Xung đột ${data.conflicts.length}`, 'info');
      if (!preview) await loadClasses();
    }));
  }

  loadClasses();
}
