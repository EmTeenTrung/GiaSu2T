import { APP_CONFIG } from '../config/app.config.js';

function getKey(key) {
  return `${APP_CONFIG.STORAGE_PREFIX}${key}`;
}

export const storage = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(getKey(key));
      if (raw === null) return fallback;
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  },

  set(key, value) {
    localStorage.setItem(getKey(key), JSON.stringify(value));
  },

  remove(key) {
    localStorage.removeItem(getKey(key));
  },
};