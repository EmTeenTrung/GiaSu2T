import { apiClient } from './api-client.js';
import { authService } from './auth.service.js';
import { updateAccountProfile } from './shared.service.js';
import {
  amountTotal, byId, dateTimeVN, getCatalogs, getData, invoiceDetails, matchDetails, monthStart,
  notificationDto, result,
} from './data-adapters.js';

function enrichStudents(students, catalogs) {
  const districts = byId(catalogs.districts);
  const wards = byId(catalogs.wards);
  return students.map((student) => ({
    ...student,
    district_name: districts.get(student.district_id)?.name ?? '',
    ward_name: wards.get(student.ward_id)?.name ?? '',
  }));
}

export function withSessionNames(sessions, classes) {
  const classrooms = byId(classes);
  return sessions.map((session) => {
    const classroom = classrooms.get(session.class_id);
    return {
      ...session,
      class_name: classroom?.name,
      student_name: classroom?.student_name,
      mode: classroom?.mode,
    };
  });
}

export function withChangeNames(changes, sessions) {
  const bySession = byId(sessions);
  return changes.map((change) => ({
    ...change,
    class_name: bySession.get(change.session_id)?.class_name,
    session_start_at: bySession.get(change.session_id)?.start_at,
  }));
}

export const parentService = {
  async getDashboardData() {
    const [students, classes, rows, invoices, notifications] = await Promise.all([
      apiClient.list('/students'), apiClient.list('/classes'), apiClient.list('/sessions'), invoiceDetails(),
      apiClient.list('/notifications'),
    ]);
    const sessions = withSessionNames(rows, classes);
    const unpaid = invoices.filter((invoice) => ['unpaid', 'partial'].includes(invoice.status));
    return result({
      students, activeClassesCount: classes.filter((row) => row.status === 'active').length,
      upcomingSessions: sessions.filter((row) => row.status === 'scheduled' && Date.parse(row.start_at) >= Date.now()).slice(0, 5),
      recentSessions: sessions.filter((row) => row.status === 'done').reverse().slice(0, 5),
      unpaidInvoicesCount: unpaid.length, totalUnpaidAmount: amountTotal(unpaid, 'remaining_amount'),
      notifications: notifications.slice(0, 5).map(notificationDto),
    });
  },
  async getProfileAndStudents() {
    const [parent, students, catalogs] = await Promise.all([
      authService.refreshUser(), apiClient.list('/students'), getCatalogs(),
    ]);
    return result({ parent, ...catalogs, students: enrichStudents(students, catalogs) });
  },
  updateParentProfile: updateAccountProfile,
  saveStudent({ id, ...payload }) {
    return id ? apiClient.patch('/students/' + id, payload) : apiClient.post('/students', payload);
  },
  async getFindTutorData() {
    const [catalogs, students, requests, tutors] = await Promise.all([
      getCatalogs(), apiClient.list('/students'), matchDetails(), apiClient.list('/tutors'),
    ]);
    const studentById = byId(students);
    const subjects = byId(catalogs.subjects);
    const districts = byId(catalogs.districts);
    const tutorById = byId(tutors);
    return result({
      ...catalogs, students,
      requests: requests.map((request) => ({
        ...request, student_name: studentById.get(request.student_id)?.full_name,
        subject_name: subjects.get(request.subject_id)?.name, district_name: districts.get(request.district_id)?.name,
        suggestions: request.suggestions.map((suggestion) => {
          const tutor = tutorById.get(suggestion.tutor_id);
          return {
            ...suggestion, tutor_name: suggestion.full_name, tutor_education: tutor?.education ?? '',
            tutor_rate: tutor?.hourly_rate ?? null, tutor_rating: tutor?.rating_avg ?? null,
          };
        }),
      })),
    });
  },
  createMatchRequest(payload) {
    return apiClient.post('/match-requests', { ...payload, preferred_slots: payload.preferred_slots ?? [] });
  },
  selectSuggestion: (id) => apiClient.post('/match-suggestions/' + id + '/select'),
  async getClassesAndSessions() {
    const [classes, rows, reports, changes] = await Promise.all([
      apiClient.list('/classes'), apiClient.list('/sessions'), apiClient.list('/session-reports'),
      apiClient.list('/change-requests'),
    ]);
    const sessions = withSessionNames(rows, classes);
    const reportBySession = new Map(reports.map((report) => [report.session_id, report]));
    return result({
      classes: await Promise.all(classes.map(async (classroom) => ({
        ...classroom,
        rules: await getData('/classes/' + classroom.id + '/schedule-rules'),
        sessions: sessions.filter((row) => row.class_id === classroom.id)
          .map((row) => ({ ...row, report: reportBySession.get(row.id) })),
      }))),
      changeRequests: withChangeNames(changes, sessions),
    });
  },
  createChangeRequest({ proposed_start_at, ...payload }) {
    return apiClient.post('/change-requests', { ...payload, proposed_start_at: dateTimeVN(proposed_start_at) });
  },
  async getMyInvoices() {
    return result(await invoiceDetails());
  },
  async getReviewData() {
    const [classes, sessions, reviews] = await Promise.all([
      apiClient.list('/classes'), apiClient.list('/sessions'), apiClient.list('/reviews'),
    ]);
    const doneClasses = new Set(sessions.filter((row) => row.status === 'done' &&
      ['present', 'late'].includes(row.attendance_status)).map((row) => row.class_id));
    const pairs = new Map();
    for (const classroom of classes) {
      if (doneClasses.has(classroom.id)) pairs.set(classroom.tutor_id + ':' + classroom.student_id, classroom);
    }
    return result({ pairs: [...pairs.values()], reviews });
  },
  submitReview({ month_ym, ...payload }) {
    return apiClient.post('/reviews', { ...payload, period_month: monthStart(month_ym) });
  },
};
