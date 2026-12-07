const TAKEN_DATES_STORAGE_KEY = 'respicare_taken_dates_map';
const LAST_RESET_DATE_KEY = 'respicare_last_reset_date';

export function getLocalDateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getScheduleKeys(item, fallbackIndex = -1) {
  if (!item || typeof item !== 'object') return [];
  const keys = [];
  if (item.id !== undefined && item.id !== null && String(item.id).trim() !== '') {
    keys.push(`id:${String(item.id).trim()}`);
  }
  const rm = String(item.rm_code || item.rmCode || item.patientRm || item.noRm || '').trim();
  const name = String(item.name || item.medicineName || item.namaObat || item.nama || item.title || '').trim().toLowerCase();
  const time = String(item.time || item.waktu || item.jam || item.scheduleTime || '').trim();
  if (name || time) {
    keys.push(`sig:${rm}|${name}|${time}`);
  }
  if (keys.length === 0 && fallbackIndex >= 0) {
    keys.push(`idx:${fallbackIndex}`);
  }
  return keys;
}

export function getTakenDatesMap() {
  try {
    const raw = localStorage.getItem(TAKEN_DATES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveTakenDatesMap(map) {
  try {
    localStorage.setItem(TAKEN_DATES_STORAGE_KEY, JSON.stringify(map || {}));
  } catch {}
}

export function markScheduleTakenToday(itemOrId, dateKey = getLocalDateKey()) {
  const map = getTakenDatesMap();
  if (itemOrId && typeof itemOrId === 'object') {
    const keys = getScheduleKeys(itemOrId);
    keys.forEach((k) => {
      map[k] = dateKey;
    });
  } else if (itemOrId !== undefined && itemOrId !== null) {
    map[`id:${String(itemOrId).trim()}`] = dateKey;
  }
  saveTakenDatesMap(map);
}

export function clearScheduleTakenRecord(itemOrId) {
  const map = getTakenDatesMap();
  let modified = false;
  if (itemOrId && typeof itemOrId === 'object') {
    getScheduleKeys(itemOrId).forEach((k) => {
      if (Object.prototype.hasOwnProperty.call(map, k)) {
        delete map[k];
        modified = true;
      }
    });
  } else if (itemOrId !== undefined && itemOrId !== null) {
    const k = `id:${String(itemOrId).trim()}`;
    if (Object.prototype.hasOwnProperty.call(map, k)) {
      delete map[k];
      modified = true;
    }
  }
  if (modified) saveTakenDatesMap(map);
}

export function isScheduleMarkedTaken(item) {
  if (!item || typeof item !== 'object') return false;
  const st = String(item.status || '').trim().toLowerCase();
  return (
    item.taken === true ||
    item.isTaken === true ||
    item.is_taken === true ||
    item.diminum === true ||
    item.sudahMinum === true ||
    item.completed === true ||
    item.done === true ||
    item.checked === true ||
    st === 'taken' ||
    st === 'completed' ||
    st === 'sudah minum' ||
    st === 'sudah_diminum'
  );
}

function resolveTakenDateKey(item, takenMap) {
  const explicitDate =
    item.lastTakenDate ||
    item.lastTaken ||
    item.takenDate ||
    item.taken_date ||
    item.last_taken_date ||
    '';

  if (explicitDate) {
    const str = String(explicitDate).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const parsed = getLocalDateKey(new Date(str));
    if (parsed) return parsed;
  }

  const keys = getScheduleKeys(item);
  for (const k of keys) {
    if (takenMap[k]) return takenMap[k];
  }

  return '';
}

export function normalizeSchedulesForToday(schedules, todayKey = getLocalDateKey()) {
  if (!Array.isArray(schedules)) {
    return { schedules: [], resetIds: [], changed: false };
  }

  const takenMap = getTakenDatesMap();
  let mapModified = false;
  let changed = false;
  const resetIds = [];

  const normalized = schedules.map((item, idx) => {
    if (!item || typeof item !== 'object') return item;

    const currentlyTaken = isScheduleMarkedTaken(item);
    const keys = getScheduleKeys(item, idx);

    if (!currentlyTaken) {
      keys.forEach((k) => {
        if (takenMap[k]) {
          delete takenMap[k];
          mapModified = true;
        }
      });
      return item;
    }

    const takenDateKey = resolveTakenDateKey(item, takenMap);

    // Pertahankan status Sudah Diminum HANYA jika dikonfirmasi pada tanggal hari ini
    if (takenDateKey === todayKey) {
      keys.forEach((k) => {
        if (takenMap[k] !== todayKey) {
          takenMap[k] = todayKey;
          mapModified = true;
        }
      });
      if (item.lastTakenDate !== todayKey) {
        changed = true;
        return { ...item, lastTakenDate: todayKey };
      }
      return item;
    }

    // Jika dikonfirmasi hari sebelumnya (atau tidak punya tanggal hari ini), RESET ke belum diminum!
    changed = true;
    if (item.id !== undefined && item.id !== null) {
      resetIds.push(item.id);
    }
    keys.forEach((k) => {
      if (takenMap[k]) {
        delete takenMap[k];
        mapModified = true;
      }
    });

    const nextItem = {
      ...item,
      lastTakenDate: null,
    };

    if ('taken' in nextItem) nextItem.taken = false;
    if ('isTaken' in nextItem) nextItem.isTaken = false;
    if ('is_taken' in nextItem) nextItem.is_taken = false;
    if ('diminum' in nextItem) nextItem.diminum = false;
    if ('sudahMinum' in nextItem) nextItem.sudahMinum = false;
    if ('completed' in nextItem) nextItem.completed = false;
    if ('done' in nextItem) nextItem.done = false;
    if ('checked' in nextItem) nextItem.checked = false;
    if ('lastTaken' in nextItem) nextItem.lastTaken = null;
    if ('takenDate' in nextItem) nextItem.takenDate = null;
    if ('taken_date' in nextItem) nextItem.taken_date = null;
    if ('last_taken_date' in nextItem) nextItem.last_taken_date = null;

    const st = String(nextItem.status || '').trim().toLowerCase();
    if (st === 'taken' || st === 'completed' || st === 'sudah minum' || st === 'sudah_diminum') {
      nextItem.status = 'pending';
    }

    return nextItem;
  });

  if (mapModified) {
    saveTakenDatesMap(takenMap);
  }

  try {
    localStorage.setItem(LAST_RESET_DATE_KEY, todayKey);
  } catch {}

  return { schedules: normalized, resetIds, changed };
}

export async function syncResetSchedulesToSupabase(supabaseClient, resetIds) {
  if (!supabaseClient || !Array.isArray(resetIds) || resetIds.length === 0) return;
  try {
    await supabaseClient
      .from('respicare_schedules')
      .update({ taken: false })
      .in('id', resetIds);
  } catch {}
}

function isScheduleLikeItem(el) {
  if (!el || typeof el !== 'object' || Array.isArray(el)) return false;
  const st = String(el.status || '').trim().toLowerCase();
  const hasTakenFlag =
    'taken' in el ||
    'isTaken' in el ||
    'is_taken' in el ||
    'diminum' in el ||
    'sudahMinum' in el ||
    'completed' in el ||
    'done' in el ||
    'checked' in el ||
    st === 'taken' ||
    st === 'completed' ||
    st === 'sudah minum' ||
    st === 'sudah_diminum';

  const hasMedProp =
    'time' in el ||
    'waktu' in el ||
    'jam' in el ||
    'scheduleTime' in el ||
    'dose' in el ||
    'dosis' in el ||
    'stock' in el ||
    'stok' in el ||
    'medicineName' in el ||
    'namaObat' in el ||
    'sediaan' in el ||
    'type' in el ||
    'form' in el;

  return hasTakenFlag && hasMedProp;
}

export function deepResetNode(node, todayKey = getLocalDateKey()) {
  if (Array.isArray(node)) {
    if (node.some(isScheduleLikeItem)) {
      const { schedules, resetIds, changed } = normalizeSchedulesForToday(node, todayKey);
      return { value: schedules, resetIds, changed };
    }
    let anyChanged = false;
    let allResetIds = [];
    const mapped = node.map((el) => {
      const res = deepResetNode(el, todayKey);
      if (res.changed) {
        anyChanged = true;
        allResetIds = allResetIds.concat(res.resetIds || []);
      }
      return res.value;
    });
    return { value: anyChanged ? mapped : node, resetIds: allResetIds, changed: anyChanged };
  }

  if (node && typeof node === 'object') {
    let anyChanged = false;
    let allResetIds = [];
    const copy = { ...node };
    for (const k of Object.keys(copy)) {
      const res = deepResetNode(copy[k], todayKey);
      if (res.changed) {
        copy[k] = res.value;
        anyChanged = true;
        allResetIds = allResetIds.concat(res.resetIds || []);
      }
    }
    return { value: anyChanged ? copy : node, resetIds: allResetIds, changed: anyChanged };
  }

  return { value: node, resetIds: [], changed: false };
}

export function bootstrapDailyResetStorage() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const todayKey = getLocalDateKey();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || key === TAKEN_DATES_STORAGE_KEY || key === LAST_RESET_DATE_KEY) continue;
      const raw = localStorage.getItem(key);
      if (!raw || (raw[0] !== '[' && raw[0] !== '{')) continue;
      const parsed = JSON.parse(raw);
      const { value, changed } = deepResetNode(parsed, todayKey);
      if (changed) {
        localStorage.setItem(key, JSON.stringify(value));
      }
    }
  } catch {}
}

if (typeof window !== 'undefined') {
  window.simulasiHariBaru = () => {
    const kemarin = '2026-12-06';
    const map = getTakenDatesMap();
    Object.keys(map).forEach((k) => { map[k] = kemarin; });
    saveTakenDatesMap(map);
    try {
      localStorage.setItem(LAST_RESET_DATE_KEY, kemarin);
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || key === TAKEN_DATES_STORAGE_KEY || key === LAST_RESET_DATE_KEY) continue;
        const raw = localStorage.getItem(key);
        if (raw && raw.includes('lastTakenDate')) {
          localStorage.setItem(key, raw.replace(/"lastTakenDate"\s*:\s*"[^"]+"/g, `"lastTakenDate":"${kemarin}"`));
        }
      }
    } catch {}
    window.location.reload();
  };
}

bootstrapDailyResetStorage();