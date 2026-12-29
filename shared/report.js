// Συγκεντρωτικά στοιχεία χρόνου και tasks. Κοινό στο dashboard και στο εργαλείο γραμμής εντολών.

import { addDays, eachDay } from './dates.js';

export const KIND_KEYS = ['task', 'meeting', 'call', 'email'];
export const NO_LABEL = '(χωρίς label)';
const OPEN = new Set(['backlog', 'todo', 'doing', 'waiting']);

const sorted = (map) =>
  [...map.entries()].map(([key, minutes]) => ({ key, minutes })).sort((a, b) => b.minutes - a.minutes);

/**
 * entries: γραμμές του timelog ({ id, date, minutes, text? }).
 * rows: όλες οι γραμμές του index που έχουν id.
 */
export function timeReport({ entries, rows, from, to }) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const days = new Map(eachDay(from, to).map((d) => [d, { date: d, minutes: 0, byKind: Object.fromEntries(KIND_KEYS.map((k) => [k, 0])) }]));
  const byKind = new Map(KIND_KEYS.map((k) => [k, 0]));
  const byLabel = new Map();
  const byPerson = new Map();
  const tasks = new Map();
  let total = 0;

  for (const e of entries) {
    if (!e.date || e.date < from || e.date > to || !Number.isFinite(e.minutes)) continue;
    const row = byId.get(e.id);
    const kind = row?.kind || 'task';
    total += e.minutes;
    const day = days.get(e.date);
    day.minutes += e.minutes;
    day.byKind[kind] += e.minutes;
    byKind.set(kind, byKind.get(kind) + e.minutes);
    const labels = row?.labels?.length ? row.labels : [NO_LABEL];
    for (const l of labels) byLabel.set(l, (byLabel.get(l) || 0) + e.minutes);
    for (const p of row?.people || []) byPerson.set(p, (byPerson.get(p) || 0) + e.minutes);
    const task = tasks.get(e.id) || {
      id: e.id,
      text: row?.text || e.text || `(διαγραμμένη γραμμή ${e.id})`,
      minutes: 0,
      kind,
      status: row?.status || null,
      labels: row?.labels || [],
      path: row?.path || null,
      line: row?.line ?? null,
    };
    task.minutes += e.minutes;
    tasks.set(e.id, task);
  }

  const dayList = [...days.values()];
  const tracked = dayList.filter((d) => d.minutes > 0).length;
  return {
    from,
    to,
    total,
    trackedDays: tracked,
    averagePerTrackedDay: tracked ? Math.round(total / tracked) : 0,
    days: dayList,
    byKind: sorted(byKind),
    byLabel: sorted(byLabel),
    byPerson: sorted(byPerson),
    byTask: [...tasks.values()].sort((a, b) => b.minutes - a.minutes),
  };
}

/** rows: οι γραμμές-tasks του index. */
export function taskStats({ rows, today, from, to }) {
  const open = rows.filter((r) => OPEN.has(r.status));
  const byDue = (a, b) => a.followUp.localeCompare(b.followUp);
  const soon = addDays(today, 7);
  return {
    open: open.length,
    byStatus: Object.fromEntries(['backlog', 'todo', 'doing', 'waiting', 'done'].map((s) => [s, rows.filter((r) => r.status === s).length])),
    // τα ολοκληρωμένα μένουν στην ημέρα του journal όπου έκλεισαν
    doneInRange: rows.filter((r) => r.status === 'done' && r.day && r.day >= from && r.day <= to),
    overdue: open.filter((r) => r.followUp && r.followUp < today).sort(byDue),
    upcoming: open.filter((r) => r.followUp && r.followUp >= today && r.followUp <= soon).sort(byDue),
    waiting: open.filter((r) => r.status === 'waiting'),
    priority: open.filter((r) => r.priority && r.status !== 'backlog'),
    // προθεσμίες (🎯), ξεχωριστά από τα follow-ups (⏰)
    dueOverdue: open.filter((r) => r.due && r.due < today).sort((a, b) => a.due.localeCompare(b.due)),
    dueSoon: open.filter((r) => r.due && r.due >= today && r.due <= soon).sort((a, b) => a.due.localeCompare(b.due)),
  };
}
