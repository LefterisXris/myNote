#!/usr/bin/env node
// Command-line access to the MyNotes data folder, for Claude Code skills and scripts.
// Works with or without the server running: it reuses the server modules directly.
//   node tools/mynotes.js <command> [args] [--data DIR] [--date YYYY-MM-DD]
import fs from 'node:fs';
import path from 'node:path';
import { createStore, readText, writeAtomic } from '../server/store.js';
import { createIndex, fold } from '../server/indexer.js';
import { createTimelog } from '../server/timelog.js';
import { createReminders } from '../server/reminders.js';
import { ensureDay, capture, addDay, dayInsertLine, journalPath } from '../server/journal.js';
import { parseRow, indentWidth, parseDuration, STATUSES, DAY_HEADING_RE, FOLLOWUP_RE, DUE_RE, MENTION_RE } from '../shared/rows.js';
import { localDate, toDate, addDays, rangeFor, isoWeek, RANGES } from '../shared/dates.js';
import { reminderState, UNITS } from '../shared/reminders.js';
import { timeReport, taskStats } from '../shared/report.js';
import { parseTable, serializeTable } from '../shared/table.js';

const HELP = `MyNotes CLI. Output is JSON on stdout; errors go to stderr with exit code 1.

Usage: node tools/mynotes.js <command> [args] [options]

Read:
  context                             what the user wrote about himself, his goals and his project (notebook Me)
  info                                data folder, today, notebooks with their tabs and pages
  agenda                              everything needed to plan the day
  day-report                          the day's rows, time per task, untimed and unlabeled rows
  time-report --range <preset>        preset: ${RANGES.join(' | ')}
  time-report --from <date> --to <date>
  tasks [--status <s>] [--notebook <name>]   task rows, filtered; --status also takes "open"
  reminders                           all reminders with due date and state
  people                              contacts with last mention, last meeting, last 1-1, open items
  note <rowId>                        the long note attached to a row
  tables                              table pages (for example the links list) with their columns
  table <table> [--filter "<words>"]  the rows of a table; <table> is its path or its unique name
  search "<query>"                    pages, lines, contacts, table rows and row notes matching all words
  labels                              every #label in use
  help

Write:
  new-day                             make sure today's journal section exists, move open tasks of earlier days into it
  add-day <YYYY-MM-DD>                create an empty section for a day (for planning ahead); moves nothing
  capture "<text>"                    add a task at the end of today's section
  add-note "<text>"                   add a plain line (no checkbox) at the end of the day's section
  reorder <rowId> [<rowId> ...]       move these rows, in this order, to the top of the day's section
  set-status <rowId> <${STATUSES.join('|')}>
  set-priority <rowId> <on|off>
  set-followup <rowId> <YYYY-MM-DD|none>   when to look at the row again (⏰)
  set-due <rowId> <YYYY-MM-DD|none>    deadline (🎯), separate from the follow-up date (⏰)
  add-label <rowId> <label>
  add-person <rowId> <handle>         mention a contact on the row (@handle)
  set-text <rowId> "<text>"           replace the wording of a row; status, type, priority and id stay
  log-time <rowId> <duration>         add time; duration: 45, 1h30m, 1.5h, 1:30
  set-time <rowId> <duration>         set the row's total time (0 clears it)
  note-add <rowId> "<text>"           append a line to the row's note
  reminder-add "<text>" --every <n> --unit <${UNITS.join('|')}> [--start <date>]
  reminder-update <id> [--text "<text>"] [--every <n>] [--unit <u>] [--start <date>]
  reminder-done <id>                  mark the current occurrence done
  reminder-remove <id>
  person-set <handle> [--name ..] [--role ..] [--team ..] [--company ..] [--email ..] [--phone ..] [--areas ..]
                                      create a contact or change the given fields
  table-add <table> <cell> [<cell> ...]      append a row; cells in column order
  table-set <table> <row> <column> <value>   change one cell; row is the 0-based index from "table", column a name or a number from 1
  table-remove <table> <row>

Options:
  --data <dir>        data folder (default: MYNOTES_DATA, then dataDir in mynotes.config.json, then ./data)
  --date YYYY-MM-DD   use this date as "today"
`;

