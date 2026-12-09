import * as ReactPersistV8 from 'react';
import { readSavedSession, writeSavedSession, clearUserSession } from './utils/sessionPersist';
import { getLocalDateKey, getScheduleKeys, deepResetNode, syncResetSchedulesToSupabase, markScheduleTakenToday, clearScheduleTakenRecord, isScheduleMarkedTaken } from './utils/dailyReset';
import { logLoginToSupabase, syncAccountToSupabase, syncAllLocalAccountsToSupabase, syncSchedulesToSupabase } from './lib/supabase';
import React, { useState, useEffect } from 'react';
import LandingPage from './components/LandingPage';
import Login, { RespiCareLogo } from './Login';
import Dashboard from './Dashboard';

// Re-export RespiCareLogo
export { RespiCareLogo };

// ==========================================================
// WEB AUDIO API GENTLE REMINDER CHIME ENGINE
// Melodic alert tones (E5 -> G#5 -> B5 -> E6) without external files
// ==========================================================
let audioCtxInstance = null;

const playGentleChime = () => {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtxInstance) {
      audioCtxInstance = new AudioContextClass();
    }
    if (audioCtxInstance.state === 'suspended') {
      audioCtxInstance.resume();
    }

    const now = audioCtxInstance.currentTime;
    const notes = [659.25, 830.61, 987.77, 1318.51];

    notes.forEach((freq, idx) => {
      const osc = audioCtxInstance.createOscillator();
      const gain = audioCtxInstance.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);

      gain.gain.setValueAtTime(0, now + idx * 0.12);
      gain.gain.linearRampToValueAtTime(0.22, now + idx * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.38);

      osc.connect(gain);
      gain.connect(audioCtxInstance.destination);

      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.42);
    });
  } catch (err) {
    console.warn('Audio playback not permitted or unavailable:', err);
  }
};

// ==========================================================
// DEMO DATA (HANYA DIGUNAKAN UNTUK AKUN DEMO)
// ==========================================================
const DEMO_PATIENT = {
  name: 'Sendy Nevertheless',
  rm: 'RM-2026-040',
  email: 'sendyi0110@gmail.com',
  phone: '085832713744',
  address: 'Dusun Dawung Desa Bedug Kec. Ngadiluwih',
  birthPlace: 'Kediri',
  birthDate: '2008-09-01',
  age: '18 tahun',
  gender: 'Laki-laki',
  condition: 'Asma Bronkial & PPOK Derajat 2',
  targetBp: '- mmHg',
  emergencyContact: 'Siti Rahayu (0812-3456-7890)',
  guardianPhone: '081234567890',
  pin: '8492',
  role: 'pasien',
};

const DEMO_GUARDIAN = {
  name: 'Siti Rahayu (Pendamping Demo)',
  email: 'pendamping.demo@respicare.id',
  phone: '081234567890',
  role: 'pendamping',
  pairingCode: 'RM-2026-040',
};

const recordLoginAudit = ({ user, role, patientProfile, isDemoAccount }) => {
  try {
    const logs = JSON.parse(localStorage.getItem('respicare-login-logs') || '[]');
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      loggedInAt: new Date().toISOString(),
      role,
      name: user?.name || patientProfile?.name || '-',
      email: user?.email || patientProfile?.email || '-',
      phone: user?.phone || patientProfile?.phone || patientProfile?.guardianPhone || '-',
      rm: patientProfile?.rm || user?.pairingCode || '-',
      patientName: patientProfile?.name || '-',
      condition: patientProfile?.condition || '-',
      isDemo: Boolean(isDemoAccount),
    };
    const updated = [entry, ...logs].slice(0, 100);
    localStorage.setItem('respicare-login-logs', JSON.stringify(updated));
  } catch (e) {
    console.warn('Gagal mencatat audit login:', e);
  }
};

