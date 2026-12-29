async function call(method, url, body, options = {}) {
  const res = await fetch(url, {
    method,
    headers: body !== undefined && !options.raw ? { 'Content-Type': 'application/json' } : options.headers,
    body: body === undefined ? undefined : options.raw ? body : JSON.stringify(body),
    keepalive: options.keepalive,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error || `Σφάλμα ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

const q = (params) => new URLSearchParams(params).toString();

export const api = {
  tree: () => call('GET', '/api/tree'),
  page: (path) => call('GET', `/api/page?${q({ path })}`),
  savePage: (path, content, baseVersion, options = {}) =>
    call('PUT', '/api/page', { path, content, baseVersion, force: options.force }, options),
  create: (kind, parent, name, type) => call('POST', '/api/fs/create', { kind, parent, name, type }),
  rename: (path, name) => call('POST', '/api/fs/rename', { path, name }),
  move: (path, tab) => call('POST', '/api/fs/move', { path, tab }),
  order: (parent, order) => call('POST', '/api/fs/order', { parent, order }),
  remove: (path) => call('POST', '/api/fs/delete', { path }),

  rows: () => call('GET', '/api/rows'),
  timelog: () => call('GET', '/api/timelog'),

  reminders: () => call('GET', '/api/reminders'),
  createReminder: (data) => call('POST', '/api/reminders', data),
  updateReminder: (data) => call('PUT', '/api/reminders', data),
  removeReminder: (id) => call('POST', '/api/reminders/delete', { id }),
  doneReminder: (id, toJournal) => call('POST', '/api/reminders/done', { id, toJournal }),
  updateRow: (id, status) => call('POST', '/api/rows/update', { id, status }),
  search: (query) => call('GET', `/api/search?${q({ q: query })}`),

  noteIds: () => call('GET', '/api/notes'),
  note: (id) => call('GET', `/api/note?${q({ id })}`),
  saveNote: (id, content, options = {}) => call('PUT', '/api/note', { id, content }, options),

  uploadAsset: (file) => call('POST', '/api/assets', file, { raw: true, headers: { 'Content-Type': file.type } }),

  time: () => call('GET', '/api/time'),
  startTimer: (id, text) => call('POST', '/api/time/start', { id, text }),
  stopTimer: () => call('POST', '/api/time/stop', {}),
  setTime: (id, minutes) => call('POST', '/api/time/set', { id, minutes }),

  today: () => call('GET', '/api/journal/today'),
  newDay: () => call('POST', '/api/journal/new-day', {}),
  capture: (text) => call('POST', '/api/journal/capture', { text }),

  importData: (text) => call('POST', '/api/import', text, { raw: true, headers: { 'Content-Type': 'application/json' } }),

  people: () => call('GET', '/api/people'),
  person: (handle) => call('GET', `/api/person?${q({ handle })}`),
  createPerson: (data) => call('POST', '/api/person', data),
  savePerson: (data) => call('PUT', '/api/person', data),
  removePerson: (handle) => call('POST', '/api/person/delete', { handle }),
};
