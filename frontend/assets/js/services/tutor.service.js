import { apiClient, idempotency } from './api-client.js';
import { authService } from './auth.service.js';
import { withChangeNames, withSessionNames } from './parent.service.js';
import {
  amountTotal, byId, dateTimeVN, getCatalogs, getData, matchDetails, notificationDto, result, sameId,
} from './data-adapters.js';

async function profileOrNull() {
  try {
    return await getData('/tutor/profile');
  } catch (error) {
    if (error.status !== 404) throw error;
    return null;
  }
}

function resourceId(key, row) {
  return key === 'availability' ? [row.weekday, row.start_time, row.end_time].join('-') : [row.district_id, row.ward_id ?? 'all'].join('-');
}

async function replaceResource(key, transform) {
  const rows = await getData('/tutor/' + key);
  // Backend xác thực toàn bộ bộ lịch/địa bàn và thay thế trong một transaction.
  return apiClient.put('/tutor/' + key, { items: transform(rows) });
}

async function saveReport(sessionId, payload) {
  const reports = await apiClient.list('/session-reports');
  const report = reports.find((row) => sameId(row.session_id, sessionId));
  return report
    ? apiClient.patch('/session-reports/' + report.id, payload)
    : apiClient.post('/sessions/' + sessionId + '/report', payload);
}

export const tutorService = {
  async getDashboardData() {
    const [profile, classes, rows, changes, proposals, payroll, notifications] = await Promise.all([
      profileOrNull(), apiClient.list('/classes'), apiClient.list('/sessions'), apiClient.list('/change-requests'),
      this.getMatchProposals(), apiClient.list('/tutor/payroll-items'), apiClient.list('/notifications'),
    ]);
    const sessions = withSessionNames(rows, classes);
    return result({
      tutorStatus: profile?.status ?? 'pending',
      activeClassesCount: classes.filter((row) => row.status === 'active').length,
      doneSessionsCount: sessions.filter((row) => row.status === 'done').length,
      upcomingSessions: sessions.filter((row) => row.status === 'scheduled' && Date.parse(row.start_at) >= Date.now()).slice(0, 5),
      pendingChangeRequests: changes.filter((row) => row.status === 'pending').length,
      pendingConfirmProposals: proposals.data.filter((row) => !row.confirmed_at).length,
      pendingPayrollAmount: amountTotal(payroll.filter((row) => row.payment_status === 'pending'), 'net_amount'),
      notifications: notifications.slice(0, 5).map(notificationDto),
    });
  },
  async getProfileData() {
    const [user, profile, catalogs] = await Promise.all([authService.refreshUser(), profileOrNull(), getCatalogs()]);
    const [subjects, availability, areas] = profile ? await Promise.all([
      getData('/tutor/subjects'), getData('/tutor/availability'), getData('/tutor/service-areas'),
    ]) : [[], [], []];
    const districts = byId(catalogs.districts);
    const wards = byId(catalogs.wards);
    return result({
      user, tutor: profile ?? { status: 'pending', grade_levels: [], teaching_modes: [] }, catalogs, hasProfile: Boolean(profile),
      subjectIds: subjects.map((row) => row.subject_id),
      availability: availability.map((row) => ({ ...row, id: resourceId('availability', row) })),
      serviceAreas: areas.map((row) => ({
        ...row, id: resourceId('service-areas', row), district_name: districts.get(row.district_id)?.name,
        ward_name: wards.get(row.ward_id)?.name,
      })),
    });
  },
  updateProfile({ subjectIds, years_experience, ...profile }) {
    return apiClient.patch('/tutor/profile', {
      ...profile, years_experience: Number(years_experience || 0), subject_ids: subjectIds,
    });
  },
  resubmitProfile: () => apiClient.post('/tutor/profile/resubmit'),
  addAvailability(item) {
    return replaceResource('availability', (rows) => [...rows, item]);
  },
  deleteAvailability(id) {
    return replaceResource('availability', (rows) => rows.filter((row) => resourceId('availability', row) !== id));
  },
  addServiceArea(item) {
    return replaceResource('service-areas', (rows) => [...rows, item]);
  },
  deleteServiceArea(id) {
    return replaceResource('service-areas', (rows) => rows.filter((row) => resourceId('service-areas', row) !== id));
  },
  async getMatchProposals() {
    const [requests, catalogs] = await Promise.all([matchDetails(), getCatalogs()]);
    const subjects = byId(catalogs.subjects);
    const districts = byId(catalogs.districts);
    return result(requests.flatMap(({ suggestions, ...request }) => suggestions.map((row) => ({
      ...request, ...row, subject_name: subjects.get(request.subject_id)?.name,
      district_name: districts.get(request.district_id)?.name, student_name: request.student_name,
    }))));
  },
  respondMatchProposal: (id) => apiClient.post('/match-suggestions/' + id + '/confirm'),
  async getMyClasses() {
    const rows = await apiClient.list('/classes');
    return result(await Promise.all(rows.map(async (row) => ({
      ...row, student: { full_name: row.student_name, grade: row.grade, address: row.address },
      rules: await getData('/classes/' + row.id + '/schedule-rules'),
    }))));
  },
  async getMySessions(status) {
    const [rows, classes, reports] = await Promise.all([
      apiClient.list('/sessions'), apiClient.list('/classes'), apiClient.list('/session-reports'),
    ]);
    const reportBySession = new Map(reports.map((report) => [report.session_id, report]));
    return result(withSessionNames(rows, classes).reverse().filter((row) => !status || row.status === status)
      .map((row) => ({ ...row, report: reportBySession.get(row.id) })));
  },
  markAttendance(id, payload) {
    return apiClient.post('/sessions/' + id + '/complete', {
      ...payload,
      // Ghi chú không bắt buộc; null thể hiện chưa nhập, chuỗi rỗng bị validation từ chối.
      attendance_note: payload.attendance_note?.trim() || null,
    });
  },
  async generateAiReportDraft(sessionId, bullets) {
    const { data } = await saveReport(sessionId, { bullets });
    return apiClient.post('/session-reports/' + data.id + '/generate', {}, idempotency());
  },
  saveSessionReport(sessionId, { bullets, final_text }) {
    return saveReport(sessionId, { bullets, final_text: final_text?.trim() || null });
  },
  async getMyChangeRequests() {
    const [changes, { data: sessions }] = await Promise.all([apiClient.list('/change-requests'), this.getMySessions()]);
    return result({ requests: withChangeNames(changes, sessions), sessions });
  },
  createChangeRequest({ proposed_start_at, ...payload }) {
    return apiClient.post('/change-requests', { ...payload, proposed_start_at: dateTimeVN(proposed_start_at) });
  },
  async getMyPayroll() {
    const rows = await apiClient.list('/tutor/payroll-items');
    return result(await Promise.all(rows.map(async (row) => ({
      ...row, ...await getData('/tutor/payroll-items/' + row.id),
    }))));
  },
};
