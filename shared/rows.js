// Σύνταξη γραμμών (rows) στο Markdown. Κοινό σε server και web.
//
//   - [ ] ❗ 📅 Sync με vendor @maria #project-x ABC-123 ⏰2027-01-05 ^k3f9a
//
// Το "- " είναι προαιρετικό: και το "[ ] κείμενο" είναι έγκυρη γραμμή-task.

export const STATUS_BY_CHAR = { b: 'backlog', ' ': 'todo', '/': 'doing', w: 'waiting', x: 'done', X: 'done' };
export const CHAR_BY_STATUS = { backlog: 'b', todo: ' ', doing: '/', waiting: 'w', done: 'x' };
export const STATUSES = ['backlog', 'todo', 'doing', 'waiting', 'done'];
/** Η σειρά με την οποία το Ctrl+1 αλλάζει την κατάσταση μιας γραμμής. */
export const STATUS_CYCLE = [null, 'backlog', 'todo', 'doing', 'waiting', 'done'];
export const STATUS_LABELS = {
  backlog: 'Backlog',
  todo: 'To do',
  doing: 'In progress',
  waiting: 'Waiting',
  done: 'Done',
};

export const KIND_EMOJI = { meeting: '📅', call: '📞', email: '✉️' };
export const KINDS = ['meeting', 'call', 'email'];
export const KIND_LABELS = { meeting: 'Meeting', call: 'Κλήση', email: 'Email' };

const PRIORITY = '❗';
const ID_RE = /(?:^|\s)\^([a-z0-9]{4,12})\s*$/;
const STATUS_RE = /^\[([ xXbw/])\](?:\s|$)/;
const KIND_RES = [
  ['meeting', /^📅\s*/u],
  ['call', /^📞\s*/u],
  ['email', /^✉\uFE0F?\s*/u],
];
const LINE_RE = /^(\s*)((?:[-*+]|\d+\.)\s+)?(.*)$/su;

export const DAY_HEADING_RE = /^#{1,6}\s+(\d{4}-\d{2}-\d{2})\b/;

export function genId() {
  let s = '';
  while (s.length < 5) s += Math.random().toString(36).slice(2);
  return s.slice(0, 5);
}

/** Αναλύει το περιεχόμενο μιας γραμμής (χωρίς εσοχή και list marker). */
export function parseContent(src) {
  let rest = src;
  let status = null;
  let priority = false;
  let kind = null;
  let id = null;

  const sm = STATUS_RE.exec(rest);
  if (sm) {
    status = STATUS_BY_CHAR[sm[1]];
    rest = rest.slice(sm[0].length);
  }
  const im = ID_RE.exec(rest);
  if (im) {
    id = im[1];
    rest = rest.slice(0, im.index);
  }
  // priority και τύπος, με οποιαδήποτε σειρά
  for (let pass = 0; pass < 2; pass++) {
    if (!priority && rest.startsWith(PRIORITY)) {
      priority = true;
      rest = rest.slice(PRIORITY.length).replace(/^\uFE0F?\s*/u, '');
    }
    if (!kind) {
      for (const [name, re] of KIND_RES) {
        const km = re.exec(rest);
        if (km) {
          kind = name;
          rest = rest.slice(km[0].length);
          break;
        }
      }
    }
  }
  return { status, priority, kind, id, text: rest };
}

export function formatContent({ status = null, priority = false, kind = null, id = null, text = '' }) {
  let out = '';
  if (status) out += `[${CHAR_BY_STATUS[status]}] `;
  if (priority) out += `${PRIORITY} `;
  if (kind) out += `${KIND_EMOJI[kind]} `;
  out += text;
  if (id) out = `${out.replace(/\s+$/, '')} ^${id}`;
  return out;
}

/** Αναλύει ολόκληρη γραμμή αρχείου. */
export function parseRow(line) {
  const m = LINE_RE.exec(line.replace(/\r$/, ''));
  const indent = m[1];
  const marker = m[2] || '';
  return { indent, marker, ...parseContent(m[3]) };
}