const DEMO_SCHEDULES = [
  {
    id: 1,
    name: 'Inhaler Budesonide (Controller)',
    time: '07:00',
    type: 'Inhaler',
    status: 'Belum Minum',
    stock: 40,
    dosePerTake: 2,
    unit: 'semprotan',
    instructions:
      'Kocok inhaler 5 detik, buang napas penuh, rapatkan bibir di mouthpiece, hirup perlahan sambil menekan tabung, lalu tahan napas 10 detik.',
    steps: ['Kocok & Buang Napas', 'Hirup Perlahan', 'Tahan Napas 10 Detik'],
  },
  {
    id: 2,
    name: 'Teofilin 150mg',
    time: '08:30',
    type: 'Oral',
    status: 'Belum Minum',
    stock: 24,
    dosePerTake: 1,
    unit: 'tablet',
    instructions:
      'Minum bersama segelas air putih penuh (200-250 ml) setelah makan. Telan tablet secara utuh tanpa dikunyah atau digerus.',
    steps: ['Siapkan Air Putih', 'Minum Sesudah Makan', 'Telan Utuh'],
  },
  {
    id: 3,
    name: 'Inhaler Salbutamol',
    time: '13:00',
    type: 'Inhaler',
    status: 'Sudah Minum',
    stock: 55,
    dosePerTake: 2,
    unit: 'semprotan',
    instructions:
      'Gunakan pelega saat sesak atau pencegahan. Beri jeda 1 menit antar semprotan jika membutuhkan dosis kedua.',
    steps: ['Kocok Inhaler', 'Hisap Kuat & Cepat', 'Bilas Mulut'],
  },
  {
    id: 4,
    name: 'Ambroxol Sirup 30mg/5ml',
    time: '18:00',
    type: 'Sirup',
    status: 'Belum Minum',
    stock: 60,
    dosePerTake: 5,
    unit: 'ml',
    instructions:
      'Kocok botol sirup sebelum diminum. Gunakan sendok takar 5 ml yang disertakan, minum sesudah makan.',
    steps: ['Kocok Botol Sirup', 'Ukur 5 ml Sendok Takar', 'Minum Perlahan & Bilas Sendok'],
  },
];

