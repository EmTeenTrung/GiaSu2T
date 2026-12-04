import { apiClient, ApiError, idempotency, requestKey } from './api-client.js';
import { storage } from '../core/storage.js';
import { authService } from './auth.service.js';
import {
  amountTotal, byId, dateTimeVN, getCatalogs, getData, invoiceDetails, matchDetails, monthStart, result,
} from './data-adapters.js';
import { withChangeNames, withSessionNames } from './parent.service.js';

const contains = (query, values) => !query || values.some((value) =>
  String(value ?? '').toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')));
const studentDto = (student, parents, districts) => ({
  ...student, parent_name: parents.get(student.parent_user_id)?.full_name,
  district_name: districts.get(student.district_id)?.name,
});

async function payrollData() {
  const periods = await apiClient.list('/admin/payroll-periods');
  const items = (await Promise.all(periods.map((row) => apiClient.list('/admin/payroll-periods/' + row.id + '/items')))).flat();
  return { periods, items };
}

export const adminService = {
  async getDashboardStats() {
    const [students, tutors, classes, sessions, invoices, payroll, changes, reports, leads, notifications] = await Promise.all([
      apiClient.list('/students'), apiClient.list('/admin/tutors'), apiClient.list('/classes'), apiClient.list('/sessions'),
      apiClient.list('/invoices'), payrollData(), apiClient.list('/change-requests'),
      apiClient.list('/session-reports'), apiClient.list('/admin/leads'), apiClient.list('/notifications'),
    ]);
    return result({
      activeStudents: students.filter((row) => row.status === 'active').length,
      approvedTutors: tutors.filter((row) => row.status === 'approved').length,
      pendingTutors: tutors.filter((row) => row.status === 'pending').length,
      activeClasses: classes.filter((row) => row.status === 'active').length,
      scheduledSessions: sessions.filter((row) => row.status === 'scheduled' && Date.parse(row.start_at) >= Date.now()).length,
      totalRevenue: amountTotal(invoices.filter((row) => row.status !== 'void'), 'paid_amount'),
      totalDebt: amountTotal(invoices, 'remaining_amount'),
      pendingPayroll: amountTotal(payroll.items.filter((row) => row.payment_status === 'pending'), 'net_amount'),
      pendingChangeRequests: changes.filter((row) => row.status === 'pending').length,
      pendingReports: reports.filter((row) => row.status === 'draft').length,
      newLeads: leads.filter((row) => row.status === 'new').length,
      recentNotifications: notifications.slice(0, 5),
    });
  },
  async getUsers({ role, status, keyword } = {}) {
    const rows = await apiClient.list('/admin/users', { params: { search: keyword?.trim() } });
    return result(rows.filter((row) => !row.deleted_at && (!role || row.role === role) && (!status || row.status === status)));
  },
  createAccount: (payload) => apiClient.post('/admin/users', payload),
  toggleUserLock(user) {
    return apiClient.patch('/admin/users/' + user.id, {
      status: user.status === 'locked' ? 'active' : 'locked', must_change_password: Boolean(user.must_change_password),
    });
  },
  requirePasswordChange(user) {
    return apiClient.patch('/admin/users/' + user.id, { status: user.status, must_change_password: true });
  },
  async getTutors({ status, keyword } = {}) {
    const [tutors, catalogs] = await Promise.all([
      apiClient.list('/admin/tutors', { params: { status } }), getCatalogs(true),
    ]);
    const subjects = byId(catalogs.subjects);
    const districts = byId(catalogs.districts);
    const wards = byId(catalogs.wards);
    return result(tutors.filter((row) => contains(keyword, [row.full_name, row.email, row.phone])).map((row) => ({
      ...row, district_name: districts.get(row.district_id)?.name, ward_name: wards.get(row.ward_id)?.name,
      subjects: row.subjects.map((subject) => subjects.get(subject.subject_id)).filter(Boolean),
      rating_avg: Number(row.rating_avg),
    })));
  },
  reviewTutor(id, { status, rejection_reason, pay_rate_per_hour }) {
    return apiClient.post('/admin/tutors/' + id + '/' + (status === 'approved' ? 'approve' : 'reject'), {
      rejection_reason, pay_rate_per_hour: pay_rate_per_hour === '' ? undefined : pay_rate_per_hour,
    });
  },
  async getStudentsAndParents() {
    const [students, users, catalogs] = await Promise.all([apiClient.list('/students'), apiClient.list('/admin/users'), getCatalogs(true)]);
    const parents = users.filter((row) => row.role === 'parent' && !row.deleted_at);
    const parentById = byId(parents);
    const districts = byId(catalogs.districts);
    return result({
      ...catalogs, parents: parents.map((row) => ({ ...row, childrenCount: students.filter((student) => student.parent_user_id === row.id).length })),
      students: students.map((row) => studentDto(row, parentById, districts)),
    });
  },
  saveStudent({ id, ...payload }) {
    return id ? apiClient.patch('/students/' + id, payload) : apiClient.post('/students', payload);
  },
  async getCatalogs() {
    const catalogs = await getCatalogs(true);
    return result({ ...catalogs, tuition_plans: catalogs.tuitionPlans });
  },
  addSubject: (payload) => apiClient.post('/admin/subjects', payload),
  toggleSubjectActive(subject) {
    return apiClient.put('/admin/subjects/' + subject.id, { name: subject.name, color: subject.color, active: !Number(subject.active) });
  },
  addTuitionPlan({ sessions_count, ...payload }) {
    return apiClient.post('/admin/tuition-plans', { ...payload, sessions_count: sessions_count || null });
  },
  async getLeads({ status, source } = {}) {
    const [leads, subjects] = await Promise.all([
      apiClient.list('/admin/leads', { params: { status } }), apiClient.list('/admin/subjects'),
    ]);
    const subjectById = byId(subjects);
    return result(leads.filter((row) => !source || row.source === source).map((row) => ({
      ...row, subject_name: subjectById.get(row.subject_id)?.name,
    })));
  },
  updateLead: (id, payload) => apiClient.patch('/admin/leads/' + id, {
    ...payload, note: payload.note?.trim() || null,
  }),
  async getMatchingData() {
    const [requests, students, users, tutors, catalogs] = await Promise.all([
      matchDetails(), apiClient.list('/students'), apiClient.list('/admin/users'), apiClient.list('/admin/tutors'), getCatalogs(true),
    ]);
    const studentById = byId(students);
    const userById = byId(users);
    const tutorById = byId(tutors);
    const subjects = byId(catalogs.subjects);
    const districts = byId(catalogs.districts);
    return result(requests.map((request) => ({
      ...request, student_name: studentById.get(request.student_id)?.full_name,
      parent_name: userById.get(request.parent_user_id)?.full_name,
      subject_name: subjects.get(request.subject_id)?.name, district_name: districts.get(request.district_id)?.name,
      suggestions: request.suggestions.map((row) => ({
        ...row, tutor_name: row.full_name, tutor_rate: tutorById.get(row.tutor_id)?.hourly_rate,
      })),
    })));
  },
  async generateMatchSuggestions(id) {
    const { data } = await apiClient.post('/admin/match-requests/' + id + '/generate', {}, idempotency());
    return result(data.suggestions.length);
  },
  reviewSuggestion: (id, status) => apiClient.post('/admin/match-suggestions/' + id + '/' + (status === 'approved' ? 'approve' : 'reject')),
  async getClassesData() {
    const [classes, tutors, students, subjects, sessions, requests, tuitionPlans] = await Promise.all([
      apiClient.list('/classes'), apiClient.list('/admin/tutors', { params: { status: 'approved' } }),
      apiClient.list('/students'), apiClient.list('/subjects'), apiClient.list('/sessions'), matchDetails(),
      apiClient.list('/tuition-plans'),
    ]);
    const proposals = requests.filter((row) => row.status === 'approved').flatMap((request) =>
      request.suggestions.filter((row) => row.status === 'approved' && row.selected_at && row.confirmed_at)
        .map((row) => ({ ...row, student_id: request.student_id, subject_id: request.subject_id, mode: request.mode })));
    return result({
      classes: await Promise.all(classes.map(async (row) => ({
        ...row, sessions: sessions.filter((session) => session.class_id === row.id),
        rules: await getData('/classes/' + row.id + '/schedule-rules'),
      }))),
      tutors: tutors.filter((row) => row.user_status === 'active'),
      students: students.filter((row) => row.status === 'active'), subjects, proposals, tuitionPlans,
    });
  },
  async createClass({ activateNow, ...payload }) {
    const saved = await apiClient.post('/admin/classes', payload);
    if (activateNow) {
      try {
        await this.confirmClass(saved.data.id);
      } catch (error) {
        throw new ApiError({ status: error.status, message: 'Đã tạo lớp nháp #' + saved.data.id + ', kích hoạt thất bại. ' + error.message });
      }
    }
    return saved;
  },
  confirmClass: (id) => apiClient.post('/admin/classes/' + id + '/activate'),
  closeClass: (id, action) => apiClient.post('/admin/classes/' + id + '/' + action),
  setScheduleRules: (id, items) => apiClient.put('/admin/classes/' + id + '/schedule-rules', { items }),
  generateSessions: (id, payload) => apiClient.post('/admin/classes/' + id + '/generate-sessions', payload),
  addSessionToClass: (id, payload) => apiClient.post('/admin/classes/' + id + '/sessions', { ...payload, start_at: dateTimeVN(payload.start_at) }),
  cancelSession: (id, reason) => apiClient.post('/admin/sessions/' + id + '/cancel', { reason }),
  async getOperationsData() {
    const [changes, reports, rows, classes, students, users] = await Promise.all([
      apiClient.list('/change-requests'), apiClient.list('/session-reports'), apiClient.list('/sessions'),
      apiClient.list('/classes'), apiClient.list('/students'), apiClient.list('/admin/users'),
    ]);
    const byStudent = byId(students);
    const byUser = byId(users);
    return result({
      changeRequests: withChangeNames(changes, withSessionNames(rows, classes)).map((row) => ({
        ...row, requester_name: byUser.get(row.requested_by_user_id)?.full_name,
      })),
      reports: reports.map((row) => ({ ...row, session_start_at: row.start_at, student_name: byStudent.get(row.student_id)?.full_name })),
    });
  },
  handleChangeRequest: (id, { status, handled_note }) => apiClient.post('/admin/change-requests/' + id + '/' + (status === 'approved' ? 'approve' : 'reject'), { handled_note }),
  reviewSessionReport: (id, { action }) => apiClient.post('/admin/session-reports/' + id + '/' + action),
  async getInvoicesData() {
    const [invoices, sessions, classes, users] = await Promise.all([
      invoiceDetails(), apiClient.list('/sessions'), apiClient.list('/classes'), apiClient.list('/admin/users'),
    ]);
    const byClass = byId(classes);
    const byUser = byId(users);
    const bySession = byId(sessions);
    const alreadyBilled = new Set(invoices.flatMap((row) => row.items.filter((item) => item.status === 'active').map((item) => item.session_id)));
    const billedLessonRoots = new Set(sessions.filter((row) => alreadyBilled.has(row.id)).map((row) => row.makeup_of_session_id ?? row.id));
    return result({
      invoices: invoices.map((row) => ({
        ...row, parent_name: byUser.get(row.parent_user_id)?.full_name,
        study_months: [...new Set(row.items.map((item) => bySession.get(item.session_id)?.start_at.slice(0, 7)).filter(Boolean))],
      })),
      classes,
      unbilledSessions: withSessionNames(sessions, classes)
        .filter((row) => row.status !== 'cancelled' && !billedLessonRoots.has(row.makeup_of_session_id ?? row.id))
        .map((row) => ({ ...row, price_per_session: byClass.get(row.class_id)?.price_per_session })),
    });
  },
  createInvoiceFromSessions: (payload) => apiClient.post('/admin/invoices', {
    ...payload, description: payload.description?.trim() || null,
  }),
  pendingPayment(invoiceId) {
    const actor = authService.getCurrentUser()?.id;
    return storage.get('payment_' + actor + '_' + invoiceId)?.payload;
  },
  async recordPayment(invoiceId, { amount, method, note = '', paymentTime = null }) {
    const payload = { amount, method, note: note?.trim() || null };
    const actor = authService.getCurrentUser()?.id;
    const storageKey = 'payment_' + actor + '_' + invoiceId;
    const normalizedTime = dateTimeVN(paymentTime);
    const fingerprint = JSON.stringify({ ...payload, paid_at: normalizedTime });
    const stored = storage.get(storageKey);
    if (stored && stored.fingerprint !== fingerprint) {
      const invoice = await getData('/invoices/' + invoiceId);
      throw new ApiError({
        status: 409,
        message: 'Khoản thu trước chưa xác nhận kết quả. Hãy gửi lại đúng nội dung cũ trước. Số tiền còn phải thu hiện tại: ' + invoice.remaining_amount + '.',
      });
    }
    // Khi mạng gián đoạn, yêu cầu gửi lại phải mang đúng khóa cũ để API không ghi thêm khoản thu.
    const key = stored?.key ?? requestKey();
    const paid_at = stored?.paid_at ?? normalizedTime ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    storage.set(storageKey, { key, fingerprint, paid_at, payload: { ...payload, paymentTime } });
    try {
      const response = await apiClient.post('/admin/invoices/' + invoiceId + '/payments', { ...payload, paid_at }, idempotency(key));
      storage.remove(storageKey);
      return response;
    } catch (error) {
      if (error.status >= 400 && error.status < 500 && !stored) storage.remove(storageKey);
      throw error;
    }
  },
  voidInvoice: (id, reason) => apiClient.post('/admin/invoices/' + id + '/void', { reason }),
  voidPayment: (id, reason) => apiClient.post('/admin/payments/' + id + '/void', { reason }),
  async getPayrollData() {
    const [{ periods, items }, tutors] = await Promise.all([payrollData(), apiClient.list('/admin/tutors')]);
    const byTutor = byId(tutors);
    return result({ periods, items: items.map((row) => ({ ...row, tutor_name: byTutor.get(row.tutor_id)?.full_name })) });
  },
  createPayrollPeriod: (period) => apiClient.post('/admin/payroll-periods', { period_month: monthStart(period) }),
  calculatePayroll: (id) => apiClient.post('/admin/payroll-periods/' + id + '/calculate'),
  adjustPayrollItem: (id, body) => apiClient.patch('/admin/payroll-items/' + id, {
    ...body, note: body.note?.trim() || null,
  }),
  lockPayrollPeriod: (id) => apiClient.post('/admin/payroll-periods/' + id + '/lock'),
  markPayrollPaid: (id, body) => apiClient.post('/admin/payroll-items/' + id + '/pay', body),
  async getAlertsAndLogsData() {
    const [students, users, alerts, audits, reviews, aiUsage] = await Promise.all([
      apiClient.list('/students'), apiClient.list('/admin/users'), apiClient.list('/admin/alert-contacts'),
      apiClient.list('/admin/audit-logs'), apiClient.list('/reviews'), apiClient.list('/admin/ai-usage'),
    ]);
    const byUser = byId(users);
    const byStudent = byId(students);
    const latestAlerts = new Map();
    for (const alert of alerts) if (!latestAlerts.has(alert.student_id)) latestAlerts.set(alert.student_id, alert);
    return result({
      studentRisks: students.map((row) => ({
        student_id: row.id, student_name: row.full_name, parent_user_id: row.parent_user_id,
        parent_name: byUser.get(row.parent_user_id)?.full_name, parent_phone: byUser.get(row.parent_user_id)?.phone,
        risk_score: latestAlerts.get(row.id)?.risk_score, risk_level: latestAlerts.get(row.id)?.risk_level,
      })),
      alertContacts: alerts.map((row) => ({ ...row, student_name: byStudent.get(row.student_id)?.full_name })),
      auditLogs: audits.map((row) => ({ ...row, actor_name: byUser.get(row.user_id)?.full_name ?? 'Hệ thống' })),
      reviews, aiUsage,
    });
  },
  recordAlertContact: (body) => apiClient.post('/admin/alert-contacts', { ...body, risk_score: Number(body.risk_score) }),
};
