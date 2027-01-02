// The site's public settings (Settings in the dashboard): site name and
// contact details, languages, currencies, dates and the countries the
// company does not serve. Loaded once per page load; the last copy is kept
// in the browser so the next visit starts with it.
import apiClient from './apiClient';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';
const STORAGE_KEY = 'publicSettings';

const readStored = () => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

let current = readStored();
let request = null;
const listeners = new Set();

export const getPublicSettings = () => current;

export const loadPublicSettings = ({ fresh = false } = {}) => {
  if (!request || fresh) {
    request = apiClient
      .get(`${API_URL}/api/settings/public`)
      .then(response => {
        const data = response?.data?.data || null;
        if (data) {
          current = data;
          try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch { /* Storage can be unavailable. */ }
          listeners.forEach(listener => listener(data));
        }
        return data || current;
      })
      .catch(() => {
        request = null;
        return current;
      });
  }
  return request;
};

export const subscribePublicSettings = listener => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// For tests, and after the administrator saves settings.
export const resetPublicSettings = () => {
  current = null;
  request = null;
  try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* Storage can be unavailable. */ }
};
