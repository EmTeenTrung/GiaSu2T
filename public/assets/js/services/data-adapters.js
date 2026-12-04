import { apiClient } from './api-client.js';
import { storage } from '../core/storage.js';

export const result = (data) => ({ data });
export const sameId = (a, b) => a != null && b != null && String(a) === String(b);
export const byId = (rows) => new Map(rows.map((row) => [row.id, row]));
export const getData = async (path, options) => (await apiClient.get(path, options)).data;

export async function getCatalogs(admin = false) {
  const prefix = admin ? '/admin' : '';
  const [subjects, districts, wards, tuitionPlans] = await Promise.all(
    ['subjects', 'districts', 'wards', 'tuition-plans'].map((key) => apiClient.list(prefix + '/' + key))
  );
  return {
    subjects: subjects.map((row) => ({ ...row, active: Number(row.active) })),
    districts, wards, tuitionPlans: tuitionPlans.map((row) => ({ ...row, active: Number(row.active) })),
  };
}

export async function matchDetails() {
  const requests = await apiClient.list('/match-requests');
  return Promise.all(requests.map((row) => getData('/match-requests/' + row.id)));
}

export const invoiceDetails = async () => {
  const invoices = await apiClient.list('/invoices');
  return Promise.all(invoices.map(async (row) => {
    const detail = await getData('/invoices/' + row.id);
    return {
      ...row,
      ...detail,
      items: detail.items.map((item) => ({ ...item, description: item.description || 'Buổi học #' + item.session_id })),
      payments: detail.payments.map((payment) => ({ ...payment, is_void: Boolean(payment.voided_at) })),
    };
  }));
};

export function dateTimeVN(value) {
  if (!value) return null;
  const normalized = value.replace(' ', 'T');
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?$/.test(normalized)) return normalized;
  return normalized.length === 16 ? normalized + ':00+07:00' : normalized + '+07:00';
}

export const dateInVietnam = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
export const localDateTimeVN = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 19);
export const monthStart = (value) => value?.length === 7 ? value + '-01' : value;
export function notificationDto(row) {
  const role = storage.get('session')?.user?.role;
  const type = row.type.split('.')[0];
  const links = {
    tutor_review: role === 'tutor' ? 'profile' : null,
    match: { parent: 'find-tutor', tutor: 'matching', admin: 'matching' }[role],
    invoice: role === 'tutor' ? null : 'invoices',
    report: { parent: 'classes', tutor: 'sessions', admin: 'change-requests' }[role],
    change: role === 'parent' ? 'classes' : 'change-requests',
  };
  const page = links[type];
  return {
    ...row,
    type: type === 'change' ? 'change_request' : type,
    link: page && role ? 'pages/' + role + '/' + page + '.html' : null,
    is_read: Number(Boolean(row.read_at)),
  };
}
export const amountTotal = (rows, field) => {
  const units = rows.reduce((total, row) => {
    const [whole, digits = ''] = String(row[field] ?? '0').split('.');
    return total + BigInt(whole) * 100n + BigInt(digits.padEnd(2, '0'));
  }, 0n);
  return (units / 100n) + '.' + String(units % 100n).padStart(2, '0');
};
