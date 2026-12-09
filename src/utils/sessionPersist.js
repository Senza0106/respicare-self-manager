export const SAVED_SESSION_KEY = 'respicare_full_session_v7';
export const SAVED_TAB_KEY = 'respicare_dash_tab_v7';

export function readSavedSession() {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = localStorage.getItem(SAVED_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.user && typeof parsed.user === 'object') {
      return parsed;
    }
  } catch {}
  return null;
}

export function writeSavedSession(payload) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  if (window.__respicareLoggingOut) return;
  if (!payload || !payload.user || typeof payload.user !== 'object') return;

  try {
    const prev = readSavedSession() || {};
    const mergedUser = { ...(prev.user || {}), ...payload.user };
    const next = {
      user: mergedUser,
      role: payload.role || prev.role || mergedUser.role || 'pasien',
      dashboardView: payload.dashboardView || prev.dashboardView || 'dashboard',
      schedules:
        Array.isArray(payload.schedules) && payload.schedules.length > 0
          ? payload.schedules
          : Array.isArray(prev.schedules)
            ? prev.schedules
            : [],
      updatedAt: Date.now(),
    };
    localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify(next));
    localStorage.setItem('respicare_current_user', JSON.stringify(mergedUser));
  } catch {}
}

export function clearUserSession() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  window.__respicareLoggingOut = true;
  try {
    localStorage.removeItem(SAVED_SESSION_KEY);
    localStorage.removeItem(SAVED_TAB_KEY);
    localStorage.removeItem('respicare_full_session_v6');
    localStorage.removeItem('respicare_dash_tab_v6');
    localStorage.removeItem('respicare_full_session_v5');
    localStorage.removeItem('respicare_dash_tab_v5');
    localStorage.removeItem('respicare_saved_session_v4');
    localStorage.removeItem('respicare_session_bundle_v3');
    localStorage.removeItem('respicare_current_user');
    localStorage.removeItem('respicare_user');
  } catch {}
  setTimeout(() => {
    window.__respicareLoggingOut = false;
  }, 1500);
}

export function readSavedDashTab() {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    return localStorage.getItem(SAVED_TAB_KEY) || null;
  } catch {
    return null;
  }
}

export function writeSavedDashTab(tabVal) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  if (!tabVal || typeof tabVal !== 'string') return;
  try {
    localStorage.setItem(SAVED_TAB_KEY, tabVal);
  } catch {}
}