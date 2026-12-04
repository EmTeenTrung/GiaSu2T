import { escapeHtml, formatDateTime } from '../core/formatters.js';

// Buổi hoàn thành không thể xin nghỉ/đổi lịch; học bù chỉ bắt đầu từ buổi đã hủy.
export function renderChangeSessionOptions(select, sessions, type) {
  const previous = select.value;
  const status = type === 'makeup' ? 'cancelled' : 'scheduled';
  const eligible = sessions.filter((session) => session.status === status);
  select.innerHTML = eligible.map((session) =>
    `<option value="${session.id}">${escapeHtml(session.class_name)} — ${formatDateTime(session.start_at)}</option>`
  ).join('') || '<option value="">Không có buổi phù hợp với loại yêu cầu</option>';
  if (eligible.some((session) => session.id === previous)) select.value = previous;
  select.disabled = eligible.length === 0;
}
