import { ROLE_HOME } from '../config/app.config.js';
import { storage } from '../core/storage.js';
import { apiClient } from './api-client.js';

let currentRequest;

export const authService = {
  getSession() {
    const session = storage.get('session');
    return session?.token && session.user ? session : null;
  },
  getCurrentUser() {
    return this.getSession()?.user ?? null;
  },
  getHomePathByRole(role) {
    return ROLE_HOME[role] ?? 'index.html';
  },
  register(payload) {
    return apiClient.post('/auth/register', payload, { anonymous: true });
  },
  async login({ email, password }) {
    const { data } = await apiClient.post('/auth/login', { email, password }, { anonymous: true });
    storage.set('session', data);
    const redirectPath = data.user.must_change_password
      ? 'pages/shared/account.html'
      : this.getHomePathByRole(data.user.role);
    return { data: { ...data, redirectPath } };
  },
  async refreshUser() {
    const session = this.getSession();
    if (!session) return null;
    if (currentRequest?.token === session.token) return currentRequest.promise;
    const promise = apiClient.get('/auth/me').then(({ data }) => {
      if (this.getSession()?.token !== session.token) return null;
      storage.set('session', { ...session, user: data });
      return data;
    }).finally(() => {
      if (currentRequest?.promise === promise) currentRequest = null;
    });
    currentRequest = { token: session.token, promise };
    return promise;
  },
  async logout() {
    try {
      if (this.getSession()) await apiClient.post('/auth/logout');
    } finally {
      storage.remove('session');
    }
  },
};
