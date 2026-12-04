export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatCurrencyVND(amount) {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount || 0);
}

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date);
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatTime(timeStr) {
  if (!timeStr) return '—';
  return String(timeStr).slice(0, 5);
}

export function getWeekdayLabel(weekday) {
  const map = {
    1: 'Thứ 2',
    2: 'Thứ 3',
    3: 'Thứ 4',
    4: 'Thứ 5',
    5: 'Thứ 6',
    6: 'Thứ 7',
    7: 'Chủ nhật',
  };
  return map[Number(weekday)] || 'Không rõ';
}

const STATUS_META = {
  user: {
    active: { label: 'Đang hoạt động', cls: 'gs-badge-success' },
    pending: { label: 'Chờ kích hoạt', cls: 'gs-badge-warning' },
    locked: { label: 'Đã khóa', cls: 'gs-badge-danger' },
  },
  tutor: {
    pending: { label: 'Chờ duyệt', cls: 'gs-badge-warning' },
    approved: { label: 'Đã duyệt', cls: 'gs-badge-success' },
    rejected: { label: 'Từ chối', cls: 'gs-badge-danger' },
  },
  student: {
    active: { label: 'Đang học', cls: 'gs-badge-success' },
    paused: { label: 'Tạm dừng', cls: 'gs-badge-warning' },
    dropped: { label: 'Đã nghỉ', cls: 'gs-badge-danger' },
  },
  class: {
    draft: { label: 'Nháp', cls: 'gs-badge-muted' },
    active: { label: 'Đang diễn ra', cls: 'gs-badge-success' },
    completed: { label: 'Hoàn thành', cls: 'gs-badge-info' },
    cancelled: { label: 'Đã hủy', cls: 'gs-badge-danger' },
  },
  session: {
    scheduled: { label: 'Chưa điểm danh', cls: 'gs-badge-info' },
    done: { label: 'Đã hoàn thành', cls: 'gs-badge-success' },
    cancelled: { label: 'Đã hủy', cls: 'gs-badge-danger' },
  },
  report: {
    draft: { label: 'Bản nháp', cls: 'gs-badge-warning' },
    approved: { label: 'Đã duyệt', cls: 'gs-badge-info' },
    sent: { label: 'Đã gửi PH', cls: 'gs-badge-success' },
  },
  invoice: {
    unpaid: { label: 'Chưa thanh toán', cls: 'gs-badge-danger' },
    partial: { label: 'Trả một phần', cls: 'gs-badge-warning' },
    paid: { label: 'Đã thanh toán', cls: 'gs-badge-success' },
    void: { label: 'Đã hủy', cls: 'gs-badge-muted' },
  },
  payroll: {
    open: { label: 'Đang mở', cls: 'gs-badge-info' },
    locked: { label: 'Đã khóa kỳ', cls: 'gs-badge-primary' },
    pending: { label: 'Chờ chi trả', cls: 'gs-badge-warning' },
    paid: { label: 'Đã chi trả', cls: 'gs-badge-success' },
  },
  request: {
    pending: { label: 'Chờ xử lý', cls: 'gs-badge-warning' },
    approved: { label: 'Đã duyệt', cls: 'gs-badge-success' },
    rejected: { label: 'Từ chối', cls: 'gs-badge-danger' },
  },
  role: {
    admin: { label: 'Quản trị viên', cls: 'gs-badge-primary' },
    tutor: { label: 'Gia sư', cls: 'gs-badge-info' },
    parent: { label: 'Phụ huynh', cls: 'gs-badge-success' },
  },
};

export function formatAttendance(value) {
  return ({ present: 'Có mặt', late: 'Đi muộn', absent_excused: 'Vắng có phép', absent_unexcused: 'Vắng không phép' })[value] || '—';
}

export function formatChangeType(value) {
  return ({ absence: 'Xin nghỉ', reschedule: 'Đổi lịch', makeup: 'Học bù' })[value] || '—';
}

export function renderStatusBadge(domain, status) {
  const item = STATUS_META[domain]?.[status] || {
    label: status || 'Không rõ',
    cls: 'gs-badge-muted',
  };
  return `<span class="gs-badge ${item.cls}">${escapeHtml(item.label)}</span>`;
}
