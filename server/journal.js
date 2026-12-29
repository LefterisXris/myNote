// Μηνιαίο journal: μία σελίδα ανά μήνα, η νεότερη ημέρα στην κορυφή.
import fs from 'node:fs';
import path from 'node:path';
import { parseRow, formatRow, indentWidth, genId, DAY_HEADING_RE } from '../shared/rows.js';
import { readText, writeAtomic } from './store.js';
import { localDate } from '../shared/dates.js';

const WEEKDAYS = ['Κυριακή', 'Δευτέρα', 'Τρίτη', 'Τετάρτη', 'Πέμπτη', 'Παρασκευή', 'Σάββατο'];
const OPEN = new Set(['backlog', 'todo', 'doing', 'waiting']);

export { localDate };

export function dayHeading(date) {
  const [y, m, d] = date.split('-').map(Number);
  return `## ${date} ${WEEKDAYS[new Date(y, m - 1, d).getDay()]}`;
}

export function journalPath(date) {
  return `Journal/${date.slice(0, 4)}/${date.slice(0, 7)}.md`;
}

function readLines(file) {
  const content = readText(file);
  if (content === null) return null;
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function dayHeadings(lines) {
  const out = [];
  lines.forEach((line, n) => {
    const m = DAY_HEADING_RE.exec(line);
    if (m) out.push({ date: m[1], line: n });
  });
  return out;
}

function sectionEnd(lines, start) {
  for (let n = start + 1; n < lines.length; n++) if (/^#{1,6}\s/.test(lines[n])) return n;
  return lines.length;
}

/** Αφαιρεί από την ενότητα τα ανοιχτά tasks (μαζί με τις υπο-γραμμές τους) και τα επιστρέφει. */
function takeOpenTasks(lines, start) {
  const end = sectionEnd(lines, start);
  const moved = [];
  const kept = [];
  let fence = false;
  let n = start + 1;
  while (n < end) {
    const line = lines[n];
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const row = fence ? null : parseRow(line);
    if (row && OPEN.has(row.status)) {
      const base = indentWidth(line);
      moved.push(formatRow({ ...row, indent: '' }));
      n++;
      while (n < end && lines[n].trim() !== '' && indentWidth(lines[n]) > base) {
        moved.push(lines[n].replace(/\t/g, '    ').slice(base));
        n++;
      }
      continue;
    }
    kept.push(line);
    n++;
  }
  lines.splice(start + 1, end - start - 1, ...kept);
  return moved;
}

const HR_RE = /^\s*(-{3,}|_{3,}|\*{3,})\s*$/;

/** Η γραμμή όπου μπαίνει νέο περιεχόμενο στο τέλος μιας ενότητας (πριν από κενές γραμμές και διαχωριστικά). */
function sectionInsertAt(lines, start) {
  let at = sectionEnd(lines, start);
  while (at > start + 1 && (lines[at - 1].trim() === '' || HR_RE.test(lines[at - 1]))) at--;
  return at;
}

/** Παίρνει τα ανοιχτά tasks της πιο πρόσφατης προηγούμενης ημέρας: πρώτα στον ίδιο μήνα, μετά σε παλαιότερους. */
function takeFromPreviousDay(store, lines, date, write) {
  const previous = dayHeadings(lines)
    .filter((h) => h.date < date)
    .sort((x, y) => y.date.localeCompare(x.date))[0];
  if (previous) return takeOpenTasks(lines, previous.line);

  const journalDir = path.join(store.dirs.notebooks, 'Journal');
  const older = [];
  for (const year of fs.existsSync(journalDir) ? fs.readdirSync(journalDir) : []) {
    const yearDir = path.join(journalDir, year);
    if (!fs.statSync(yearDir).isDirectory()) continue;
    for (const f of fs.readdirSync(yearDir)) {
      if (/^\d{4}-\d{2}\.md$/.test(f) && f.slice(0, 7) < date.slice(0, 7)) older.push(path.join(yearDir, f));
    }
  }
  older.sort((x, y) => path.basename(y).localeCompare(path.basename(x)));
  for (const olderFile of older) {
    const olderLines = readLines(olderFile);
    const last = dayHeadings(olderLines)
      .filter((h) => h.date < date)
      .sort((x, y) => y.date.localeCompare(x.date))[0];
    if (!last) continue;
    const moved = takeOpenTasks(olderLines, last.line);
    if (moved.length && write) writeAtomic(olderFile, olderLines.join('\n') + '\n');
    return moved;
  }
  return [];
}

const topLevel = (moved) => moved.filter((l) => !/^\s/.test(l)).length;

/** Πόσα ανοιχτά tasks θα μετέφερε η ensureDay, χωρίς να αλλάξει τίποτα. */
export function carryPreview(store, date = localDate()) {
  const lines = readLines(store.pageFile(journalPath(date))) ?? [];
  return topLevel(takeFromPreviousDay(store, lines, date, false));
}

/**
 * Εξασφαλίζει ότι υπάρχει η ενότητα της ημέρας και μεταφέρει σε αυτήν τα ανοιχτά tasks
 * της πιο πρόσφατης προηγούμενης ημέρας. Αν η ενότητα υπάρχει ήδη (π.χ. φτιάχτηκε από πριν
 * για όλη την εβδομάδα), τα tasks μπαίνουν στο τέλος της.
 */
export function ensureDay(store, date = localDate()) {
  const rel = journalPath(date);
  const file = store.pageFile(rel);
  const lines = readLines(file) ?? [];
  const exists = dayHeadings(lines).some((h) => h.date === date);
  const moved = takeFromPreviousDay(store, lines, date, true);

  if (exists) {
    if (!moved.length) return { path: rel, created: false, moved: 0 };
    const start = dayHeadings(lines).find((h) => h.date === date).line;
    lines.splice(sectionInsertAt(lines, start), 0, ...moved);
  } else {
    const head = [dayHeading(date), ...moved];
    const headings = dayHeadings(lines);
    const older = headings.find((h) => h.date < date);
    if (older) lines.splice(older.line, 0, ...head, '');
    else if (headings.length) {
      // υπάρχουν μόνο μελλοντικές ημέρες: η σημερινή μπαίνει κάτω από αυτές
      while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
      lines.push('', ...head);
    } else lines.unshift(...head, ...(lines.length ? [''] : []));
  }
  writeAtomic(file, lines.join('\n') + '\n');
  return { path: rel, created: !exists, moved: topLevel(moved) };
}

/** Προσθέτει ένα νέο task στο τέλος της σημερινής ενότητας. */
export function capture(store, text, date = localDate()) {
  const { path: rel } = ensureDay(store, date);
  const file = store.pageFile(rel);
  const lines = readLines(file);
  const start = dayHeadings(lines).find((h) => h.date === date).line;
  const at = sectionInsertAt(lines, start);
  const id = genId();
  const clean = String(text).replace(/\s*\r?\n\s*/g, ' ').trim();
  lines.splice(at, 0, `[ ] ${clean} ^${id}`);
  writeAtomic(file, lines.join('\n') + '\n');
  return { path: rel, line: at, id };
}
