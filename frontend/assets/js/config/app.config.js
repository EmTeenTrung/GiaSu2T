import { API_BASE_URL } from './runtime.config.js';

export const APP_CONFIG = {
  APP_NAME: 'GiaSu2T',
  APP_TAGLINE: 'Hệ thống quản lý trung tâm gia sư thông minh',
  API_BASE_URL,
  REQUEST_TIMEOUT_MS: 20000,
  STORAGE_PREFIX: 'giasu2t_api_',
  TIMEZONE: 'Asia/Ho_Chi_Minh',
};

export const ENUMS = {
  ROLES: ['admin', 'tutor', 'parent'],
  USER_STATUS: ['active', 'pending', 'locked'],
  TUTOR_STATUS: ['pending', 'approved', 'rejected'],
  STUDENT_STATUS: ['active', 'paused', 'dropped'],
  TEACHING_MODES: ['home', 'online'],
  PLAN_KINDS: ['per_session', 'package'],
  CLASS_STATUS: ['draft', 'active', 'completed', 'cancelled'],
  SESSION_STATUS: ['scheduled', 'done', 'cancelled'],
  ATTENDANCE_STATUS: ['present', 'late', 'absent_excused', 'absent_unexcused'],
  REPORT_STATUS: ['draft', 'approved', 'sent'],
  CHANGE_REQUEST_TYPES: ['absence', 'reschedule', 'makeup'],
  CHANGE_REQUEST_STATUS: ['pending', 'approved', 'rejected'],
  INVOICE_STATUS: ['unpaid', 'partial', 'paid', 'void'],
  PAYMENT_METHODS: ['cash', 'transfer'],
  PAYROLL_PERIOD_STATUS: ['open', 'locked'],
  PAYROLL_PAYMENT_STATUS: ['pending', 'paid'],
  LEAD_SOURCES: ['chatbot', 'form'],
  LEAD_STATUS: ['new', 'contacted', 'enrolled', 'lost'],
  MATCH_REQUEST_STATUS: ['new', 'matched', 'approved', 'rejected', 'closed'],
  MATCH_SUGGESTION_STATUS: ['proposed', 'approved', 'rejected'],
  RISK_LEVELS: ['low', 'medium', 'high'],
};

export const ROLE_HOME = {
  admin: 'pages/admin/dashboard.html',
  tutor: 'pages/tutor/dashboard.html',
  parent: 'pages/parent/dashboard.html',
};
