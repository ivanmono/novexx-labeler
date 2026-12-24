/**
 * localStorage persistence for the dummy data (plan P1-01).
 * Persisted slices: params (values only), users, formats, logs, favourites, machine counters.
 * Not persisted: session (fresh boot = level 0), ui, live machine state.
 */
const KEY = 'novexx-hmi';
const VERSION = 1;
const PERSISTED = ['params', 'users', 'formats', 'logs', 'diag', 'errorlog', 'favourites', 'counters', 'settings', 'usb'];

let storage = null;
try {
  storage = globalThis.localStorage ?? null;
} catch {
  storage = null;
}

export function loadSnapshot() {
  if (!storage) return null;
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const snap = JSON.parse(raw);
    if (snap.version !== VERSION) return null;
    return snap.data;
  } catch {
    return null;
  }
}

export function saveSnapshot(state) {
  if (!storage) return;
  const data = {};
  for (const k of PERSISTED) if (state[k] !== undefined) data[k] = state[k];
  try {
    storage.setItem(KEY, JSON.stringify({ version: VERSION, savedAt: Date.now(), data }));
  } catch {
    /* quota or private mode: ignore, the app keeps working in memory */
  }
}

let stopActive = null;

/**
 * Auto-save wired to the store. Returns a stop function. A change is saved after `delay`; values the
 * running machine counts up (written with `{ source: 'live' }`) at most every `liveDelay`, because each
 * save writes the whole snapshot to the device's flash (P4-06). Leaving the page saves what is open.
 */
export function autoSave(store, delay = 300, liveDelay = 30_000) {
  let timer = null;
  let liveTimer = null;
  const clear = () => {
    clearTimeout(timer);
    clearTimeout(liveTimer);
    timer = liveTimer = null;
  };
  const save = () => {
    clear();
    saveSnapshot(store.state);
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(save, delay);
  };
  const scheduleLive = () => {
    liveTimer ??= setTimeout(save, liveDelay);
  };
  const flush = () => (timer || liveTimer) && save();
  const unsubs = PERSISTED.filter((slice) => slice !== 'params').map((slice) => store.subscribe((s) => s[slice], schedule));
  unsubs.push(store.onAnyParam((_id, _value, _prev, meta) => (meta?.source === 'live' ? scheduleLive() : schedule())));
  globalThis.addEventListener?.('pagehide', flush);
  const stop = () => {
    clear();
    unsubs.forEach((u) => u());
    globalThis.removeEventListener?.('pagehide', flush);
    if (stopActive === stop) stopActive = null;
  };
  stopActive = stop;
  return stop;
}

/** Forget everything. Auto-save stops too, or leaving the page would write the old data back. */
export function factoryReset() {
  stopActive?.();
  try {
    storage?.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export const persistedSlices = PERSISTED;
