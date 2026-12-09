export const SAVED_SESSION_KEY = 'respicare_complete_session_v8';
export const SAVED_TAB_KEY = 'respicare_dash_tab_v8';

export function readSavedSession() {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = localStorage.getItem(SAVED_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.active === true && parsed.states && typeof parsed.states === 'object') {
      return parsed;
    }
  } catch {}
  return null;
}

export function writeSavedSession(statesObj, dashboardView = 'dashboard') {
  if (typeof window === 'undefined' || !window.localStorage) return;
  if (window.__respicareLoggingOut) return;
  if (!statesObj || typeof statesObj !== 'object') return;

  try {
    const prev = readSavedSession() || { active: true, states: {} };
    const nextStates = { ...prev.states };

    for (const [key, val] of Object.entries(statesObj)) {
      if (val === undefined) continue;

      // Jangan timpa objek profil/user yang sudah terisi dengan null saat proses muat ulang awal
      if (val === null && nextStates[key] && typeof nextStates[key] === 'object' && !Array.isArray(nextStates[key])) {
        continue;
      }

      // Gabungkan objek profil/user agar field penting (name, rmCode, phone, diagnosis, dll.) tidak hilang
      if (
        val &&
        typeof val === 'object' &&
        !Array.isArray(val) &&
        nextStates[key] &&
        typeof nextStates[key] === 'object' &&
        !Array.isArray(nextStates[key])
      ) {
        nextStates[key] = { ...nextStates[key], ...val };
        continue;
      }

      // Jangan timpa daftar jadwal/log/akun yang sudah ada dengan array kosong saat loading awal
      if (Array.isArray(val) && val.length === 0 && Array.isArray(nextStates[key]) && nextStates[key].length > 0) {
        continue;
      }

      nextStates[key] = val;
    }

    const nextPayload = {
      active: true,
      dashboardView: dashboardView || prev.dashboardView || 'dashboard',
      states: nextStates,
      updatedAt: Date.now(),
    };

    localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify(nextPayload));

    // Sinkronkan profil lengkap ke respicare_current_user untuk keperluan Ekspor Laporan PDF/Excel
    const userObj = nextStates.currentUser || nextStates.user || nextStates.authUser || {};
    const profileObj =
      nextStates.patientProfile ||
      nextStates.activePatient ||
      nextStates.selectedPatient ||
      nextStates.patient ||
      nextStates.profile ||
      {};
    const combinedProfile = {
      ...(typeof userObj === 'object' && userObj ? userObj : {}),
      ...(typeof profileObj === 'object' && profileObj ? profileObj : {}),
    };
    if (Object.keys(combinedProfile).length > 0) {
      localStorage.setItem('respicare_current_user', JSON.stringify(combinedProfile));
    }
  } catch {}
}

export function clearUserSession() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  window.__respicareLoggingOut = true;
  try {
    localStorage.removeItem(SAVED_SESSION_KEY);
    localStorage.removeItem(SAVED_TAB_KEY);
    localStorage.removeItem('respicare_full_session_v7');
    localStorage.removeItem('respicare_dash_tab_v7');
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