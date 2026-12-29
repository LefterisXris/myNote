import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const CLI = path.resolve(import.meta.dirname, '..', 'tools', 'mynotes.js');
const TODAY = '2026-12-29'; // Τρίτη
const JOURNAL = 'Journal/2026/2026-12.md';

const JOURNAL_LINES = [
  '## 2026-12-28 Δευτέρα',
  '- [x] ❗ Release notes για v2.3 #release ^rel01',
  '- [x] 📅 Standup ομάδας #team ^std01',
  '- [/] Code review PAY-412 @nikos #payments ^rev01',
  '  - σχόλια στο PR',
  '- [w] Περιμένω εκτίμηση από @maria #project-x ⏰2026-12-27 ^wai01',
  '- [ ] ✉️ Απάντηση στον vendor ⏰2027-01-02 ^eml01',
  '- [ ] Task χωρίς label ^nol01',
  '- [x] 📞 Κλήση με @maria για onboarding ^cal01',
  'ελεύθερο κείμενο της ημέρας',
  '',
  '## 2026-12-23 Τετάρτη',
  '- [x] 📅 1-1 με @nikos #team ^one01',
  '',
];

const FILES = {
  [`notebooks/${JOURNAL}`]: JOURNAL_LINES.join('\n'),
  'notebooks/Backlog/Ιδέες/Ιδέες.md': '# Backlog\n[b] Αυτοματοποίηση deploy #devops ^bkl01\n',
  'notebooks/Templates/Γενικά/1-1.md': '## {{date}} 1-1\n[ ] ενέργεια από πρότυπο\n',
  'timelog.jsonl': [
    { id: 'rel01', date: '2026-12-28', minutes: 90, manual: true },
    { id: 'std01', date: '2026-12-28', minutes: 15, manual: true },
    { id: 'rev01', date: '2026-12-28', minutes: 45, manual: true },
    { id: 'one01', date: '2026-12-23', minutes: 30, manual: true },
  ].map((e) => JSON.stringify(e)).join('\n') + '\n',
  'reminders.json': JSON.stringify({
    reminders: [
      { id: 'rem01', text: 'Μηνιαία 1-1 με την ομάδα', unit: 'month', interval: 1, start: '2026-11-15', lastDone: '2026-11-15' },
      { id: 'rem02', text: 'Ετήσια αξιολόγηση', unit: 'year', interval: 1, start: '2026-06-01', lastDone: '2026-06-01' },
    ],
  }),
  'people/maria.md': '---\nname: Μαρία Παππά\nrole: Backend engineer\nteam: Payments\n---\n\nΣημειώσεις\n',
  'people/nikos.md': '---\nname: Νίκος Γεωργίου\nrole: QA\n---\n',
};

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mynotes-cli-'));
  for (const [rel, content] of Object.entries(FILES)) {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  const env = { ...process.env };
  delete env.MYNOTES_DATA;
  const base = (args) => [CLI, ...args, '--data', dir];
  return {
    dir,
    run: (...args) => JSON.parse(execFileSync(process.execPath, base(args), { encoding: 'utf8', env })),
    raw: (...args) => spawnSync(process.execPath, base(args), { encoding: 'utf8', env }),
    read: (rel) => fs.readFileSync(path.join(dir, rel), 'utf8'),
    journal: () => fs.readFileSync(path.join(dir, 'notebooks', JOURNAL), 'utf8').split('\n'),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

function withFixture(fn) {
  return () => {
    const f = fixture();
    try {
      fn(f);
    } finally {
      f.cleanup();
    }
  };
}

const ids = (rows) => rows.map((r) => r.id);
const allIds = (lines) => lines.map((l) => /\^([a-z0-9]{4,12})\s*$/.exec(l)?.[1]).filter(Boolean).sort();

test('cli: agenda πριν και μετά το new-day', withFixture(({ run, journal }) => {
  const before = run('agenda', '--date', TODAY);
  assert.equal(before.today, TODAY);
  assert.equal(before.journalPath, JOURNAL);
  assert.equal(before.todayExists, false);
  assert.deepEqual(before.todayRows, []);
  assert.deepEqual(ids(before.carryOver), ['rev01', 'wai01', 'eml01', 'nol01']);
  assert.deepEqual(ids(before.overdue), ['wai01']);
  assert.deepEqual(ids(before.upcoming), ['eml01']);
  assert.deepEqual(ids(before.waiting), ['wai01']);
  assert.deepEqual(before.priority, []);
  assert.deepEqual(before.meetingsToday, []);
  assert.deepEqual(before.reminders.map((r) => [r.id, r.due, r.state]), [['rem01', '2026-12-15', 'overdue']]);
  assert.equal(before.yesterday.date, '2026-12-28');
  assert.equal(before.yesterday.total, 150);
  assert.deepEqual(before.yesterday.byTask.map((t) => [t.id, t.minutes]), [['rel01', 90], ['rev01', 45], ['std01', 15]]);
  // η ανάγνωση δεν αλλάζει το journal
  assert.deepEqual(journal(), JOURNAL_LINES);

  const day = run('new-day', '--date', TODAY);
  assert.deepEqual(day, { path: JOURNAL, created: true, moved: 4 });
  assert.equal(journal()[0], '## 2026-12-29 Τρίτη');
  assert.deepEqual(run('new-day', '--date', TODAY), { path: JOURNAL, created: false, moved: 0 });

  const after = run('agenda', '--date', TODAY);
  assert.equal(after.todayExists, true);
  assert.deepEqual(ids(after.todayRows), ['rev01', 'wai01', 'eml01', 'nol01']);
  assert.deepEqual(after.carryOver, []);
  assert.deepEqual(after.dueOverdue, []);
  assert.equal(after.todayRows[0].day, TODAY);
  assert.equal(after.yesterday.date, '2026-12-28');
  assert.deepEqual(allIds(journal()), allIds(JOURNAL_LINES));
}));

test('cli: capture προσθέτει task στη σημερινή ημέρα', withFixture(({ run, journal }) => {
  run('new-day', '--date', TODAY);
  const r = run('capture', '📅 Sync με vendor @maria #project-x', '--date', TODAY);
  assert.equal(r.path, JOURNAL);
  assert.match(r.id, /^[a-z0-9]{5}$/);
  assert.equal(journal()[r.line], `[ ] 📅 Sync με vendor @maria #project-x ^${r.id}`);
  const agenda = run('agenda', '--date', TODAY);
  assert.deepEqual(ids(agenda.meetingsToday), [r.id]);
  assert.equal(agenda.todayRows.at(-1).id, r.id);
  assert.deepEqual(agenda.todayRows.at(-1).people, ['maria']);
}));

test('cli: day-report με χρόνους, untimed και unlabeled', withFixture(({ run }) => {
  const r = run('day-report', '--date', '2026-12-28');
  assert.equal(r.exists, true);
  assert.deepEqual(ids(r.byStatus.done), ['rel01', 'std01', 'cal01']);
  assert.deepEqual(ids(r.byStatus.doing), ['rev01']);
  assert.deepEqual(ids(r.byStatus.waiting), ['wai01']);
  assert.deepEqual(ids(r.byStatus.todo), ['eml01', 'nol01']);
  assert.deepEqual(ids(r.priority), ['rel01']);
  assert.equal(r.time.total, 150);
  assert.deepEqual(r.time.byTask.map((t) => [t.id, t.minutes]), [['rel01', 90], ['rev01', 45], ['std01', 15]]);
  assert.deepEqual(r.time.byKind.find((k) => k.key === 'meeting'), { key: 'meeting', minutes: 15 });
  assert.deepEqual(ids(r.untimed), ['cal01']);
  assert.deepEqual(ids(r.unlabeled), ['eml01', 'nol01', 'cal01']);
  assert.deepEqual(r.labels, ['devops', 'payments', 'project-x', 'release', 'team']);

  const empty = run('day-report', '--date', '2026-12-30');
  assert.equal(empty.exists, false);
  assert.equal(empty.time.total, 0);
}));

test('cli: time-report με preset και με from/to', withFixture(({ run, raw }) => {
  const week = run('time-report', '--range', 'week', '--date', TODAY);
  assert.equal(week.from, '2026-12-28');
  assert.equal(week.to, '2027-01-03');
  assert.equal(week.total, 150);
  assert.deepEqual(ids(week.tasks.doneInRange), ['rel01', 'std01', 'cal01']);
  assert.deepEqual(ids(week.tasks.overdue), ['wai01']);
  assert.equal(week.byLabel.find((l) => l.key === 'release').minutes, 90);

  const month = run('time-report', '--from', '2026-12-01', '--to', '2026-12-31', '--date', TODAY);
  assert.equal(month.total, 180);
  assert.equal(month.trackedDays, 2);
  assert.equal(month.tasks.doneInRange.length, 4);

  assert.equal(run('time-report', '--range', 'last-week', '--date', TODAY).total, 30);
  const bad = raw('time-report', '--range', 'decade');
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /--range must be one of/);
}));

test('cli: log-time γράφει στο timelog, άγνωστο id αποτυγχάνει', withFixture(({ run, raw, read }) => {
  const r = run('log-time', 'nol01', '1h30m', '--date', '2026-12-28');
  assert.deepEqual(r, { id: 'nol01', date: '2026-12-28', minutes: 90, text: 'Task χωρίς label', totalMinutes: 90 });
  const last = JSON.parse(read('timelog.jsonl').trim().split('\n').at(-1));
  assert.deepEqual(last, { id: 'nol01', date: '2026-12-28', minutes: 90, manual: true, text: 'Task χωρίς label' });
  assert.equal(run('log-time', 'nol01', '1:30', '--date', '2026-12-28').totalMinutes, 180);
  assert.equal(run('log-time', '^nol01', '45', '--date', '2026-12-28').minutes, 45);
  assert.equal(run('day-report', '--date', '2026-12-28').time.total, 150 + 225);

  const before = read('timelog.jsonl');
  const unknown = raw('log-time', 'zzzz9', '30');
  assert.equal(unknown.status, 1);
  assert.equal(unknown.stdout, '');
  assert.match(unknown.stderr, /^mynotes: Unknown row id "zzzz9"\.\n$/);
  const badDuration = raw('log-time', 'nol01', 'soon');
  assert.equal(badDuration.status, 1);
  assert.match(badDuration.stderr, /Invalid duration/);
  assert.equal(read('timelog.jsonl'), before);
}));

test('cli: set-status, set-priority, set-followup, add-label αλλάζουν μόνο τη γραμμή τους', withFixture(({ run, raw, journal }) => {
  const done = run('set-status', 'rev01', 'done');
  assert.equal(done.status, 'done');
  assert.equal(journal()[3], '- [x] Code review PAY-412 @nikos #payments ^rev01');

  assert.equal(run('set-priority', 'nol01', 'on').priority, true);
  assert.equal(journal()[7], '- [ ] ❗ Task χωρίς label ^nol01');
  assert.equal(run('set-priority', 'nol01', 'off').priority, false);

  assert.equal(run('set-followup', 'wai01', '2027-01-04').followUp, '2027-01-04');
  assert.equal(journal()[5], '- [w] Περιμένω εκτίμηση από @maria #project-x ⏰2027-01-04 ^wai01');
  assert.equal(run('set-followup', 'wai01', 'none').followUp, null);
  assert.equal(journal()[5], '- [w] Περιμένω εκτίμηση από @maria #project-x ^wai01');

  assert.deepEqual(run('add-label', 'nol01', '#admin').labels, ['admin']);
  assert.deepEqual(run('add-label', 'nol01', 'admin').labels, ['admin']);
  assert.equal(journal()[7], '- [ ] Task χωρίς label #admin ^nol01');

  // οι υπόλοιπες γραμμές μένουν ίδιες
  const changed = new Set([3, 5, 7]);
  journal().forEach((line, n) => {
    if (!changed.has(n)) assert.equal(line, JOURNAL_LINES[n]);
  });

  for (const args of [['set-status', 'rev01', 'finished'], ['set-status', 'zzzz9', 'done'], ['set-followup', 'wai01', 'tomorrow'], ['set-followup', 'wai01', '2026-02-31'], ['add-label', 'nol01', 'two words']]) {
    assert.equal(raw(...args).status, 1, args.join(' '));
  }
}));

test('cli: reorder φέρνει γραμμές στην κορυφή της ημέρας μαζί με τις υπο-γραμμές', withFixture(({ run, raw, journal }) => {
  run('new-day', '--date', TODAY);
  const r = run('reorder', 'nol01', 'rev01', '--date', TODAY);
  assert.deepEqual(ids(r.rows), ['nol01', 'rev01', 'wai01', 'eml01']);
  assert.deepEqual(journal().slice(0, 7), [
    '## 2026-12-29 Τρίτη',
    '- [ ] Task χωρίς label ^nol01',
    '- [/] Code review PAY-412 @nikos #payments ^rev01',
    '  - σχόλια στο PR',
    '- [w] Περιμένω εκτίμηση από @maria #project-x ⏰2026-12-27 ^wai01',
    '- [ ] ✉️ Απάντηση στον vendor ⏰2027-01-02 ^eml01',
    '',
  ]);
  assert.equal(journal()[7], '## 2026-12-28 Δευτέρα');
  assert.deepEqual(allIds(journal()), allIds(JOURNAL_LINES));
  // γραμμή άλλης ημέρας δεν μετακινείται
  const other = raw('reorder', 'rel01', '--date', TODAY);
  assert.equal(other.status, 1);
  assert.match(other.stderr, /not in the section/);
}));

test('cli: info, tasks με φίλτρα και add-note στο τέλος της ημέρας', withFixture(({ dir, run, raw, journal }) => {
  const info = run('info', '--date', TODAY);
  assert.equal(info.dataDir, dir);
  assert.equal(info.isoWeek, '2026-W53');
  assert.equal(info.journalPath, JOURNAL);
  assert.deepEqual(info.notebooks.map((n) => n.name), ['Backlog', 'Journal', 'Templates']);
  assert.equal(run('agenda', '--date', TODAY).dataDir, dir);

  assert.deepEqual(ids(run('tasks', '--status', 'backlog')), ['bkl01']);
  assert.deepEqual(ids(run('tasks', '--notebook', 'Backlog')), ['bkl01']);
  assert.deepEqual(ids(run('tasks', '--status', 'open', '--notebook', 'Journal')), ['rev01', 'wai01', 'eml01', 'nol01']);
  assert.equal(run('tasks').length, 9);
  assert.equal(raw('tasks', '--status', 'someday').status, 1);

  const note = run('add-note', '**Wrap-up:** καλή ημέρα', '--date', '2026-12-28');
  assert.equal(note.line, 10);
  const lines = journal();
  assert.deepEqual(lines.slice(9, 13), ['ελεύθερο κείμενο της ημέρας', '**Wrap-up:** καλή ημέρα', '', '## 2026-12-23 Τετάρτη']);
  assert.deepEqual(allIds(lines), allIds(JOURNAL_LINES));
  assert.equal(run('day-report', '--date', '2026-12-28').byStatus.done.length, 3);

  assert.match(raw('add-note', '## Σύνοψη', '--date', '2026-12-28').stderr, /heading would end the day section/);
  assert.match(raw('add-note', '[ ] κρυφό task', '--date', '2026-12-28').stderr, /Use capture/);
  assert.match(raw('add-note', 'κείμενο', '--date', TODAY).stderr, /Run new-day first/);
  assert.deepEqual(journal(), lines);
}));

test('cli: υπενθυμίσεις, από καθυστερημένη σε ολοκληρωμένη και νέα', withFixture(({ run, raw }) => {
  const list = run('reminders', '--date', TODAY);
  assert.deepEqual(list.map((r) => [r.id, r.due, r.days, r.state]), [
    ['rem01', '2026-12-15', -14, 'overdue'],
    ['rem02', '2027-06-01', 154, 'upcoming'],
  ]);
  const done = run('reminder-done', 'rem01', '--date', TODAY);
  assert.equal(done.lastDone, TODAY);
  assert.equal(done.due, '2027-01-15');
  assert.equal(done.state, 'upcoming');
  assert.deepEqual(run('agenda', '--date', TODAY).reminders, []);

  const added = run('reminder-add', 'Έλεγχος αδειών ομάδας', '--every', '2', '--unit', 'week', '--start', '2026-12-29', '--date', TODAY);
  assert.equal(added.interval, 2);
  assert.equal(added.state, 'today');
  assert.equal(run('reminders', '--date', TODAY).length, 3);
  assert.deepEqual(ids(run('agenda', '--date', TODAY).reminders), [added.id]);

  assert.equal(raw('reminder-done', 'nope1').status, 1);
  assert.equal(raw('reminder-add', 'χωρίς μονάδα', '--every', '1').status, 1);
  assert.equal(raw('reminder-add', 'λάθος μονάδα', '--every', '1', '--unit', 'decade').status, 1);
}));

test('cli: people με τελευταία αναφορά, τελευταίο meeting και ανοιχτά', withFixture(({ run }) => {
  const people = run('people');
  const maria = people.find((p) => p.handle === 'maria');
  const nikos = people.find((p) => p.handle === 'nikos');
  assert.equal(maria.name, 'Μαρία Παππά');
  assert.equal(maria.team, 'Payments');
  assert.equal(maria.notes, undefined);
  assert.equal(maria.lastMention, '2026-12-28');
  assert.equal(maria.lastMeeting, '2026-12-28');
  assert.deepEqual(ids(maria.openItems), ['wai01']);
  assert.deepEqual(ids(maria.waitingItems), ['wai01']);
  assert.equal(nikos.lastMention, '2026-12-28');
  assert.equal(nikos.lastMeeting, '2026-12-23');
  assert.deepEqual(ids(nikos.openItems), ['rev01']);
  assert.deepEqual(nikos.waitingItems, []);
  assert.equal(nikos.lastOneOnOne, null);
  assert.deepEqual(nikos.plannedMeetings, []);
}));

test('cli: people, προγραμματισμένο meeting δεν μετράει ως έγινε, σελίδες 1-1', withFixture(({ dir, run }) => {
  const file = path.join(dir, 'notebooks', JOURNAL);
  fs.writeFileSync(file, ['## 2026-12-29 Τρίτη', '- [ ] 📅 1-1 με @nikos ⏰2027-01-08 ^pln01', '', ...JOURNAL_LINES].join('\n'));
  const pages = {
    'Team/1-1/Μαρία Παππά.md': '# 1-1\n\n## 2026-12-10 1-1\n**Πώς πάει:** καλά\n\n## 2026-11-12 1-1\n',
    'Team/1-1/Νίκος.md': '# 1-1 με @nikos\n\n## 2026-12-03 1-1\n[ ] ενέργεια από το 1-1\n',
    'Team/Γενικά/Σημειώσεις.md': '## 2026-12-20 Offsite\n@nikos και @maria\n',
    'Templates/1-1/nikos.md': '## 2026-12-25 1-1\n',
  };
  for (const [rel, content] of Object.entries(pages)) {
    fs.mkdirSync(path.dirname(path.join(dir, 'notebooks', rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, 'notebooks', rel), content);
  }
  const people = run('people');
  const maria = people.find((p) => p.handle === 'maria');
  const nikos = people.find((p) => p.handle === 'nikos');
  assert.equal(nikos.lastMeeting, '2026-12-23');
  assert.deepEqual(ids(nikos.plannedMeetings), ['pln01']);
  assert.equal(nikos.lastMention, '2026-12-29');
  assert.equal(nikos.lastOneOnOne, '2026-12-03');
  assert.equal(maria.lastOneOnOne, '2026-12-10');
  assert.deepEqual(maria.plannedMeetings, []);
}));

test('cli: search, labels, help και τα πρότυπα μένουν εκτός', withFixture(({ run, raw, read }) => {
  const hits = run('search', 'vendor');
  assert.deepEqual(hits.map((h) => [h.type, h.path, h.line]), [['line', JOURNAL, 6]]);
  assert.ok(run('search', 'μαρια').some((h) => h.type === 'person' && h.handle === 'maria'));
  assert.deepEqual(run('labels'), ['devops', 'payments', 'project-x', 'release', 'team']);
  assert.equal(read('notebooks/Templates/Γενικά/1-1.md'), FILES['notebooks/Templates/Γενικά/1-1.md']);

  const help = raw('help');
  assert.equal(help.status, 0);
  for (const name of ['agenda', 'new-day', 'capture', 'day-report', 'time-report', 'log-time', 'set-status', 'reminders', 'reminder-done', 'reminder-add', 'people', 'search', 'labels']) {
    assert.ok(help.stdout.includes(`  ${name}`), name);
  }
  const unknown = raw('frobnicate');
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /Unknown command/);
}));

test('cli: task χωρίς id παίρνει id στην πρώτη εντολή', withFixture(({ dir, run, journal }) => {
  const file = path.join(dir, 'notebooks', JOURNAL);
  fs.writeFileSync(file, ['## 2026-12-29 Τρίτη', '[ ] γραμμένο με το χέρι', '', ...JOURNAL_LINES].join('\n'));
  const agenda = run('agenda', '--date', TODAY);
  assert.equal(agenda.todayRows.length, 1);
  assert.match(agenda.todayRows[0].id, /^[a-z0-9]{5}$/);
  assert.equal(journal()[1], `[ ] γραμμένο με το χέρι ^${agenda.todayRows[0].id}`);
  assert.deepEqual(journal().slice(3), JOURNAL_LINES);
}));

test('cli: φάκελος χωρίς notebooks δίνει καθαρό σφάλμα', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mynotes-cli-empty-'));
  try {
    const r = spawnSync(process.execPath, [CLI, 'agenda', '--data', dir], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /^mynotes: No MyNotes data found in .*missing "notebooks" folder/);
    assert.equal(r.stderr.trim().split('\n').length, 1);
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('cli: set-due και προθεσμίες στην agenda', withFixture(({ run, raw, journal }) => {
  assert.equal(run('set-due', 'eml01', '2026-12-20', '--date', TODAY).due, '2026-12-20');
  assert.equal(run('set-due', 'nol01', '2027-01-02', '--date', TODAY).due, '2027-01-02');
  assert.ok(journal().includes('- [ ] ✉️ Απάντηση στον vendor ⏰2027-01-02 🎯2026-12-20 ^eml01'));
  const agenda = run('agenda', '--date', TODAY);
  assert.deepEqual(ids(agenda.dueOverdue), ['eml01']);
  assert.deepEqual(ids(agenda.dueSoon), ['nol01']);
  assert.equal(run('set-due', 'eml01', 'none', '--date', TODAY).due, null);
  assert.ok(journal().includes('- [ ] ✉️ Απάντηση στον vendor ⏰2027-01-02 ^eml01'));
  assert.equal(raw('set-due', 'eml01', '2026-02-31').status, 1);
}));

test('cli: set-time ορίζει το σύνολο, note και note-add', withFixture(({ run, raw, read }) => {
  assert.equal(run('set-time', 'rev01', '1h').totalMinutes, 60);
  assert.equal(run('set-time', 'rev01', '20').totalMinutes, 20);
  assert.equal(run('set-time', 'nol01', '0').totalMinutes, 0);
  const perDay = {};
  for (const line of read('timelog.jsonl').trim().split('\n')) {
    const e = JSON.parse(line);
    if (e.id === 'rev01') perDay[e.date] = (perDay[e.date] || 0) + e.minutes;
  }
  assert.deepEqual(perDay, { '2026-12-28': 20 });
  assert.equal(raw('set-time', 'rev01', 'πολύ').status, 1);

  assert.equal(run('note', 'rev01').content, '');
  run('note-add', 'rev01', 'πρώτη γραμμή');
  assert.equal(run('note-add', 'rev01', 'δεύτερη').content, 'πρώτη γραμμή\nδεύτερη\n');
  assert.equal(read('notes/rev01.md'), 'πρώτη γραμμή\nδεύτερη\n');
  assert.equal(raw('note-add', 'zzzz9', 'x').status, 1);
}));

test('cli: reminder-update, reminder-remove και person-set', withFixture(({ run, raw, read }) => {
  const updated = run('reminder-update', 'rem01', '--text', 'Μηνιαία 1-1', '--every', '2', '--date', TODAY);
  assert.deepEqual([updated.text, updated.interval, updated.unit], ['Μηνιαία 1-1', 2, 'month']);
  assert.equal(raw('reminder-update', 'rem01').status, 1);
  assert.deepEqual(run('reminder-remove', 'rem02'), { removed: 'rem02' });
  assert.deepEqual(run('reminders', '--date', TODAY).map((r) => r.id), ['rem01']);
  assert.equal(raw('reminder-remove', 'nope').status, 1);

  const created = run('person-set', '@Eleni', '--name', 'Ελένη Δ.', '--role', 'Frontend lead', '--areas', 'Angular');
  assert.deepEqual([created.handle, created.created, created.role], ['eleni', true, 'Frontend lead']);
  const changed = run('person-set', 'maria', '--team', 'Orion');
  assert.deepEqual([changed.created, changed.team, changed.role, changed.name], [false, 'Orion', 'Backend engineer', 'Μαρία Παππά']);
  assert.match(read('people/maria.md'), /Σημειώσεις/);
  assert.equal(raw('person-set', 'maria').status, 1);
}));

test('cli: πίνακες, λίστα, φίλτρο, προσθήκη, αλλαγή, διαγραφή', withFixture(({ dir, run, raw, read }) => {
  const rel = 'Links/Γενικά/Links.table.json';
  const file = path.join(dir, 'notebooks', rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '{\n  "columns": ["Τίτλος","URL","Κατηγορία"],\n  "rows": [\n    ["Πύλη Azure","https://portal.azure.com","azure"]\n  ]\n}\n');
  assert.deepEqual(run('tables'), [{ path: rel, name: 'Links', columns: ['Τίτλος', 'URL', 'Κατηγορία'], rows: 1 }]);
  assert.deepEqual(run('table-add', 'Links', 'Grafana', 'https://grafana.example.com'), { path: rel, row: 1, cells: ['Grafana', 'https://grafana.example.com', ''] });
  assert.deepEqual(run('table', 'links', '--filter', 'πυλη').rows, [{ row: 0, cells: ['Πύλη Azure', 'https://portal.azure.com', 'azure'] }]);
  assert.deepEqual(run('table-set', rel, '1', 'κατηγορια', 'monitoring').cells, ['Grafana', 'https://grafana.example.com', 'monitoring']);
  assert.equal(read(`notebooks/${rel}`), '{\n  "columns": ["Τίτλος","URL","Κατηγορία"],\n  "rows": [\n    ["Πύλη Azure","https://portal.azure.com","azure"],\n    ["Grafana","https://grafana.example.com","monitoring"]\n  ]\n}\n');
  assert.equal(run('table-remove', 'Links', '0').rows, 1);
  assert.equal(run('search', 'grafana').find((r) => r.type === 'table').path, rel);
  for (const bad of [['table', 'Άγνωστος'], ['table-set', 'Links', '9', 'URL', 'x'], ['table-set', 'Links', '0', 'Άλλη', 'x'], ['table-add', 'Links', 'a', 'b', 'c', 'd']]) assert.equal(raw(...bad).status, 1, bad.join(' '));
}));

test('cli: context δίνει ό,τι έγραψε ο χρήστης στο notebook Me, χωρίς τις ερωτήσεις-οδηγούς', withFixture(({ dir, run }) => {
  assert.deepEqual(run('context'), { notebook: 'Me', filled: false, pages: [] });
  const file = path.join(dir, 'notebooks', 'Me', 'Context', '1 Ποιος είμαι.md');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '# Ποιος είμαι\n*Γράψε ελεύθερα.*\n\n## Ρόλος\n*Τι ρόλο έχω;*\nTeam lead 9 engineers στο project Orion.\n');
  fs.writeFileSync(path.join(path.dirname(file), '2 Στόχοι.md'), '# Στόχοι\n\n## Φέτος\n*Τι θέλω να πετύχω;*\n');
  const context = run('context');
  assert.equal(context.filled, true);
  assert.deepEqual(context.pages.map((p) => [p.title, p.filled]), [['1 Ποιος είμαι', true], ['2 Στόχοι', false]]);
  assert.equal(context.pages[0].content, '# Ποιος είμαι\n\n## Ρόλος\nTeam lead 9 engineers στο project Orion.');
}));

test('cli: add-person, set-text κρατούν κατάσταση και id', withFixture(({ run, raw, journal }) => {
  assert.deepEqual(run('add-person', 'nol01', '@Maria').people, ['maria']);
  assert.ok(journal().includes('- [ ] Task χωρίς label @maria ^nol01'));
  assert.equal(raw('add-person', 'nol01', 'agnostos').status, 1);
  const changed = run('set-text', 'rev01', 'Code review PAY-412 με @nikos #payments 🎯2027-01-05');
  assert.deepEqual([changed.status, changed.due, changed.people], ['doing', '2027-01-05', ['nikos']]);
  assert.ok(journal().includes('- [/] Code review PAY-412 με @nikos #payments 🎯2027-01-05 ^rev01'));
  assert.equal(raw('set-text', 'rev01', '[x] άλλο').status, 1);
}));

test('cli: add-day φτιάχνει κενές ημέρες και το new-day φέρνει τα ανοιχτά παρά την κενή ημέρα ανάμεσα', withFixture(({ dir, run, raw, journal, read }) => {
  assert.deepEqual(run('add-day', '2026-12-29'), { path: JOURNAL, created: true });
  assert.deepEqual(run('add-day', '2026-12-30'), { path: JOURNAL, created: true });
  assert.equal(run('add-day', '2026-12-30').created, false);
  assert.deepEqual(journal().slice(0, 5), ['## 2026-12-30 Τετάρτη', '', '## 2026-12-29 Τρίτη', '', '## 2026-12-28 Δευτέρα']);
  // νέος μήνας: δημιουργείται η σελίδα του
  assert.deepEqual(run('add-day', '2027-01-04'), { path: 'Journal/2027/2027-01.md', created: true });
  assert.equal(read('notebooks/Journal/2027/2027-01.md'), '## 2027-01-04 Δευτέρα\n\n');
  assert.equal(raw('add-day', '2027-02-31').status, 1);
  // η 29η είναι κενή: τα ανοιχτά της 28ης φαίνονται ως carry-over για την 30ή και μεταφέρονται
  assert.deepEqual(ids(run('agenda', '--date', '2026-12-30').carryOver), ['rev01', 'wai01', 'eml01', 'nol01']);
  assert.deepEqual(run('new-day', '--date', '2026-12-30'), { path: JOURNAL, created: false, moved: 4 });
  assert.deepEqual(ids(run('agenda', '--date', '2026-12-30').todayRows), ['rev01', 'wai01', 'eml01', 'nol01']);
  assert.ok(fs.existsSync(path.join(dir, 'notebooks', JOURNAL)));
}));

test('cli: set-time με --date, add-note πριν από διαχωριστικά, αναζήτηση σε σημειώσεις γραμμών', withFixture(({ dir, run, read, journal }) => {
  run('set-time', 'rev01', '1h15m', '--date', '2026-12-29');
  const last = JSON.parse(read('timelog.jsonl').trim().split('\n').pop());
  assert.deepEqual([last.id, last.date, last.minutes], ['rev01', '2026-12-29', 30]);

  const file = path.join(dir, 'notebooks', JOURNAL);
  fs.writeFileSync(file, ['## 2026-12-29 Τρίτη', '[ ] κάτι ^som01', '', '---', '---', '---', ...JOURNAL_LINES].join('\n'));
  const note = run('add-note', '**Σύνοψη:** καλή ημέρα', '--date', TODAY);
  assert.equal(note.line, 2);
  assert.deepEqual(journal().slice(0, 4), ['## 2026-12-29 Τρίτη', '[ ] κάτι ^som01', '**Σύνοψη:** καλή ημέρα', '']);

  run('note-add', 'wai01', 'συμφωνήσαμε τριετή διάρκεια');
  const hit = run('search', 'τριετη').find((r) => r.type === 'note');
  assert.deepEqual([hit.id, hit.path, hit.text], ['wai01', JOURNAL, 'συμφωνήσαμε τριετή διάρκεια']);
}));