const PERSON_FIELDS = ['name', 'role', 'team', 'company', 'email', 'phone', 'areas'];
const VALUE_OPTIONS = new Set(['data', 'date', 'range', 'from', 'to', 'every', 'unit', 'start', 'status', 'notebook', 'text', 'filter', ...PERSON_FIELDS]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LABEL_NAME_RE = /^[\p{L}][\p{L}\p{N}_-]*$/u;
const OPEN = new Set(['backlog', 'todo', 'doing', 'waiting']);
const JOURNAL_PAGE_RE = /^Journal\/[^/]+\/(\d{4}-\d{2})\.md$/;

class UsageError extends Error {}
const fail = (message) => {
  throw new UsageError(message);
};

function parseArgs(argv) {
  const opts = {};
  const args = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--') || a === '--') {
      args.push(a);
      continue;
    }
    const eq = a.indexOf('=');
    const name = eq === -1 ? a.slice(2) : a.slice(2, eq);
    if (!VALUE_OPTIONS.has(name)) fail(`Unknown option --${name}. Run "help" for usage.`);
    const value = eq === -1 ? argv[++i] : a.slice(eq + 1);
    if (value === undefined || value === '') fail(`Option --${name} needs a value.`);
    opts[name] = value;
  }
  return { opts, args };
}

function checkDate(value, name) {
  if (!DATE_RE.test(value) || localDate(toDate(value)) !== value) fail(`${name} must be a date as YYYY-MM-DD, got "${value}".`);
  return value;
}

/** Same resolution order as server/index.js. */
function resolveDataDir(opts) {
  const appRoot = path.resolve(import.meta.dirname, '..');
  let config = {};
  try {
    config = JSON.parse(fs.readFileSync(path.join(appRoot, 'mynotes.config.json'), 'utf8'));
  } catch {
    // optional file
  }
  return path.resolve(appRoot, opts.data || process.env.MYNOTES_DATA || config.dataDir || 'data');
}

function open(opts) {
  const dataDir = resolveDataDir(opts);
  if (!fs.existsSync(path.join(dataDir, 'notebooks'))) {
    fail(`No MyNotes data found in ${dataDir} (missing "notebooks" folder). Start the app once, or pass --data <dir>.`);
  }
  const store = createStore(dataDir);
  const index = createIndex(store);
  index.rescan();
  const today = opts.date ? checkDate(opts.date, '--date') : localDate();
  return { dataDir, store, index, today, timelog: createTimelog(dataDir), reminders: createReminders(dataDir) };
}

// ---- journal helpers

const isTask = (r) => r.status && r.text;
const isMeeting = (r) => r.kind === 'meeting' || r.kind === 'call';
const byDateDesc = (a, b) => b.date.localeCompare(a.date);

function dayHeadings(lines) {
  const out = [];
  lines.forEach((line, n) => {
    const m = DAY_HEADING_RE.exec(line);
    if (m) out.push({ date: m[1], line: n });
  });
  return out;
}

