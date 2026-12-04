import { APP_CONFIG } from '../config/app.config.js';
import { storage } from '../core/storage.js';

export class ApiError extends Error {
  constructor({ status = 500, code = 'SERVER_ERROR', message = 'Đã xảy ra lỗi.', fieldErrors = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

function redirectForSession(error, session, path) {
  if (!session?.token || storage.get('session')?.token !== session.token || path === '/auth/login') return;
  const basePath = document.body?.dataset.basePath ?? './';
  if (error.status === 401) {
    storage.remove('session');
    if (location.pathname.includes('/pages/')) location.replace(basePath + 'login.html?reason=expired');
  }
  if (error.code === 'PASSWORD_CHANGE_REQUIRED' && !location.pathname.endsWith('/shared/account.html')) {
    storage.set('session', { ...session, user: { ...session.user, must_change_password: true } });
    location.replace(basePath + 'pages/shared/account.html');
  }
}

async function request(method, path, { params = {}, body, headers = {}, anonymous = false } = {}) {
  const base = APP_CONFIG.API_BASE_URL.replace(/\/+$/, '');
  const url = new URL(base + path, location.origin);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }

  const session = anonymous ? null : storage.get('session');
  const requestHeaders = { Accept: 'application/json', ...headers };
  if (body !== undefined) requestHeaders['Content-Type'] = 'application/json';
  if (session?.token) requestHeaders.Authorization = 'Bearer ' + session.token;

  try {
    const response = await fetch(url, {
      method,
      headers: requestHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(APP_CONFIG.REQUEST_TIMEOUT_MS),
      cache: 'no-store',
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new ApiError({
        status: response.status,
        code: payload?.error?.code ?? 'HTTP_ERROR',
        message: payload?.error?.message ?? 'Yêu cầu thất bại (' + response.status + ').',
        fieldErrors: payload?.error?.fields ?? null,
      });
      redirectForSession(error, session, path);
      throw error;
    }
    if (!payload || !Object.hasOwn(payload, 'data')) {
      throw new ApiError({ status: 502, code: 'INVALID_RESPONSE', message: 'Máy chủ trả dữ liệu không đúng định dạng.' });
    }
    return payload;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const timeout = error.name === 'TimeoutError';
    throw new ApiError({
      status: 0,
      code: timeout ? 'TIMEOUT' : 'NETWORK_ERROR',
      message: timeout ? 'Máy chủ phản hồi quá lâu. Vui lòng thử lại.' : 'Không kết nối được API. Kiểm tra backend và cấu hình cổng.',
    });
  }
}

async function list(path, options = {}) {
  const params = { ...options.params, page: 1, page_size: 100 };
  const first = await request('GET', path, { ...options, params });
  const rows = [...first.data];
  const pages = Math.ceil((first.meta?.total ?? rows.length) / params.page_size);
  // Màn hình hiện phân trang từ danh sách đã tải và dùng chung dữ liệu cho các bộ lọc.
  for (let page = 2; page <= pages; page++) {
    const result = await request('GET', path, { ...options, params: { ...params, page } });
    rows.push(...result.data);
  }
  return rows;
}

export const apiClient = {
  get: (path, options) => request('GET', path, options),
  list,
  post: (path, body = {}, options) => request('POST', path, { ...options, body }),
  put: (path, body, options) => request('PUT', path, { ...options, body }),
  patch: (path, body, options) => request('PATCH', path, { ...options, body }),
  delete: (path, options) => request('DELETE', path, options),
};

export function requestKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function idempotency(key = requestKey()) {
  return { headers: { 'Idempotency-Key': key } };
}