// Helper memuat jadwal berdasarkan RM pasien
const loadSchedulesForRm = (rm, isDemoUser) => {
  if (isDemoUser || rm === 'RM-2026-040') {
    return DEMO_SCHEDULES;
  }
  if (!rm) return [];
  try {
    const raw = localStorage.getItem(`respicare-schedules-${rm}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const getTodayDateKey = () => new Date().toLocaleDateString('en-CA');

const isScheduleItemTaken = (item) =>
  Boolean(
    item &&
      (item.taken === true ||
        item.isTaken === true ||
        item.completed === true ||
        item.status === 'taken' || item.status === 'diminum' ||
        item.status === 'completed' ||
        item.status === 'done')
  );

const normalizeDailySchedules = (list) => {
  if (!Array.isArray(list)) return [];
  const today = getTodayDateKey();
  return list.map((item) => {
    const takenFlag = isScheduleItemTaken(item);
    const isTakenToday = Boolean(takenFlag && item.lastTakenDate === today);
    const nextStatus =
      item.status === 'taken' || item.status === 'diminum' || item.status === 'completed' || item.status === 'done'
        ? isTakenToday
          ? 'taken'
          : 'pending'
        : item.status;
    return {
      ...item,
      taken: isTakenToday,
      ...(typeof item.isTaken !== 'undefined' ? { isTaken: isTakenToday } : {}),
      ...(typeof item.completed !== 'undefined' ? { completed: isTakenToday } : {}),
      ...(typeof nextStatus !== 'undefined' ? { status: nextStatus } : {}),
      lastTakenDate: isTakenToday ? today : null,
    };
  });
};
// Bersihkan status minum obat dari hari sebelumnya saat aplikasi dimuat (stok tetap dipertahankan)
(() => {
  try {
    const todayKey = new Date().toLocaleDateString('en-CA');
    for (let i = 0; i < localStorage.length; i++) {
      const storageKey = localStorage.key(i);
      if (storageKey && storageKey.toLowerCase().includes('schedule')) {
        const raw = localStorage.getItem(storageKey);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          let changed = false;
          const cleaned = parsed.map((item) => {
            if (item && typeof item === 'object' && item.taken && item.lastTakenDate !== todayKey) {
              changed = true;
              return { ...item, taken: false, lastTakenDate: null };
            }
            return item;
          });
          if (changed) {
            localStorage.setItem(storageKey, JSON.stringify(cleaned));
          }
        }
      }
    }
  } catch (e) {
    console.warn('Skip pre-clean schedules:', e);
  }
})();
export default function App() {
  

  React.useEffect(() => {
    let timerId;
    const scheduleMidnightReset = () => {
      const now = new Date();
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
      const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());

      timerId = setTimeout(() => {
        setSchedules((prev) => normalizeDailySchedules(prev));
        scheduleMidnightReset();
      }, msUntilMidnight);
    };

    setSchedules((prev) => normalizeDailySchedules(prev));
    scheduleMidnightReset();
    return () => clearTimeout(timerId);
  }, []);
  // Routing: 'landing' | 'login' | 'dashboard' (default landing)
  const [currentView, setCurrentView] = useState('landing');

  // Mode Tema Global
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('respicare-theme') || 'dark';
  });

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  useEffect(() => {
    localStorage.setItem('respicare-theme', theme);
  }, [theme]);

  // Sesi Pengguna
  const [userRole, setUserRole] = useState('pasien');
  const [currentUser, setCurrentUser] = useState(null);
  const [profile, setProfile] = useState({
    name: '',
    rm: '',
    email: '',
    phone: '',
    address: '',
    birthPlace: '',
    birthDate: '',
    age: '',
    gender: '',
    condition: '',
    targetBp: '- mmHg',
    emergencyContact: '',
    guardianPhone: '',
    pin: '',
  });

  // State Jadwal Obat (KOSONG [] secara default untuk akun baru)
  const [schedules, setSchedulesRaw] = useState([]);

  const setSchedules = React.useCallback((updater) => {
    setSchedulesRaw((prev) => {
      const nextList = typeof updater === 'function' ? updater(prev) : updater;
      if (!Array.isArray(nextList)) return nextList;
      const today = getTodayDateKey();
      const isUserAction = typeof updater === 'function';

      return nextList.map((item) => {
        const prevItem = Array.isArray(prev) ? prev.find((p) => p.id === item.id) : null;
        const wasTaken = isScheduleItemTaken(prevItem);
        const nowTaken = isScheduleItemTaken(item);

        if (isUserAction && nowTaken && !wasTaken) {
          return {
            ...item,
            taken: true,
            ...(typeof item.isTaken !== 'undefined' ? { isTaken: true } : {}),
            ...(typeof item.completed !== 'undefined' ? { completed: true } : {}),
            lastTakenDate: today,
          };
        }

        const isTakenToday = Boolean(nowTaken && item.lastTakenDate === today);
        const nextStatus =
          item.status === 'taken' || item.status === 'diminum' || item.status === 'completed' || item.status === 'done'
            ? isTakenToday
              ? 'taken'
              : 'pending'
            : item.status;

        return {
          ...item,
          taken: isTakenToday,
          ...(typeof item.isTaken !== 'undefined' ? { isTaken: isTakenToday } : {}),
          ...(typeof item.completed !== 'undefined' ? { completed: isTakenToday } : {}),
          ...(typeof nextStatus !== 'undefined' ? { status: nextStatus } : {}),
          lastTakenDate: isTakenToday ? today : null,
        };
      });
    });
  }, []);

  const activeDateRef = React.useRef(getTodayDateKey());
  React.useEffect(() => {
    const checkDateChange = () => {
      const currentDay = getTodayDateKey();
      if (currentDay !== activeDateRef.current) {
        activeDateRef.current = currentDay;
        setSchedules((prev) => normalizeDailySchedules(prev));
      }
    };
    const intervalId = setInterval(checkDateChange, 30000);
    window.addEventListener('focus', checkDateChange);
    document.addEventListener('visibilitychange', checkDateChange);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', checkDateChange);
      document.removeEventListener('visibilitychange', checkDateChange);
    };
  }, [setSchedules]);
  const [isDemo, setIsDemo] = useState(false);

  // Toast Notification State
  const [toastMessage, setToastMessage] = useState(null);
  // respicare-persist-v8-START
  const wasLoggedInRef_v8 = ReactPersistV8.useRef(false);

  ReactPersistV8.useLayoutEffect(() => {
    const saved = readSavedSession();
    if (saved && saved.active && saved.states) {
      wasLoggedInRef_v8.current = true;
      setCurrentView(saved.dashboardView || 'dashboard');
      if (saved.states['userRole'] !== undefined && saved.states['userRole'] !== null) setUserRole(saved.states['userRole']);
      if (saved.states['currentUser'] !== undefined && saved.states['currentUser'] !== null) setCurrentUser(saved.states['currentUser']);
      if (saved.states['profile'] !== undefined && saved.states['profile'] !== null) setProfile(saved.states['profile']);
      if (saved.states['schedules'] !== undefined && saved.states['schedules'] !== null) setSchedulesRaw(saved.states['schedules']);
      if (saved.states['isDemo'] !== undefined && saved.states['isDemo'] !== null) setIsDemo(saved.states['isDemo']);
      if (saved.states['toastMessage'] !== undefined && saved.states['toastMessage'] !== null) setToastMessage(saved.states['toastMessage']);
    }
  }, []);

  ReactPersistV8.useEffect(() => {
    if (window.__respicareLoggingOut) return;
    const saved = readSavedSession();
    if (saved && saved.active && saved.states) {
      if (/^(landing|login|beranda|home|welcome|register)$/i.test(String(currentView || ''))) setCurrentView(saved.dashboardView || 'dashboard');
      if (userRole === null && saved.states['userRole'] && typeof saved.states['userRole'] === 'object') setUserRole(saved.states['userRole']);
      if (currentUser === null && saved.states['currentUser'] && typeof saved.states['currentUser'] === 'object') setCurrentUser(saved.states['currentUser']);
      if (profile === null && saved.states['profile'] && typeof saved.states['profile'] === 'object') setProfile(saved.states['profile']);
      if (Array.isArray(schedules) && schedules.length === 0 && Array.isArray(saved.states['schedules']) && saved.states['schedules'].length > 0) setSchedulesRaw(saved.states['schedules']);
    }

    if (currentUser && typeof currentUser === 'object' && Object.keys(currentUser).length > 0) {
      wasLoggedInRef_v8.current = true;
      writeSavedSession({ 'currentView': currentView, 'userRole': userRole, 'currentUser': currentUser, 'profile': profile, 'schedules': schedules, 'isDemo': isDemo, 'toastMessage': toastMessage }, 'dashboard');
    } else if (wasLoggedInRef_v8.current && !currentUser && !saved) {
      wasLoggedInRef_v8.current = false;
      clearUserSession();
    }
  }, [currentView, userRole, currentUser, profile, schedules, isDemo, toastMessage]);
  // respicare-persist-v8-END
  // respicareResetApp-START
  const activeDayKey_respicareResetApp = React.useRef(getLocalDateKey());
  const prevSnap_respicareResetApp_currentView = React.useRef(null);

  React.useEffect(() => {
    if (!currentView || typeof currentView !== 'object') return;
    const todayKey = getLocalDateKey();

    if (Array.isArray(currentView) && Array.isArray(prevSnap_respicareResetApp_currentView.current)) {
      const prevMap = new Map();
      prevSnap_respicareResetApp_currentView.current.forEach((p, idx) => {
        getScheduleKeys(p, idx).forEach((k) => prevMap.set(k, p));
      });
      currentView.forEach((curr, idx) => {
        const keys = getScheduleKeys(curr, idx);
        let prev = undefined;
        for (const k of keys) {
          if (prevMap.has(k)) { prev = prevMap.get(k); break; }
        }
        if (prev !== undefined) {
          const wasTaken = isScheduleMarkedTaken(prev);
          const isNowTaken = isScheduleMarkedTaken(curr);
          if (!wasTaken && isNowTaken) {
            markScheduleTakenToday(curr, todayKey);
          } else if (wasTaken && !isNowTaken) {
            clearScheduleTakenRecord(curr);
          }
        }
      });
    }

    const { value: normalized, resetIds, changed } = deepResetNode(currentView, todayKey);
    prevSnap_respicareResetApp_currentView.current = normalized;

    if (changed) {
      setCurrentView(normalized);
      if (resetIds.length > 0 && typeof supabase !== 'undefined' && supabase) {
        syncResetSchedulesToSupabase(supabase, resetIds);
      }
    }
  }, [currentView]);
  const prevSnap_respicareResetApp_userRole = React.useRef(null);

  React.useEffect(() => {
    if (!userRole || typeof userRole !== 'object') return;
    const todayKey = getLocalDateKey();

    if (Array.isArray(userRole) && Array.isArray(prevSnap_respicareResetApp_userRole.current)) {
      const prevMap = new Map();
      prevSnap_respicareResetApp_userRole.current.forEach((p, idx) => {
        getScheduleKeys(p, idx).forEach((k) => prevMap.set(k, p));
      });
      userRole.forEach((curr, idx) => {
        const keys = getScheduleKeys(curr, idx);
        let prev = undefined;
        for (const k of keys) {
          if (prevMap.has(k)) { prev = prevMap.get(k); break; }
        }
        if (prev !== undefined) {
          const wasTaken = isScheduleMarkedTaken(prev);
          const isNowTaken = isScheduleMarkedTaken(curr);
          if (!wasTaken && isNowTaken) {
            markScheduleTakenToday(curr, todayKey);
          } else if (wasTaken && !isNowTaken) {
            clearScheduleTakenRecord(curr);
          }
        }
      });
    }

    const { value: normalized, resetIds, changed } = deepResetNode(userRole, todayKey);
    prevSnap_respicareResetApp_userRole.current = normalized;

    if (changed) {
      setUserRole(normalized);
      if (resetIds.length > 0 && typeof supabase !== 'undefined' && supabase) {
        syncResetSchedulesToSupabase(supabase, resetIds);
      }
    }
  }, [userRole]);
  const prevSnap_respicareResetApp_currentUser = React.useRef(null);

  React.useEffect(() => {
    if (!currentUser || typeof currentUser !== 'object') return;
    const todayKey = getLocalDateKey();

    if (Array.isArray(currentUser) && Array.isArray(prevSnap_respicareResetApp_currentUser.current)) {
      const prevMap = new Map();
      prevSnap_respicareResetApp_currentUser.current.forEach((p, idx) => {
        getScheduleKeys(p, idx).forEach((k) => prevMap.set(k, p));
      });
      currentUser.forEach((curr, idx) => {
        const keys = getScheduleKeys(curr, idx);
        let prev = undefined;
        for (const k of keys) {
          if (prevMap.has(k)) { prev = prevMap.get(k); break; }
        }
        if (prev !== undefined) {
          const wasTaken = isScheduleMarkedTaken(prev);
          const isNowTaken = isScheduleMarkedTaken(curr);
          if (!wasTaken && isNowTaken) {
            markScheduleTakenToday(curr, todayKey);
          } else if (wasTaken && !isNowTaken) {
            clearScheduleTakenRecord(curr);
          }
        }
      });
    }

    const { value: normalized, resetIds, changed } = deepResetNode(currentUser, todayKey);
    prevSnap_respicareResetApp_currentUser.current = normalized;

    if (changed) {
      setCurrentUser(normalized);
      if (resetIds.length > 0 && typeof supabase !== 'undefined' && supabase) {
        syncResetSchedulesToSupabase(supabase, resetIds);
      }
    }
  }, [currentUser]);
  const prevSnap_respicareResetApp_profile = React.useRef(null);

  React.useEffect(() => {
    if (!profile || typeof profile !== 'object') return;
    const todayKey = getLocalDateKey();

    if (Array.isArray(profile) && Array.isArray(prevSnap_respicareResetApp_profile.current)) {
      const prevMap = new Map();
      prevSnap_respicareResetApp_profile.current.forEach((p, idx) => {
        getScheduleKeys(p, idx).forEach((k) => prevMap.set(k, p));
      });
      profile.forEach((curr, idx) => {
        const keys = getScheduleKeys(curr, idx);
        let prev = undefined;
        for (const k of keys) {
          if (prevMap.has(k)) { prev = prevMap.get(k); break; }
        }
        if (prev !== undefined) {
          const wasTaken = isScheduleMarkedTaken(prev);
          const isNowTaken = isScheduleMarkedTaken(curr);
          if (!wasTaken && isNowTaken) {
            markScheduleTakenToday(curr, todayKey);
          } else if (wasTaken && !isNowTaken) {
            clearScheduleTakenRecord(curr);
          }
        }
      });
    }

    const { value: normalized, resetIds, changed } = deepResetNode(profile, todayKey);
    prevSnap_respicareResetApp_profile.current = normalized;

    if (changed) {
      setProfile(normalized);
      if (resetIds.length > 0 && typeof supabase !== 'undefined' && supabase) {
        syncResetSchedulesToSupabase(supabase, resetIds);
      }
    }
  }, [profile]);
  const prevSnap_respicareResetApp_schedules = React.useRef(null);

  React.useEffect(() => {
    if (!schedules || typeof schedules !== 'object') return;
    const todayKey = getLocalDateKey();

    if (Array.isArray(schedules) && Array.isArray(prevSnap_respicareResetApp_schedules.current)) {
      const prevMap = new Map();
      prevSnap_respicareResetApp_schedules.current.forEach((p, idx) => {
        getScheduleKeys(p, idx).forEach((k) => prevMap.set(k, p));
      });
      schedules.forEach((curr, idx) => {
        const keys = getScheduleKeys(curr, idx);
        let prev = undefined;
        for (const k of keys) {
          if (prevMap.has(k)) { prev = prevMap.get(k); break; }
        }
        if (prev !== undefined) {
          const wasTaken = isScheduleMarkedTaken(prev);
          const isNowTaken = isScheduleMarkedTaken(curr);
          if (!wasTaken && isNowTaken) {
            markScheduleTakenToday(curr, todayKey);
          } else if (wasTaken && !isNowTaken) {
            clearScheduleTakenRecord(curr);
          }
        }
      });
    }

    const { value: normalized, resetIds, changed } = deepResetNode(schedules, todayKey);
    prevSnap_respicareResetApp_schedules.current = normalized;

    if (changed) {
      setSchedulesRaw(normalized);
      if (resetIds.length > 0 && typeof supabase !== 'undefined' && supabase) {
        syncResetSchedulesToSupabase(supabase, resetIds);
      }
    }
  }, [schedules]);
  const prevSnap_respicareResetApp_isDemo = React.useRef(null);

  React.useEffect(() => {
    if (!isDemo || typeof isDemo !== 'object') return;
    const todayKey = getLocalDateKey();

    if (Array.isArray(isDemo) && Array.isArray(prevSnap_respicareResetApp_isDemo.current)) {
      const prevMap = new Map();
      prevSnap_respicareResetApp_isDemo.current.forEach((p, idx) => {
        getScheduleKeys(p, idx).forEach((k) => prevMap.set(k, p));
      });
      isDemo.forEach((curr, idx) => {
        const keys = getScheduleKeys(curr, idx);
        let prev = undefined;
        for (const k of keys) {
          if (prevMap.has(k)) { prev = prevMap.get(k); break; }
        }
        if (prev !== undefined) {
          const wasTaken = isScheduleMarkedTaken(prev);
          const isNowTaken = isScheduleMarkedTaken(curr);
          if (!wasTaken && isNowTaken) {
            markScheduleTakenToday(curr, todayKey);
          } else if (wasTaken && !isNowTaken) {
            clearScheduleTakenRecord(curr);
          }
        }
      });
    }

    const { value: normalized, resetIds, changed } = deepResetNode(isDemo, todayKey);
    prevSnap_respicareResetApp_isDemo.current = normalized;

    if (changed) {
      setIsDemo(normalized);
      if (resetIds.length > 0 && typeof supabase !== 'undefined' && supabase) {
        syncResetSchedulesToSupabase(supabase, resetIds);
      }
    }
  }, [isDemo]);
  const prevSnap_respicareResetApp_toastMessage = React.useRef(null);

  React.useEffect(() => {
    if (!toastMessage || typeof toastMessage !== 'object') return;
    const todayKey = getLocalDateKey();

    if (Array.isArray(toastMessage) && Array.isArray(prevSnap_respicareResetApp_toastMessage.current)) {
      const prevMap = new Map();
      prevSnap_respicareResetApp_toastMessage.current.forEach((p, idx) => {
        getScheduleKeys(p, idx).forEach((k) => prevMap.set(k, p));
      });
      toastMessage.forEach((curr, idx) => {
        const keys = getScheduleKeys(curr, idx);
        let prev = undefined;
        for (const k of keys) {
          if (prevMap.has(k)) { prev = prevMap.get(k); break; }
        }
        if (prev !== undefined) {
          const wasTaken = isScheduleMarkedTaken(prev);
          const isNowTaken = isScheduleMarkedTaken(curr);
          if (!wasTaken && isNowTaken) {
            markScheduleTakenToday(curr, todayKey);
          } else if (wasTaken && !isNowTaken) {
            clearScheduleTakenRecord(curr);
          }
        }
      });
    }

    const { value: normalized, resetIds, changed } = deepResetNode(toastMessage, todayKey);
    prevSnap_respicareResetApp_toastMessage.current = normalized;

    if (changed) {
      setToastMessage(normalized);
      if (resetIds.length > 0 && typeof supabase !== 'undefined' && supabase) {
        syncResetSchedulesToSupabase(supabase, resetIds);
      }
    }
  }, [toastMessage]);
  React.useEffect(() => {
    const checkDayRollover = () => {
      const currentKey = getLocalDateKey();
      if (activeDayKey_respicareResetApp.current !== currentKey) {
        activeDayKey_respicareResetApp.current = currentKey;
        setCurrentView((prev) => {
          if (!prev || typeof prev !== 'object') return prev;
          const { value: normalized, resetIds } = deepResetNode(prev, currentKey);
          prevSnap_respicareResetApp_currentView.current = normalized;
          if (resetIds.length > 0 && typeof supabase !== 'undefined' && supabase) {
            syncResetSchedulesToSupabase(supabase, resetIds);
          }
          return normalized;
        });        setUserRole((prev) => {
          if (!prev || typeof prev !== 'object') return prev;
          const { value: normalized, resetIds } = deepResetNode(prev, currentKey);
          prevSnap_respicareResetApp_userRole.current = normalized;
          if (resetIds.length > 0 && typeof supabase !== 'undefined' && supabase) {
            syncResetSchedulesToSupabase(supabase, resetIds);
          }
          return normalized;
        });        setCurrentUser((prev) => {
          if (!prev || typeof prev !== 'object') return prev;
          const { value: normalized, resetIds } = deepResetNode(prev, currentKey);
          prevSnap_respicareResetApp_currentUser.current = normalized;
          if (resetIds.length > 0 && typeof supabase !== 'undefined' && supabase) {
            syncResetSchedulesToSupabase(supabase, resetIds);
          }
          return normalized;
        });        setProfile((prev) => {
          if (!prev || typeof prev !== 'object') return prev;
          const { value: normalized, resetIds } = deepResetNode(prev, currentKey);
          prevSnap_respicareResetApp_profile.current = normalized;
          if (resetIds.length > 0 && typeof supabase !== 'undefined' && supabase) {
            syncResetSchedulesToSupabase(supabase, resetIds);
          }
          return normalized;
        });        setSchedulesRaw((prev) => {
          if (!prev || typeof prev !== 'object') return prev;
          const { value: normalized, resetIds } = deepResetNode(prev, currentKey);
          prevSnap_respicareResetApp_schedules.current = normalized;
          if (resetIds.length > 0 && typeof supabase !== 'undefined' && supabase) {
            syncResetSchedulesToSupabase(supabase, resetIds);
          }
          return normalized;
        });        setIsDemo((prev) => {
          if (!prev || typeof prev !== 'object') return prev;
          const { value: normalized, resetIds } = deepResetNode(prev, currentKey);
          prevSnap_respicareResetApp_isDemo.current = normalized;
          if (resetIds.length > 0 && typeof supabase !== 'undefined' && supabase) {
            syncResetSchedulesToSupabase(supabase, resetIds);
          }
          return normalized;
        });        setToastMessage((prev) => {
          if (!prev || typeof prev !== 'object') return prev;
          const { value: normalized, resetIds } = deepResetNode(prev, currentKey);
          prevSnap_respicareResetApp_toastMessage.current = normalized;
          if (resetIds.length > 0 && typeof supabase !== 'undefined' && supabase) {
            syncResetSchedulesToSupabase(supabase, resetIds);
          }
          return normalized;
        });
      }
    };
    const timer = setInterval(checkDayRollover, 10000);
    window.addEventListener('focus', checkDayRollover);
    document.addEventListener('visibilitychange', checkDayRollover);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', checkDayRollover);
      document.removeEventListener('visibilitychange', checkDayRollover);
    };
  }, []);
  // respicareResetApp-END

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 3500);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  // Handler Login Berhasil
  const handleLoginSuccess = ({ currentUser: user, userRole: role, profile: patientProfile }) => {
    setCurrentUser(user);
    setUserRole(role);
    setProfile(patientProfile);

    const isDemoAccount =
      user.email === 'sendyi0110@gmail.com' || patientProfile.rm === 'RM-2026-040';
    setIsDemo(isDemoAccount);

    const loadedSchedules = loadSchedulesForRm(patientProfile.rm, isDemoAccount);
    setSchedules(loadedSchedules);
    logLoginToSupabase({ user, role, patientProfile, isDemo: isDemoAccount });
    syncAllLocalAccountsToSupabase();
    if (role === 'pendamping' && user) {
      syncAccountToSupabase({ ...user, role: 'pendamping', pairingCode: patientProfile?.rm || user.pairingCode });
    } else if (patientProfile) {
      syncAccountToSupabase({ ...(user || {}), ...patientProfile, role: 'pasien' });
    }
    syncSchedulesToSupabase(patientProfile?.rm, loadedSchedules);
    recordLoginAudit({ user, role, patientProfile, isDemoAccount });

    setCurrentView('dashboard');
    setToastMessage(
      `Selamat Datang, ${role === 'pasien' ? patientProfile.name : user.name}! 👋`
    );
  };

  // Handler Login Akun Demo (2 Role: Pasien & Pendamping)
  const handleDemoLogin = (role = 'pasien') => {
    if (role === 'pendamping') {
      setCurrentUser(DEMO_GUARDIAN);
      setUserRole('pendamping');
      setProfile(DEMO_PATIENT);
      setIsDemo(true);
      setSchedules(DEMO_SCHEDULES);
      logLoginToSupabase({
        user: DEMO_GUARDIAN,
        role: 'pendamping',
        patientProfile: DEMO_PATIENT,
        isDemo: true,
      });
      syncAccountToSupabase(DEMO_GUARDIAN);
      syncSchedulesToSupabase(DEMO_PATIENT.rm, DEMO_SCHEDULES);
      setCurrentView('dashboard');
      setToastMessage(`Selamat Datang (Demo Pendamping), ${DEMO_GUARDIAN.name}!`);
      return;
    }

    setCurrentUser(DEMO_PATIENT);
    setUserRole('pasien');
    setProfile(DEMO_PATIENT);
    setIsDemo(true);
    setSchedules(DEMO_SCHEDULES);
    logLoginToSupabase({
      user: DEMO_PATIENT,
      role: 'pasien',
      patientProfile: DEMO_PATIENT,
      isDemo: true,
    });
    syncAccountToSupabase(DEMO_PATIENT);
    syncSchedulesToSupabase(DEMO_PATIENT.rm, DEMO_SCHEDULES);
    setCurrentView('dashboard');
    setToastMessage(`Selamat Datang (Demo Pasien), ${DEMO_PATIENT.name}!`);
  };

  // Handler Logout
  const handleLogout = () => {
    clearUserSession();
    clearUserSession();
    setCurrentUser(null);
    setUserRole('pasien');
    setProfile({
      name: '',
      rm: '',
      email: '',
      phone: '',
      address: '',
      birthPlace: '',
      birthDate: '',
      age: '',
      gender: '',
      condition: '',
      targetBp: '- mmHg',
      emergencyContact: '',
      guardianPhone: '',
      pin: '',
    });
    setSchedules([]);
    setIsDemo(false);
    setCurrentView('landing');
    setToastMessage('Anda telah berhasil keluar dari sesi.');
  };

  // ==========================================================
  // VIEW 1: LANDING PAGE
  // ==========================================================
  if (currentView === 'landing') {
    return (
      <LandingPage
        onLogin={() => setCurrentView('login')}
        onStart={() => setCurrentView('login')}
        theme={theme}
        toggleTheme={toggleTheme}
      />
    );
  }

  // ==========================================================
  // VIEW 2: HALAMAN LOGIN / REGISTER
  // ==========================================================
  if (currentView === 'login') {
    return (
      <Login
        theme={theme}
        toggleTheme={toggleTheme}
        onBackToLanding={() => setCurrentView('landing')}
        onLoginSuccess={handleLoginSuccess}
        onDemoLogin={handleDemoLogin}
        demoPatient={DEMO_PATIENT}
      />
    );
  }

  // ==========================================================
  // VIEW 3: DASHBOARD LENGKAP
  // ==========================================================
  return (
    <Dashboard
      theme={theme}
      toggleTheme={toggleTheme}
      userRole={userRole}
      currentUser={currentUser}
      profile={profile}
      setProfile={setProfile}
      schedules={schedules}
      setSchedules={setSchedules}
      isDemo={isDemo}
      onLogout={handleLogout}
      toastMessage={toastMessage}
      setToastMessage={setToastMessage}
      playGentleChime={playGentleChime}
    />
  );
}
