import { storage } from '../core/storage.js';
import { apiClient, ApiError, idempotency, requestKey } from './api-client.js';
import { authService } from './auth.service.js';
import { getData, notificationDto } from './data-adapters.js';

export async function getMyNotifications({ onlyUnread = false, type = 'all' } = {}) {
  const rows = (await apiClient.list('/notifications')).map(notificationDto);
  return {
    items: rows.filter((row) => (!onlyUnread || !row.is_read) && (type === 'all' || row.type === type)),
    unreadCount: rows.filter((row) => !row.is_read).length,
    total: rows.length,
  };
}

export const markNotificationRead = (id) => apiClient.post('/notifications/' + id + '/read');

export async function markAllNotificationsRead() {
  const { items } = await getMyNotifications({ onlyUnread: true });
  for (const item of items) await markNotificationRead(item.id);
  return { updatedCount: items.length };
}

export async function getAccountInfo() {
  const user = await authService.refreshUser();
  if (!user || user.must_change_password) return user;
  if (user.role === 'parent') {
    const { meta } = await apiClient.get('/students', { params: { page_size: 1 } });
    return { ...user, roleSummary: { studentCount: meta.total } };
  }
  if (user.role === 'tutor') {
    try {
      const profile = await getData('/tutor/profile');
      return { ...user, roleSummary: { tutorStatus: profile.status } };
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }
  return user;
}

export async function updateAccountProfile(profile) {
  const { data } = await apiClient.patch('/auth/me', profile);
  const session = authService.getSession();
  if (session) storage.set('session', { ...session, user: data });
  return data;
}

export async function changePassword({ currentPassword, newPassword, confirmPassword }) {
  if (newPassword !== confirmPassword) throw new ApiError({ status: 400, message: 'Xác nhận mật khẩu không khớp.' });
  await apiClient.post('/auth/change-password', { current_password: currentPassword, new_password: newPassword });
  storage.remove('session');
}

function chatOptions(chat) {
  return chat.guest_token ? { headers: { 'X-Guest-Token': chat.guest_token } } : {};
}

let openingChat;
export async function getOrCreateChatSession() {
  const owner = authService.getCurrentUser()?.id ?? 'guest';
  if (openingChat?.owner === owner) return openingChat.promise;
  const key = 'chat_' + owner;
  const promise = (async () => {
    let session = storage.get(key);
    if (session) {
      try {
        const rows = await apiClient.list('/chat-sessions/' + session.id + '/messages', chatOptions(session));
        return { session, messages: rows.reverse().map((row) => ({ ...row, sender: row.role })) };
      } catch (error) {
        if (error.status !== 404) throw error;
        storage.remove(key);
      }
    }
    session = (await apiClient.post('/chat-sessions')).data;
    storage.set(key, session);
    return { session, messages: [] };
  })();
  openingChat = { owner, promise };
  try {
    return await promise;
  } finally {
    if (openingChat?.promise === promise) openingChat = null;
  }
}

export async function sendChatMessage(content) {
  const { session } = await getOrCreateChatSession();
  const options = { headers: { ...chatOptions(session).headers, ...idempotency(requestKey()).headers } };
  const { data } = await apiClient.post('/chat-sessions/' + session.id + '/messages', { content }, options);
  const created_at = new Date().toISOString();
  return {
    userMessage: { sender: 'user', content, created_at },
    botMessage: { sender: 'bot', content: data.reply, created_at, ai_mode: data.ai_mode },
  };
}

export async function submitChatbotLead({ parent_name, phone, grade, mode, note }) {
  return (await apiClient.post('/leads', {
    name: parent_name, phone, grade: grade || null, need_text: [note, mode === 'online' ? 'Online' : 'Tại nhà'].filter(Boolean).join(' · '),
    source: 'chatbot',
  })).data;
}

export const sharedService = {
  getMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  getAccountInfo,
  updateAccountProfile,
  changePassword,
  getOrCreateChatSession,
  sendChatMessage,
  submitChatbotLead,
};
