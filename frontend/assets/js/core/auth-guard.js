import { authService } from '../services/auth.service.js';
import { renderState } from './ui.js';

export function getBasePath() {
  return document.body?.dataset?.basePath || './';
}

function redirect(path) {
  location.replace(getBasePath() + path);
}

export async function requireAuth(allowedRoles = []) {
  const host = document.getElementById('pageContent') ?? document.querySelector('main');
  let user;
  try {
    user = await authService.refreshUser();
  } catch (error) {
    if (error.status !== 401) renderState(host, { type: 'error', title: 'Không kiểm tra được phiên', message: error.message, onRetry: () => location.reload() });
    return null;
  }
  if (!user) {
    redirect('login.html');
    return null;
  }
  if (user.must_change_password && !location.pathname.endsWith('/shared/account.html')) {
    redirect('pages/shared/account.html');
    return null;
  }
  if (allowedRoles.length && !allowedRoles.includes(user.role)) {
    renderState(host, {
      type: 'forbidden', title: 'Không có quyền truy cập khu vực này',
      message: 'Tài khoản hiện tại không thuộc vai trò được phép mở trang này.',
      retryLabel: 'Về bảng điều khiển của tôi',
      onRetry: () => redirect(authService.getHomePathByRole(user.role)),
    });
    return null;
  }
  return user;
}

export async function redirectIfAuthenticated() {
  if (!authService.getSession()) return false;
  const user = await authService.refreshUser();
  if (!user) return false;
  redirect(user.must_change_password ? 'pages/shared/account.html' : authService.getHomePathByRole(user.role));
  return true;
}