/** [start, end) of a day section. Like the server, any heading ends the section. */
function daySection(lines, date) {
  const head = dayHeadings(lines).find((h) => h.date === date);
  if (!head) return null;
  let end = head.line + 1;
  while (end < lines.length && !/^#{1,6}\s/.test(lines[end])) end++;
  return { start: head.line, end };
}

/** Task rows inside the section of a day, or null if the section does not exist. */
function dayRows(ctx, rel, date) {
  const page = ctx.index.pages.get(rel);
  const section = page && daySection(page.lines, date);
  if (!section) return null;
  return page.rows.filter((r) => isTask(r) && r.line > section.start && r.line < section.end);
}

/** The day whose open tasks ensureDay would move: most recent earlier day, this month first. */
function previousDay(ctx, date) {
  const heads = (rel) => dayHeadings(ctx.index.pages.get(rel)?.lines ?? []);
  const rel = journalPath(date);
  const sameMonth = heads(rel).filter((h) => h.date < date).sort(byDateDesc)[0];
  if (sameMonth) return { path: rel, date: sameMonth.date };
  const older = [...ctx.index.pages.keys()]
    .map((p) => ({ path: p, month: JOURNAL_PAGE_RE.exec(p)?.[1] }))
    .filter((p) => p.month && p.month < date.slice(0, 7))
    .sort((a, b) => b.month.localeCompare(a.month));
  for (const p of older) {
    const last = heads(p.path).sort(byDateDesc)[0];
    if (last) return { path: p.path, date: last.date };
  }
  return null;
}

/** The open tasks new-day would move: every earlier day of this month, or of the latest earlier month in a new month. */
function carryOverRows(ctx, date) {
  const heads = (rel) => dayHeadings(ctx.index.pages.get(rel)?.lines ?? []);
  const openBefore = (rel) => (ctx.index.pages.get(rel)?.rows ?? []).filter((r) => isTask(r) && OPEN.has(r.status) && r.day && r.day < date);
  const rel = journalPath(date);
  if (heads(rel).some((h) => h.date < date)) return openBefore(rel);
  const older = [...ctx.index.pages.keys()]
    .map((p) => ({ path: p, month: JOURNAL_PAGE_RE.exec(p)?.[1] }))
    .filter((p) => p.month && p.month < date.slice(0, 7))
    .sort((a, b) => b.month.localeCompare(a.month));
  for (const p of older) if (heads(p.path).some((h) => h.date < date)) return openBefore(p.path);
  return [];
}

const allRows = (ctx) => [...ctx.index.rows(), ...ctx.index.untracked()];

function timeFor(ctx, from, to) {
  return timeReport({ entries: ctx.timelog.entries(), rows: allRows(ctx), from, to });
}

function knownRow(ctx, id) {
  if (!id) fail('Missing row id.');
  const row = ctx.index.row(id.replace(/^\^/, ''));
  if (!row) fail(`Unknown row id "${id}".`);
  return row;
}

/** The row text as written in the file (the index keeps a plain-text version). */
function rawText(ctx, row) {
  return parseRow(ctx.index.pages.get(row.path).lines[row.line]).text;
}

/**
 * Most recent dated heading in the person's 1-1 page: a page in a tab named "1-1"
 * that is named after the person or mentions their @handle.
 */
function lastOneOnOne(ctx, person) {
  const names = new Set([person.handle, person.name].filter(Boolean).map(fold));
  let last = null;
  for (const [rel, page] of ctx.index.pages) {
    const [notebook, tab, file] = rel.split('/');
    if (notebook === 'Templates' || tab !== '1-1') continue;
    const mentioned = page.lines.some((l) => [...l.matchAll(MENTION_RE)].some((m) => m[1].toLowerCase() === person.handle));
    if (!mentioned && !names.has(fold(file.slice(0, -3)))) continue;
    for (const h of dayHeadings(page.lines)) if (!last || h.date > last) last = h.date;
  }
  return last;
}

// ---- table helpers

const tableName = (rel) => rel.split('/').pop().replace(/\.table\.json$/, '');

/** A table given by its path under notebooks/, or by its name when only one table has it. */
function tablePath(ctx, ref) {
  const paths = ctx.store.tablePaths();
  if (!ref) fail(`Which table? Available: ${paths.join(', ') || '(none)'}.`);
  if (paths.includes(ref)) return ref;
  const named = paths.filter((p) => fold(tableName(p)) === fold(ref));
  if (named.length === 1) return named[0];
  fail(named.length ? `More than one table is named "${ref}": ${named.join(', ')}. Use the path.` : `Unknown table "${ref}". Available: ${paths.join(', ') || '(none)'}.`);
  return null;
}

function readTable(ctx, rel) {
  const page = ctx.store.readPage(rel);
  return { rel, table: parseTable(page.content), version: page.version };
}

function tableRow(table, arg) {
  const row = /^\d+$/.test(String(arg ?? '')) ? Number(arg) : -1;
  if (row < 0 || row >= table.rows.length) fail(`Row must be an index from 0 to ${table.rows.length - 1}, as printed by "table".`);
  return row;
}

const remindersWithState = (ctx) =>
  ctx.reminders
    .list()
    .map((r) => ({ ...r, ...reminderState(r, ctx.today) }))
    .sort((a, b) => a.due.localeCompare(b.due));

// ---- commands

const commands = {
  info(ctx) {
    return { dataDir: ctx.dataDir, today: ctx.today, isoWeek: isoWeek(ctx.today), journalPath: journalPath(ctx.today), notebooks: ctx.store.tree() };
  },

  /** Ό,τι έχει γράψει ο χρήστης για τον εαυτό του στο notebook Me, χωρίς τις ερωτήσεις-οδηγούς. */
  context(ctx) {
    const pages = ctx.store
      .tree()
      .filter((nb) => nb.name === 'Me')
      .flatMap((nb) => nb.tabs.flatMap((t) => t.pages.filter((p) => p.type === 'page')))
      .map((p) => {
        const lines = ctx.store.readPage(p.path).content.split(/\r?\n/).filter((l) => !/^\*[^*].*\*$/.test(l.trim()));
        const filled = lines.some((l) => l.trim() && !/^#{1,6}\s/.test(l));
        return { path: p.path, title: p.name, filled, content: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
      });
    return { notebook: 'Me', filled: pages.some((p) => p.filled), pages };
  },

  agenda(ctx) {
    const { today } = ctx;
    const rel = journalPath(today);
    const todayRows = dayRows(ctx, rel, today);
    const prev = previousDay(ctx, today);
    const stats = taskStats({ rows: ctx.index.rows(), today, from: today, to: today });
    const ydate = prev?.date ?? addDays(today, -1);
    const yreport = timeFor(ctx, ydate, ydate);
    return {
      today,
      dataDir: ctx.dataDir,
      journalPath: rel,
      todayExists: todayRows !== null,
      todayRows: todayRows ?? [],
      carryOver: carryOverRows(ctx, today),
      overdue: stats.overdue,
      upcoming: stats.upcoming,
      waiting: stats.waiting,
      priority: stats.priority,
      dueOverdue: stats.dueOverdue,
      dueSoon: stats.dueSoon,
      meetingsToday: (todayRows ?? []).filter((r) => isMeeting(r) && !(r.followUp && r.followUp > today)),
      reminders: remindersWithState(ctx).filter((r) => r.state !== 'upcoming'),
      yesterday: { date: ydate, total: yreport.total, byTask: yreport.byTask },
    };
  },

  'new-day'(ctx) {
    return ensureDay(ctx.store, ctx.today);
  },

  capture(ctx, [text]) {
    if (!text?.trim()) fail('Usage: capture "<text>"');
    return capture(ctx.store, text, ctx.today);
  },

  'day-report'(ctx) {
    const date = ctx.today;
    const rel = journalPath(date);
    const rows = dayRows(ctx, rel, date);
    const list = rows ?? [];
    const report = timeFor(ctx, date, date);
    const timed = new Set(report.byTask.filter((t) => t.minutes > 0).map((t) => t.id));
    return {
      date,
      dataDir: ctx.dataDir,
      journalPath: rel,
      exists: rows !== null,
      byStatus: Object.fromEntries(STATUSES.map((s) => [s, list.filter((r) => r.status === s)])),
      priority: list.filter((r) => r.priority),
      time: { total: report.total, byTask: report.byTask, byKind: report.byKind, byLabel: report.byLabel },
      untimed: list.filter((r) => (r.status === 'doing' || r.status === 'done') && !timed.has(r.id)),
      unlabeled: list.filter((r) => !r.labels.length),
      labels: ctx.index.labels(),
    };
  },

  'time-report'(ctx, _args, opts) {
    let range;
    if (opts.from || opts.to) {
      if (!opts.from || !opts.to) fail('Give both --from and --to.');
      range = { from: checkDate(opts.from, '--from'), to: checkDate(opts.to, '--to') };
      if (range.from > range.to) fail('--from is after --to.');
    } else {
      const preset = opts.range || 'today';
      if (!RANGES.includes(preset)) fail(`--range must be one of: ${RANGES.join(', ')}.`);
      range = rangeFor(preset, ctx.today);
    }
    return { isoWeek: isoWeek(range.from), ...timeFor(ctx, range.from, range.to), tasks: taskStats({ rows: ctx.index.rows(), today: ctx.today, ...range }) };
  },

  'log-time'(ctx, [id, duration]) {
    const row = knownRow(ctx, id);
    const minutes = parseDuration(duration ?? '');
    if (!minutes) fail(`Invalid duration "${duration ?? ''}". Examples: 45, 1h30m, 1.5h, 1:30.`);
    ctx.timelog.add(row.id, minutes, ctx.today, row.text);
    return { id: row.id, date: ctx.today, minutes, text: row.text, totalMinutes: ctx.timelog.state().totals[row.id] };
  },

  'set-time'(ctx, [id, duration], opts) {
    const row = knownRow(ctx, id);
    const minutes = parseDuration(duration ?? '');
    if (minutes === null) fail(`Invalid duration "${duration ?? ''}". Examples: 45, 1h30m, 1.5h, 1:30, 0.`);
    // like the app: an increase counts on the row's journal day, a decrease comes off the latest days
    ctx.timelog.setTotal(row.id, minutes, opts.date ? ctx.today : row.day || ctx.today, row.text);
    return { id: row.id, text: row.text, totalMinutes: ctx.timelog.state().totals[row.id] || 0 };
  },

  note(ctx, [id]) {
    const row = knownRow(ctx, id);
    return { id: row.id, text: row.text, path: `notes/${row.id}.md`, content: ctx.store.readNote(row.id).content };
  },

  'note-add'(ctx, [id, text]) {
    const row = knownRow(ctx, id);
    if (!text?.trim()) fail('Usage: note-add <rowId> "<text>"');
    const current = ctx.store.readNote(row.id).content;
    const content = `${current}${current && !current.endsWith('\n') ? '\n' : ''}${text.replace(/\s*\r?\n\s*/g, ' ').trim()}\n`;
    ctx.store.writeNote(row.id, content);
    return { id: row.id, path: `notes/${row.id}.md`, content };
  },

  'set-status'(ctx, [id, status]) {
    const row = knownRow(ctx, id);
    if (!STATUSES.includes(status)) fail(`Status must be one of: ${STATUSES.join(', ')}.`);
    return ctx.index.updateRowById(row.id, { status });
  },

  'set-priority'(ctx, [id, value]) {
    const row = knownRow(ctx, id);
    if (value !== 'on' && value !== 'off') fail('Usage: set-priority <rowId> <on|off>');
    return ctx.index.updateRowById(row.id, { priority: value === 'on' });
  },

  'set-followup'(ctx, [id, value]) {
    const row = knownRow(ctx, id);
    if (value !== 'none') checkDate(value ?? '', 'Follow-up');
    let text = rawText(ctx, row).replace(FOLLOWUP_RE, '').replace(/\s{2,}/g, ' ').trim();
    if (value !== 'none') text += ` ⏰${value}`;
    return ctx.index.updateRowById(row.id, { text });
  },

  'set-due'(ctx, [id, value]) {
    const row = knownRow(ctx, id);
    if (value !== 'none') checkDate(value ?? '', 'Due date');
    let text = rawText(ctx, row).replace(DUE_RE, '').replace(/\s{2,}/g, ' ').trim();
    if (value !== 'none') text += ` 🎯${value}`;
    return ctx.index.updateRowById(row.id, { text });
  },

  'add-person'(ctx, [id, value]) {
    const row = knownRow(ctx, id);
    const handle = String(value ?? '').replace(/^@/, '').toLowerCase();
    if (!handle) fail('Usage: add-person <rowId> <handle>');
    if (!ctx.store.people().some((p) => p.handle === handle)) fail(`No contact with the handle "${handle}". Create it first with person-set.`);
    if (row.people.includes(handle)) return row;
    return ctx.index.updateRowById(row.id, { text: `${rawText(ctx, row).trimEnd()} @${handle}` });
  },

  'set-text'(ctx, [id, text]) {
    const row = knownRow(ctx, id);
    const clean = String(text ?? '').replace(/\s*\r?\n\s*/g, ' ').trim();
    if (!clean) fail('Usage: set-text <rowId> "<text>"');
    if (parseRow(clean).status || parseRow(clean).id) fail('Give only the wording. Status and id are kept as they are; change the status with set-status.');
    return ctx.index.updateRowById(row.id, { text: clean });
  },

  'add-day'(ctx, [date]) {
    return addDay(ctx.store, checkDate(date ?? '', 'The day'));
  },

  'add-label'(ctx, [id, value]) {
    const row = knownRow(ctx, id);
    const label = String(value ?? '').replace(/^#/, '');
    if (!LABEL_NAME_RE.test(label)) fail('A label starts with a letter and has only letters, digits, "_" and "-".');
    if (row.labels.includes(label.toLowerCase())) return row;
    return ctx.index.updateRowById(row.id, { text: `${rawText(ctx, row).trimEnd()} #${label}` });
  },

  tasks(ctx, _args, opts) {
    const { status, notebook } = opts;
    if (status && status !== 'open' && !STATUSES.includes(status)) fail(`--status must be "open" or one of: ${STATUSES.join(', ')}.`);
    return ctx.index.rows().filter(
      (r) =>
        (!status || (status === 'open' ? OPEN.has(r.status) : r.status === status)) &&
        (!notebook || r.path.toLowerCase().startsWith(`${notebook.toLowerCase()}/`)),
    );
  },

  'add-note'(ctx, [text]) {
    const clean = String(text ?? '').replace(/\s*\r?\n\s*/g, ' ').trim();
    if (!clean) fail('Usage: add-note "<text>"');
    if (/^#{1,6}\s/.test(clean)) fail('A heading would end the day section. Use bold text instead.');
    if (parseRow(clean).status || parseRow(clean).id) fail('add-note is for plain text. Use capture for tasks.');
    const rel = journalPath(ctx.today);
    const file = ctx.store.pageFile(rel);
    const content = readText(file) ?? '';
    const eol = content.includes('\r\n') ? '\r\n' : '\n';
    const lines = content.split(/\r?\n/);
    const section = daySection(lines, ctx.today);
    if (!section) fail(`The journal has no section for ${ctx.today}. Run new-day first.`);
    const at = dayInsertLine(lines, ctx.today);
    lines.splice(at, 0, clean);
    writeAtomic(file, lines.join(eol));
    return { path: rel, line: at, text: clean };
  },

  reorder(ctx, ids) {
    if (!ids.length) fail('Usage: reorder <rowId> [<rowId> ...]');
    const rel = journalPath(ctx.today);
    const file = ctx.store.pageFile(rel);
    const content = readText(file) ?? '';
    const eol = content.includes('\r\n') ? '\r\n' : '\n';
    const lines = content.split(/\r?\n/);
    const section = daySection(lines, ctx.today);
    if (!section) fail(`The journal has no section for ${ctx.today}. Run new-day first.`);
    const clean = ids.map((id) => id.replace(/^\^/, ''));
    if (new Set(clean).size !== clean.length) fail('The same row id was given twice.');
    // each block is the row plus its deeper-indented lines
    const blocks = clean.map((id) => {
      let n = section.start + 1;
      while (n < section.end && parseRow(lines[n]).id !== id) n++;
      if (n >= section.end) fail(`Row "${id}" is not in the section of ${ctx.today}.`);
      if (indentWidth(lines[n]) > 0) fail(`Row "${id}" is nested under another row; reorder moves top-level rows only.`);
      let end = n + 1;
      while (end < section.end && lines[end].trim() !== '' && indentWidth(lines[end]) > 0) end++;
      return { start: n, end };
    });
    const taken = new Set(blocks.flatMap((b) => Array.from({ length: b.end - b.start }, (_, i) => b.start + i)));
    const body = lines.slice(section.start + 1, section.end).filter((_, i) => !taken.has(section.start + 1 + i));
    const moved = blocks.flatMap((b) => lines.slice(b.start, b.end));
    lines.splice(section.start + 1, section.end - section.start - 1, ...moved, ...body);
    writeAtomic(file, lines.join(eol));
    ctx.index.refresh(rel);
    return { path: rel, date: ctx.today, rows: dayRows(ctx, rel, ctx.today) };
  },

  reminders(ctx) {
    return remindersWithState(ctx);
  },

  'reminder-done'(ctx, [id]) {
    if (!id) fail('Usage: reminder-done <id>');
    const rem = ctx.reminders.done(id, ctx.today);
    return { ...rem, ...reminderState(rem, ctx.today) };
  },

  'reminder-update'(ctx, [id], opts) {
    const changes = {};
    if (opts.text) changes.text = opts.text;
    if (opts.every) changes.interval = Number(opts.every);
    if (opts.unit) changes.unit = opts.unit;
    if (opts.start) changes.start = checkDate(opts.start, '--start');
    if (!id || !Object.keys(changes).length) fail('Usage: reminder-update <id> [--text "<text>"] [--every <n>] [--unit day|week|month|year] [--start YYYY-MM-DD]');
    const rem = ctx.reminders.update(id, changes);
    return { ...rem, ...reminderState(rem, ctx.today) };
  },

  'reminder-remove'(ctx, [id]) {
    if (!id) fail('Usage: reminder-remove <id>');
    ctx.reminders.remove(id);
    return { removed: id };
  },

  'person-set'(ctx, [handle], opts) {
    const clean = String(handle ?? '').replace(/^@/, '').toLowerCase();
    if (!clean) fail('Usage: person-set <handle> [--name ..] [--role ..] [--team ..] [--company ..] [--email ..] [--phone ..] [--areas ..]');
    const existing = ctx.store.people().find((p) => p.handle === clean);
    const fields = Object.fromEntries(PERSON_FIELDS.filter((f) => opts[f] !== undefined).map((f) => [f, opts[f]]));
    if (existing && !Object.keys(fields).length) fail('Nothing to change: give at least one field, for example --role "QA engineer".');
    const { notes: _notes, ...person } = ctx.store.writePerson(clean, { ...(existing || {}), ...fields });
    return { ...person, created: !existing };
  },

  tables(ctx) {
    return ctx.store.tablePaths().map((rel) => {
      const table = readTable(ctx, rel).table;
      return { path: rel, name: tableName(rel), columns: table.columns, rows: table.rows.length };
    });
  },

  table(ctx, [ref], opts) {
    const { rel, table } = readTable(ctx, tablePath(ctx, ref));
    const terms = fold(opts.filter || '').split(/\s+/).filter(Boolean);
    const rows = table.rows
      .map((cells, row) => ({ row, cells }))
      .filter((r) => terms.every((t) => fold(r.cells.join(' ')).includes(t)));
    return { path: rel, columns: table.columns, total: table.rows.length, rows };
  },

  'table-add'(ctx, [ref, ...cells]) {
    if (!cells.length) fail('Usage: table-add <table> <cell> [<cell> ...]');
    const { rel, table, version } = readTable(ctx, tablePath(ctx, ref));
    if (cells.length > table.columns.length) fail(`The table has ${table.columns.length} columns (${table.columns.join(', ')}), got ${cells.length} cells.`);
    const row = [...cells, ...Array(table.columns.length - cells.length).fill('')];
    table.rows.push(row);
    ctx.store.writePage(rel, serializeTable(table), version);
    return { path: rel, row: table.rows.length - 1, cells: row };
  },

  'table-set'(ctx, [ref, rowArg, columnArg, value]) {
    if (value === undefined) fail('Usage: table-set <table> <row> <column> <value>');
    const { rel, table, version } = readTable(ctx, tablePath(ctx, ref));
    const row = tableRow(table, rowArg);
    const byName = table.columns.findIndex((c) => fold(c) === fold(columnArg));
    const col = byName !== -1 ? byName : /^\d+$/.test(columnArg) ? Number(columnArg) - 1 : -1;
    if (col < 0 || col >= table.columns.length) fail(`Unknown column "${columnArg}". Columns: ${table.columns.join(', ')}.`);
    table.rows[row][col] = value;
    ctx.store.writePage(rel, serializeTable(table), version);
    return { path: rel, row, cells: table.rows[row] };
  },

  'table-remove'(ctx, [ref, rowArg]) {
    const { rel, table, version } = readTable(ctx, tablePath(ctx, ref));
    const row = tableRow(table, rowArg);
    const [cells] = table.rows.splice(row, 1);
    ctx.store.writePage(rel, serializeTable(table), version);
    return { path: rel, removed: cells, rows: table.rows.length };
  },

  'reminder-add'(ctx, [text], opts) {
    if (!text?.trim() || !opts.every || !opts.unit) fail('Usage: reminder-add "<text>" --every <n> --unit day|week|month|year [--start YYYY-MM-DD]');
    const start = opts.start ? checkDate(opts.start, '--start') : ctx.today;
    const rem = ctx.reminders.create({ text, interval: Number(opts.every), unit: opts.unit, start });
    return { ...rem, ...reminderState(rem, ctx.today) };
  },

  people(ctx) {
    return ctx.store.people().map(({ notes: _notes, ...person }) => {
      const mentions = ctx.index.mentions(person.handle); // newest day first
      const item = ({ id, text, status, kind, day, path: p, line }) => ({ id, text, status, kind, day, path: p, line });
      return {
        ...person,
        lastMention: mentions.find((m) => m.day)?.day ?? null,
        // a meeting counts as held when it is done or is a plain line; open ones are still planned
        lastMeeting: mentions.find((m) => m.day && isMeeting(m) && !OPEN.has(m.status))?.day ?? null,
        lastOneOnOne: lastOneOnOne(ctx, person),
        plannedMeetings: mentions.filter((m) => isMeeting(m) && OPEN.has(m.status)).map(item),
        openItems: mentions.filter((m) => OPEN.has(m.status)).map(item),
        waitingItems: mentions.filter((m) => m.status === 'waiting').map(item),
      };
    });
  },

  search(ctx, [query]) {
    if (!query?.trim()) fail('Usage: search "<query>"');
    return ctx.index.search(query);
  },

  labels(ctx) {
    return ctx.index.labels();
  },
};

function main() {
  const { opts, args } = parseArgs(process.argv.slice(2));
  const [name = 'help', ...rest] = args;
  if (name === 'help') {
    process.stdout.write(HELP);
    return;
  }
  const command = Object.hasOwn(commands, name) ? commands[name] : fail(`Unknown command "${name}". Run "help" for the list.`);
  const result = command(open(opts), rest, opts);
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}

try {
  main();
} catch (err) {
  // one line; unexpected errors keep their stack only with MYNOTES_DEBUG
  process.stderr.write(`mynotes: ${process.env.MYNOTES_DEBUG && !(err instanceof UsageError) ? err.stack : String(err.message).replace(/\s*\n\s*/g, ' ')}\n`);
  process.exitCode = 1;
}
