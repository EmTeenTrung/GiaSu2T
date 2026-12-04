import { initPublicLayout } from '../../core/layout.js';
import { escapeHtml, formatCurrencyVND } from '../../core/formatters.js';
import { renderState } from '../../core/ui.js';
import { publicService } from '../../services/public.service.js';

initPublicLayout({ activeKey: 'about' });

const plansHost = document.getElementById('tuitionPlansHost');

async function loadTuitionPlans() {
  renderState(plansHost, { type: 'loading', title: 'Đang tải bảng học phí tham khảo...' });

  try {
    const res = await publicService.getCatalogs();
    const { tuitionPlans, subjects } = res.data;

    if (!tuitionPlans || tuitionPlans.length === 0) {
      renderState(plansHost, {
        type: 'empty',
        title: 'Chưa có gói học phí công khai',
        message: 'Vui lòng liên hệ trung tâm để được báo giá chi tiết.',
      });
      return;
    }

    const subjectMap = new Map(subjects.map((s) => [s.id, s.name]));

    plansHost.innerHTML = `
      <div class="gs-table-wrap" tabindex="0" role="region" aria-label="Bảng dữ liệu, có thể cuộn ngang">
        <table class="table table-hover align-middle">
          <thead class="table-light">
            <tr>
              <th>Tên gói học phí</th>
              <th>Môn học</th>
              <th>Khối lớp</th>
              <th>Hình thức</th>
              <th>Loại gói</th>
              <th class="text-end">Mức phí tham khảo</th>
            </tr>
          </thead>
          <tbody>
            ${tuitionPlans
              .map(
                (p) => `
                <tr>
                  <td class="fw-semibold">${escapeHtml(p.name)}</td>
                  <td>${escapeHtml(p.subject_id ? subjectMap.get(p.subject_id) || 'Theo môn' : 'Nhiều môn')}</td>
                  <td>Lớp ${p.grade_from} – ${p.grade_to}</td>
                  <td>
                    <span class="gs-badge ${p.mode === 'online' ? 'gs-badge-info' : 'gs-badge-primary'}">
                      ${p.mode === 'online' ? 'Học Online' : 'Tại nhà'}
                    </span>
                  </td>
                  <td>${p.kind === 'package' ? `Gói ${p.sessions_count} buổi` : 'Tính theo buổi'}</td>
                  <td class="text-end fw-bold text-primary">${formatCurrencyVND(p.price)}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  } catch (err) {
    renderState(plansHost, {
      type: 'error',
      title: 'Không tải được bảng học phí',
      message: err.message,
      onRetry: loadTuitionPlans,
    });
  }
}

loadTuitionPlans();