export function formatRow(row) {
  return row.indent + row.marker + formatContent(row);
}

/** Αλλάζει πεδία μιας γραμμής και επιστρέφει τη νέα γραμμή. */
export function updateRow(line, changes) {
  return formatRow({ ...parseRow(line), ...changes });
}

export function indentWidth(line) {
  let n = 0;
  for (const ch of line) {
    if (ch === ' ') n += 1;
    else if (ch === '\t') n += 4;
    else break;
  }
  return n;
}

// ---- tokens μέσα στο κείμενο ----

export const MENTION_RE = /(?<![\p{L}\p{N}_.@/])@([\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)*)/gu;
export const LABEL_RE = /(?<![\p{L}\p{N}_&#/])#([\p{L}][\p{L}\p{N}_-]*)/gu;
export const FOLLOWUP_RE = /⏰\s?(\d{4}-\d{2}-\d{2})/gu;
export const DUE_RE = /🎯\s?(\d{4}-\d{2}-\d{2})/gu;
export const JIRA_RE = /(?<![\p{L}\p{N}_-])([A-Z][A-Z0-9]{1,9}-\d+)(?![\p{L}\p{N}_-])/gu;

function all(re, text) {
  return [...text.matchAll(re)].map((m) => m[1]);
}

export function extractTokens(text) {
  const followUps = all(FOLLOWUP_RE, text);
  const dues = all(DUE_RE, text);
  return {
    people: [...new Set(all(MENTION_RE, text).map((h) => h.toLowerCase()))],
    labels: [...new Set(all(LABEL_RE, text).map((l) => l.toLowerCase()))],
    followUp: followUps.length ? followUps[followUps.length - 1] : null,
    due: dues.length ? dues[dues.length - 1] : null,
    jira: [...new Set(all(JIRA_RE, text))],
  };
}

/** Κείμενο χωρίς Markdown σύμβολα, για εμφάνιση σε λίστες. */
export function plainText(text) {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|~~|`)/g, '')
    .replace(/(?<!\\)\*/g, '')
    .replace(/\\([!-/:-@[-`{-~])/g, '$1')
    .trim();
}

/** Κείμενο γραμμής χωρίς #labels και ⏰ημερομηνία, για λίστες όπου αυτά φαίνονται αλλού. */
export function displayText(text) {
  const clean = text
    .replace(/[⏰🎯]\s?\d{4}-\d{2}-\d{2}/gu, '')
    .replace(/(^|\s)#[\p{L}][\p{L}\p{N}_-]*/gu, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return clean || text;
}

export function formatMinutes(min) {
  const m = Math.round(min);
  if (m < 60) return `${m}λ`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}ω ${r}λ` : `${h}ω`;
}

/** Η διάρκεια όπως τη γράφει κανείς σε πεδίο: "45" για λεπτά, "1h30m" από μία ώρα και πάνω. */
export function durationInput(min) {
  const m = Math.round(min);
  if (m < 60) return String(m);
  return `${Math.floor(m / 60)}h${m % 60 ? `${m % 60}m` : ''}`;
}

/** Δέχεται "90", "1h30m", "1.5h", "1ω 30λ", "1:30" και επιστρέφει λεπτά ή null. */
export function parseDuration(input) {
  const s = String(input).trim().toLowerCase().replace(',', '.');
  if (!s) return null;
  let m = /^(\d+):(\d{1,2})$/.exec(s);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = /^(\d+(?:\.\d+)?)$/.exec(s);
  if (m) return Math.round(Number(m[1]));
  m = /^(?:(\d+(?:\.\d+)?)\s*[hω])?\s*(?:(\d+)\s*(?:m|min|λ)?)?$/u.exec(s);
  if (m && (m[1] || m[2])) return Math.round(Number(m[1] || 0) * 60 + Number(m[2] || 0));
  return null;
}
