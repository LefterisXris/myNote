// Κοινή κατάσταση του UI και σύνδεση με τις ζωντανές ενημερώσεις του server.
import { useSyncExternalStore } from 'react';
import { api } from './api.js';
import { parseDuration } from '../../shared/rows.js';

let state = {
  tree: [],
  time: { active: null, totals: {} },
  noteIds: new Set(),
  people: [],
  reminders: [],
  tick: 0, // αυξάνεται όταν αλλάζουν αρχεία, ώστε οι όψεις να ξαναφορτώσουν
};
const listeners = new Set();

export const getState = () => state;
export function setState(patch) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}
export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const useStore = (selector) => useSyncExternalStore(subscribe, () => selector(state));

/** Ενέργειες του UI που ορίζει το App (άνοιγμα σημείωσης, επαφής, σελίδας, μήνυμα). */
export const ui = {
  openNote: () => {},
  openPerson: () => {},
  openPage: () => {},
  openView: () => {},
  toast: (message) => console.log(message),
};

/** Ακροατές για αλλαγές αρχείων από τον δίσκο: fn({ pages, notes }). */
export const fileListeners = new Set();

/** Συναρτήσεις που αποθηκεύουν άμεσα ό,τι εκκρεμεί στους ανοιχτούς editors. */
export const flushers = new Set();
export const flushAll = () => Promise.all([...flushers].map((f) => f()));

export function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function fold(text) {
  return String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const loaders = {
  tree: async () => ({ tree: await api.tree() }),
  time: async () => ({ time: await api.time() }),
  notes: async () => ({ noteIds: new Set(await api.noteIds()) }),
  people: async () => ({ people: await api.people() }),
  reminders: async () => ({ reminders: await api.reminders() }),
};

export async function refresh(...what) {
  const names = what.length ? what : Object.keys(loaders);
  const patches = await Promise.all(names.map((n) => loaders[n]()));
  setState(Object.assign({}, ...patches));
}

export function connect() {
  const source = new EventSource('/api/events');
  source.onmessage = (message) => {
    const event = JSON.parse(message.data);
    if (event.type !== 'change') return;
    const scopes = new Set(event.scopes);
    const what = [];
    if (scopes.has('notebooks')) what.push('tree');
    if (scopes.has('timelog.jsonl') || scopes.has('state.json')) what.push('time');
    if (scopes.has('notes')) what.push('notes');
    if (scopes.has('people')) what.push('people');
    if (scopes.has('reminders.json')) what.push('reminders');
    if (what.length) refresh(...what).then(() => setState({ tick: state.tick + 1 }));
    for (const l of fileListeners) l(event);
  };
  // μετά από επανασύνδεση (π.χ. αναστολή υπολογιστή) φέρνουμε ξανά τα πάντα
  let opened = false;
  source.onopen = () => {
    if (opened) refresh().then(() => setState({ tick: state.tick + 1 }));
    opened = true;
  };
  return source;
}

export async function toggleTimer(id, text) {
  try {
    const time = state.time.active?.id === id ? await api.stopTimer() : await api.startTimer(id, text);
    setState({ time });
  } catch (err) {
    ui.toast(err.message);
  }
}

export async function stopTimer() {
  setState({ time: await api.stopTimer() });
}

export async function addTime(id) {
  const input = window.prompt('Χρόνος προς προσθήκη (π.χ. 45, 1h30m, 1:30). Με "-" μπροστά αφαιρείται.');
  if (input === null) return;
  const negative = input.trim().startsWith('-');
  const minutes = parseDuration(input.trim().replace(/^[-+]\s*/, ''));
  if (!minutes) {
    ui.toast('Δεν κατάλαβα τη διάρκεια');
    return;
  }
  try {
    setState({ time: await api.addTime(id, negative ? -minutes : minutes) });
  } catch (err) {
    ui.toast(err.message);
  }
}

// ---- κατάσταση αποθήκευσης όλων των ανοιχτών editors και φορμών
const saveStates = new Map();
const saveListeners = new Set();
let saveSummary = 'saved';

export function setSaveState(key, status) {
  if (status === null || status === 'loading') saveStates.delete(key);
  else saveStates.set(key, status);
  const all = [...saveStates.values()];
  const next = all.includes('error') ? 'error' : all.some((s) => s === 'dirty' || s === 'saving') ? 'dirty' : 'saved';
  if (next === saveSummary) return;
  saveSummary = next;
  for (const l of saveListeners) l();
}
export const hasUnsaved = () => saveSummary !== 'saved';
export const useSaveSummary = () =>
  useSyncExternalStore(
    (l) => {
      saveListeners.add(l);
      return () => saveListeners.delete(l);
    },
    () => saveSummary,
  );
