import test from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, weekStart, rangeFor, isoWeek, monthEnd } from '../shared/dates.js';
import { nextDue, reminderState, completionDate, occurrencesBetween, describeRecurrence } from '../shared/reminders.js';
import { timeReport, taskStats, NO_LABEL } from '../shared/report.js';

test('dates: μήνες, εβδομάδες, διαστήματα', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2026-12-15', 1), '2027-01-15');
  assert.equal(weekStart('2026-12-29'), '2026-12-28');
  assert.equal(weekStart('2026-12-27'), '2026-12-21');
  assert.equal(monthEnd('2026-02-10'), '2026-02-28');
  assert.deepEqual(rangeFor('week', '2026-12-29'), { from: '2026-12-28', to: '2027-01-03' });
  assert.deepEqual(rangeFor('last-week', '2026-12-29'), { from: '2026-12-21', to: '2026-12-27' });
  assert.deepEqual(rangeFor('last-month', '2027-01-05'), { from: '2026-12-01', to: '2026-12-31' });
  assert.equal(isoWeek('2026-12-29'), '2026-W53');
  assert.equal(isoWeek('2027-01-04'), '2027-W01');
});

test('reminders: επόμενη ημερομηνία και ολοκλήρωση', () => {
  const monthly = { text: 'x', unit: 'month', interval: 1, start: '2026-10-31', lastDone: null };
  assert.equal(nextDue(monthly), '2026-10-31');
  assert.deepEqual(reminderState(monthly, '2026-12-29'), { due: '2026-10-31', days: -59, state: 'overdue' });
  // ολοκλήρωση με καθυστέρηση: καλύπτει όλες τις χαμένες εμφανίσεις
  const done = { ...monthly, lastDone: completionDate(monthly, '2026-12-29') };
  assert.equal(done.lastDone, '2026-12-29');
  assert.equal(nextDue(done), '2026-12-31');
  // ολοκλήρωση νωρίτερα από την ημερομηνία: καλύπτει την επόμενη εμφάνιση
  const early = { ...done, lastDone: completionDate(done, '2026-12-30') };
  assert.equal(early.lastDone, '2026-12-31');
  assert.equal(nextDue(early), '2027-01-31');
  assert.equal(nextDue({ ...early, lastDone: '2027-01-31' }), '2027-02-28');

  const weekly = { unit: 'week', interval: 2, start: '2026-12-01', lastDone: '2026-12-20' };
  assert.equal(nextDue(weekly), '2026-12-29');
  assert.equal(reminderState(weekly, '2026-12-29').state, 'today');
  assert.deepEqual(occurrencesBetween(weekly, '2026-12-01', '2027-01-15'), ['2026-12-01', '2026-12-15', '2026-12-29', '2027-01-12']);
  assert.deepEqual(occurrencesBetween(weekly, '2026-12-16', '2026-12-28'), []);
  assert.equal(nextDue({ unit: 'day', interval: 3, start: '2026-12-01', lastDone: '2026-12-10' }), '2026-12-13');
  assert.equal(nextDue({ unit: 'year', interval: 1, start: '2024-02-29', lastDone: '2026-03-01' }), '2027-02-28');
  assert.equal(describeRecurrence(weekly), 'κάθε 2 εβδομάδες');
  assert.equal(describeRecurrence(monthly), 'κάθε μήνα');
});

test('report: χρόνος και tasks', () => {
  const rows = [
    { id: 'a', text: 'Task A', status: 'done', kind: null, labels: ['x'], people: ['maria'], day: '2026-12-29', priority: false, followUp: null },
    { id: 'b', text: 'Meeting B', status: 'todo', kind: 'meeting', labels: ['x', 'y'], people: [], day: '2026-12-29', priority: true, followUp: '2026-12-20' },
    { id: 'c', text: 'Waiting C', status: 'waiting', kind: null, labels: [], people: ['nikos'], day: null, priority: false, followUp: '2027-01-02' },
  ];
  const entries = [
    { id: 'a', date: '2026-12-28', minutes: 30 },
    { id: 'a', date: '2026-12-29', minutes: 60 },
    { id: 'b', date: '2026-12-29', minutes: 45 },
    { id: 'gone', date: '2026-12-29', minutes: 15, text: 'Παλιό' },
    { id: 'a', date: '2026-11-01', minutes: 999 },
  ];
  const r = timeReport({ entries, rows, from: '2026-12-28', to: '2027-01-03' });
  assert.equal(r.total, 150);
  assert.equal(r.days.length, 7);
  assert.deepEqual(r.days[1], { date: '2026-12-29', minutes: 120, byKind: { task: 75, meeting: 45, call: 0, email: 0 } });
  assert.equal(r.trackedDays, 2);
  assert.equal(r.averagePerTrackedDay, 75);
  assert.deepEqual(r.byKind.slice(0, 2), [{ key: 'task', minutes: 105 }, { key: 'meeting', minutes: 45 }]);
  assert.deepEqual(r.byLabel, [{ key: 'x', minutes: 135 }, { key: 'y', minutes: 45 }, { key: NO_LABEL, minutes: 15 }]);
  assert.deepEqual(r.byTask.map((t) => [t.id, t.minutes, t.text]), [['a', 90, 'Task A'], ['b', 45, 'Meeting B'], ['gone', 15, 'Παλιό']]);

  const s = taskStats({ rows, today: '2026-12-29', from: '2026-12-28', to: '2027-01-03' });
  assert.equal(s.open, 2);
  assert.deepEqual(s.overdue.map((x) => x.id), ['b']);
  assert.deepEqual(s.upcoming.map((x) => x.id), ['c']);
  assert.deepEqual(s.waiting.map((x) => x.id), ['c']);
  assert.deepEqual(s.doneInRange.map((x) => x.id), ['a']);
  assert.deepEqual(s.priority.map((x) => x.id), ['b']);
});

import { parseTable, serializeTable, parsePasted, isUrl } from '../shared/table.js';

test('table: ανάγνωση, εγγραφή, επικόλληση', () => {
  const table = parseTable('{"columns":["Α","Β"],"rows":[["1"],["2","x","extra"]]}');
  assert.deepEqual(table, { columns: ['Α', 'Β', 'Στήλη 3'], rows: [['1', '', ''], ['2', 'x', 'extra']] });
  const text = serializeTable(table);
  assert.equal(text, '{\n  "columns": ["Α","Β","Στήλη 3"],\n  "rows": [\n    ["1","",""],\n    ["2","x","extra"]\n  ]\n}\n');
  assert.deepEqual(parseTable(text), table);
  assert.deepEqual(parseTable('χαλασμένο').rows, []);
  assert.equal(serializeTable({ columns: ['Α'], rows: [] }), '{\n  "columns": ["Α"],\n  "rows": []\n}\n');
  assert.ok(isUrl('https://example.com/a?b=1') && !isUrl('όχι url'));
  assert.deepEqual(parsePasted('Jira\thttps://jira.example.com\tproject\r\n\nhttps://only.example.com\n', ['Τίτλος', 'URL', 'Κατηγορία']), [
    ['Jira', 'https://jira.example.com', 'project'],
    ['', 'https://only.example.com'],
  ]);
});
