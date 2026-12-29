import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { ensureDay, capture, journalPath } from '../server/journal.js';

function tempApp() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mynotes-'));
  const app = createApp({ dataDir, distDir: path.join(dataDir, 'dist') });
  return { app, dataDir, read: (rel) => fs.readFileSync(path.join(dataDir, 'notebooks', rel), 'utf8') };
}

async function withServer(fn) {
  const t = tempApp();
  await new Promise((r) => t.app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${t.app.server.address().port}`;
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json() };
  };
  try {
    await fn({ ...t, call });
  } finally {
    await t.app.close();
    fs.rmSync(t.dataDir, { recursive: true, force: true });
  }
}

test('journal: νέα ημέρα μεταφέρει τα ανοιχτά tasks στην κορυφή', async () => {
  const { app, dataDir, read } = tempApp();
  try {
    const rel = journalPath('2026-12-29');
    fs.mkdirSync(path.dirname(app.store.pageFile(rel)), { recursive: true });
    fs.writeFileSync(app.store.pageFile(rel), [
      '## 2026-12-29 Τρίτη',
      '- [x] έγινε ^aaaa1',
      '- [ ] ανοιχτό ^bbbb2',
      '  - υπο-σημείωση',
      '  - [x] υπο-task που έγινε ^cccc3',
      'ελεύθερο κείμενο',
      '  - [/] nested σε εξέλιξη ^dddd4',
      '- [w] περιμένω ^eeee5',
      '',
      '## 2026-12-28 Δευτέρα',
      '- [ ] παλιό που έμεινε ^ffff6',
      '',
    ].join('\n'));
    const r = ensureDay(app.store, '2026-12-30');
    assert.equal(r.created, true);
    // μεταφέρονται και όσα είχαν μείνει ανοιχτά σε παλαιότερη ημέρα
    assert.equal(r.moved, 4);
    assert.equal(read(rel), [
      '## 2026-12-30 Τετάρτη',
      '- [ ] ανοιχτό ^bbbb2',
      '  - υπο-σημείωση',
      '  - [x] υπο-task που έγινε ^cccc3',
      '- [/] nested σε εξέλιξη ^dddd4',
      '- [w] περιμένω ^eeee5',
      '- [ ] παλιό που έμεινε ^ffff6',
      '',
      '## 2026-12-29 Τρίτη',
      '- [x] έγινε ^aaaa1',
      'ελεύθερο κείμενο',
      '',
      '## 2026-12-28 Δευτέρα',
      '',
    ].join('\n'));
    assert.equal(ensureDay(app.store, '2026-12-30').created, false);

    // αλλαγή μήνα και έτους: νέα σελίδα, τα ανοιχτά έρχονται από τον προηγούμενο μήνα
    const jan = ensureDay(app.store, '2027-01-02');
    assert.equal(jan.path, 'Journal/2027/2027-01.md');
    assert.equal(jan.moved, 4);
    assert.match(read(jan.path), /^## 2027-01-02 Σάββατο\n- \[ \] ανοιχτό \^bbbb2\n/);
    assert.equal(read(rel).split('\n').slice(0, 2).join('|'), '## 2026-12-30 Τετάρτη|');

    // ημέρες που φτιάχτηκαν από πριν: η σημερινή υπάρχει ήδη, τα ανοιχτά μπαίνουν στο τέλος της πριν από τα διαχωριστικά
    const feb = journalPath('2027-02-02');
    fs.mkdirSync(path.dirname(app.store.pageFile(feb)), { recursive: true });
    fs.writeFileSync(app.store.pageFile(feb), ['## 2027-02-03 Τετάρτη', '', '## 2027-02-02 Τρίτη', 'σημείωση', '', '---', '---', '---', '## 2027-02-01 Δευτέρα', '[ ] από χθες ^gggg7', '[x] έγινε ^hhhh8', ''].join('\n'));
    const pre = ensureDay(app.store, '2027-02-02');
    assert.deepEqual([pre.created, pre.moved], [false, 1]);
    assert.equal(read(feb), ['## 2027-02-03 Τετάρτη', '', '## 2027-02-02 Τρίτη', 'σημείωση', '[ ] από χθες ^gggg7', '', '---', '---', '---', '## 2027-02-01 Δευτέρα', '[x] έγινε ^hhhh8', ''].join('\n'));
    assert.deepEqual(ensureDay(app.store, '2027-02-02'), { path: feb, created: false, moved: 0 });
    // κενή ημέρα ανάμεσα (φτιαγμένη από πριν και χωρίς δουλειά): τα ανοιχτά της προ-προηγούμενης μεταφέρονται κανονικά
    fs.writeFileSync(app.store.pageFile(feb), ['## 2027-02-04 Πέμπτη', '', '## 2027-02-03 Τετάρτη', '', '## 2027-02-02 Τρίτη', '[ ] έμεινε από Τρίτη ^iiii9', ''].join('\n'));
    assert.deepEqual(ensureDay(app.store, '2027-02-04'), { path: feb, created: false, moved: 1 });
    assert.equal(read(feb), ['## 2027-02-04 Πέμπτη', '[ ] έμεινε από Τρίτη ^iiii9', '', '## 2027-02-03 Τετάρτη', '', '## 2027-02-02 Τρίτη', ''].join('\n'));
    // νέα ημέρα ανάμεσα σε μελλοντικές και παλιές: μπαίνει πάνω από την αμέσως παλαιότερη
    fs.writeFileSync(app.store.pageFile(feb), ['## 2027-02-05 Παρασκευή', '', '## 2027-02-01 Δευτέρα', '[x] έγινε ^hhhh8', ''].join('\n'));
    ensureDay(app.store, '2027-02-03');
    assert.equal(read(feb), ['## 2027-02-05 Παρασκευή', '', '## 2027-02-03 Τετάρτη', '', '## 2027-02-01 Δευτέρα', '[x] έγινε ^hhhh8', ''].join('\n'));
    fs.rmSync(app.store.pageFile(feb));

    const c = capture(app.store, 'Απάντηση στον Νίκο', '2027-01-02');
    const lines = read(jan.path).split('\n');
    assert.match(lines[c.line], /^\[ \] Απάντηση στον Νίκο \^[a-z0-9]{5}$/);
    assert.equal(c.line, 7);
  } finally {
    await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('api: σελίδες, tasks, αναζήτηση, χρόνος, επαφές', async () => {
  await withServer(async ({ call, read }) => {
    const tree = (await call('GET', '/api/tree')).body;
    assert.deepEqual(tree.map((n) => n.name), ['Backlog', 'Journal', 'Links', 'Me', 'Responsibilities', 'Team', 'Templates', 'Tools']);

    await call('POST', '/api/fs/create', { kind: 'notebook', parent: '', name: 'Δοκιμή' });
    await call('POST', '/api/fs/create', { kind: 'tab', parent: 'Δοκιμή', name: 'Tab' });
    const page = (await call('POST', '/api/fs/create', { kind: 'page', parent: 'Δοκιμή/Tab', name: 'Σελίδα: 1?' })).body;
    assert.equal(page.path, 'Δοκιμή/Tab/Σελίδα 1.md');

    // σειρά των tabs: ορίζεται με το χέρι, ακολουθεί τη μετονομασία, μπαίνει στο backup
    const tabNames = async () => (await call('GET', '/api/tree')).body.find((n) => n.name === 'Δοκιμή').tabs.map((x) => x.name);
    await call('POST', '/api/fs/create', { kind: 'tab', parent: 'Δοκιμή', name: 'Άλφα' });
    await call('POST', '/api/fs/create', { kind: 'tab', parent: 'Δοκιμή', name: 'Ωμέγα' });
    assert.deepEqual(await tabNames(), ['Άλφα', 'Ωμέγα', 'Tab']);
    await call('POST', '/api/fs/order', { parent: 'Δοκιμή', order: ['Ωμέγα', 'Tab', 'Άλφα', 'ανύπαρκτο'] });
    assert.deepEqual(await tabNames(), ['Ωμέγα', 'Tab', 'Άλφα']);
    await call('POST', '/api/fs/rename', { path: 'Δοκιμή/Ωμέγα', name: 'Πρώτο' });
    await call('POST', '/api/fs/create', { kind: 'tab', parent: 'Δοκιμή', name: 'Βήτα' });
    assert.deepEqual(await tabNames(), ['Πρώτο', 'Tab', 'Άλφα', 'Βήτα']);
    assert.ok((await call('GET', '/api/export')).body.files.some((f) => f.path === 'notebooks/Δοκιμή/_order.json'));
    assert.equal((await call('POST', '/api/fs/order', { parent: '../x', order: [] })).status, 400);
    // σειρά των notebooks: ίδιος μηχανισμός, με κενό parent
    const nbNames = async () => (await call('GET', '/api/tree')).body.map((n) => n.name);
    const nbBefore = await nbNames();
    await call('POST', '/api/fs/order', { parent: '', order: ['Tools', 'Journal'] });
    assert.deepEqual(await nbNames(), ['Tools', 'Journal', ...nbBefore.filter((n) => n !== 'Tools' && n !== 'Journal')]);
    await call('POST', '/api/fs/rename', { path: 'Tools', name: 'Εργαλεία' });
    assert.deepEqual((await nbNames()).slice(0, 2), ['Εργαλεία', 'Journal']);
    assert.ok((await call('GET', '/api/export')).body.files.some((f) => f.path === 'notebooks/_order.json'));
    await call('POST', '/api/fs/rename', { path: 'Εργαλεία', name: 'Tools' });
    await call('POST', '/api/fs/order', { parent: '', order: [] });
    assert.deepEqual(await nbNames(), nbBefore);

    const loaded = (await call('GET', `/api/page?path=${encodeURIComponent(page.path)}`)).body;
    const saved = await call('PUT', '/api/page', {
      path: page.path,
      baseVersion: loaded.version,
      content: '- [ ] Μίλα με @maria για Άδειες #hr ⏰2027-01-05\n- [x] έγινε ^done1\nσκέτο\n',
    });
    assert.equal(saved.status, 200);
    // ο server έδωσε id στο task που δεν είχε
    assert.match(read(page.path), /^- \[ \] Μίλα με @maria για Άδειες #hr ⏰2027-01-05 \^[a-z0-9]{5}\n/);

    const stale = await call('PUT', '/api/page', { path: page.path, baseVersion: loaded.version, content: 'x\n' });
    assert.equal(stale.status, 409);

    const { rows, labels } = (await call('GET', '/api/rows')).body;
    const row = rows.find((r) => r.text.startsWith('Μίλα'));
    assert.deepEqual([row.status, row.people, row.labels, row.followUp], ['todo', ['maria'], ['hr'], '2027-01-05']);
    assert.ok(labels.includes('hr'));

    const moved = await call('POST', '/api/rows/update', { id: row.id, status: 'waiting' });
    assert.equal(moved.body.status, 'waiting');
    assert.match(read(page.path), /^- \[w\] Μίλα/);

    // αναζήτηση χωρίς τόνους
    const found = (await call('GET', `/api/search?q=${encodeURIComponent('αδειες maria')}`)).body;
    assert.equal(found.filter((r) => r.type === 'line').length, 1);

    await call('POST', '/api/time/add', { id: row.id, minutes: 45 });
    await call('POST', '/api/time/start', { id: row.id });
    const time = (await call('POST', '/api/time/stop')).body;
    assert.equal(time.active, null);
    assert.equal(time.totals[row.id], 46);

    // ορισμός συνόλου: γράφεις το νέο σύνολο, όχι τη διαφορά
    const perDay = async () => {
      const sums = {};
      for (const e of (await call('GET', '/api/timelog')).body.entries.filter((x) => x.id === 'done1')) sums[e.date] = (sums[e.date] || 0) + e.minutes;
      return sums;
    };
    await call('POST', '/api/time/add', { id: 'done1', minutes: 5 });
    assert.equal((await call('POST', '/api/time/set', { id: 'done1', minutes: 10 })).body.totals.done1, 10);
    assert.equal((await call('POST', '/api/time/set', { id: 'done1', minutes: 10 })).body.totals.done1, 10);
    assert.equal((await call('POST', '/api/time/set', { id: 'done1', minutes: 4 })).body.totals.done1, 4);
    assert.ok(Object.values(await perDay()).every((m) => m >= 0));
    assert.equal((await call('POST', '/api/time/set', { id: 'done1', minutes: 0 })).body.totals.done1, 0);
    assert.equal((await call('POST', '/api/time/set', { id: 'done1', minutes: -3 })).status, 400);

    const created = await call('POST', '/api/person', { handle: 'maria', name: 'Μαρία Π.', areas: 'Azure, Άδειες' });
    assert.equal(created.status, 200);
    assert.equal((await call('POST', '/api/person', { handle: 'maria' })).status, 409);
    const person = (await call('GET', '/api/person?handle=maria')).body;
    assert.equal(person.name, 'Μαρία Π.');
    assert.equal(person.mentions.length, 1);
    const byTopic = (await call('GET', `/api/search?q=azure`)).body;
    assert.equal(byTopic.find((r) => r.type === 'person').handle, 'maria');

    await call('PUT', '/api/note', { id: row.id, content: 'σημειώσεις\n' });
    assert.deepEqual((await call('GET', '/api/notes')).body, [row.id]);

    // export, αλλαγή, import: τα δεδομένα επιστρέφουν όπως ήταν
    const backup = (await call('GET', '/api/export')).body;
    assert.equal(backup.app, 'mynotes');
    for (const p of [`notebooks/${page.path}`, 'people/maria.md', `notes/${row.id}.md`, 'timelog.jsonl']) {
      assert.ok(backup.files.some((f) => f.path === p), p);
    }
    const before = read(page.path);
    await call('PUT', '/api/page', { path: page.path, content: 'άλλο περιεχόμενο\n', force: true });
    await call('POST', '/api/person/delete', { handle: 'maria' });
    const imported = await call('POST', '/api/import', backup);
    assert.equal(imported.status, 200);
    assert.equal(read(page.path), before);
    assert.equal((await call('GET', '/api/person?handle=maria')).body.name, 'Μαρία Π.');
    assert.equal((await call('GET', '/api/time')).body.totals[row.id], 46);
    assert.equal((await call('POST', '/api/import', { app: 'mynotes', files: [{ path: '../evil.md', encoding: 'utf8', content: 'x' }] })).status, 400);
    assert.equal((await call('POST', '/api/import', { app: 'other', files: [] })).status, 400);

    assert.equal((await call('GET', '/api/page?path=' + encodeURIComponent('../../x.md'))).status, 400);
    await call('POST', '/api/fs/delete', { path: 'Δοκιμή' });
    assert.ok(!(await call('GET', '/api/tree')).body.some((n) => n.name === 'Δοκιμή'));
  });
});

test('api: υπενθυμίσεις, πρότυπα, χρόνος με κείμενο', async () => {
  await withServer(async ({ call, read, dataDir }) => {
    // τα πρότυπα υπάρχουν ως notebook και τα checkbox τους δεν είναι tasks
    const tree = (await call('GET', '/api/tree')).body;
    assert.deepEqual(tree.find((n) => n.name === 'Templates').tabs[0].pages.map((p) => p.name), ['1-1', 'Meeting notes', 'Weekly review']);
    assert.ok(!(await call('GET', '/api/rows')).body.rows.some((r) => r.path.startsWith('Templates/')));
    assert.ok(!read('Templates/Γενικά/1-1.md').includes('^'));

    const bad = await call('POST', '/api/reminders', { text: '', unit: 'month' });
    assert.equal(bad.status, 400);
    const rem = (await call('POST', '/api/reminders', { text: 'Έλεγχος αδειών', unit: 'month', interval: 1, start: '2026-01-15' })).body;
    assert.equal(rem.lastDone, null);
    const edited = (await call('PUT', '/api/reminders', { id: rem.id, interval: 2 })).body;
    assert.equal(edited.interval, 2);
    assert.equal(edited.text, 'Έλεγχος αδειών');
    const done = (await call('POST', '/api/reminders/done', { id: rem.id, toJournal: true })).body;
    assert.ok(done.lastDone >= '2026-12-29');
    const rows = (await call('GET', '/api/rows')).body.rows;
    const captured = rows.find((r) => r.text.startsWith('Έλεγχος αδειών'));
    assert.equal(captured.status, 'todo');
    assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir, 'reminders.json'), 'utf8')).reminders.length, 1);

    await call('POST', '/api/time/add', { id: captured.id, minutes: 20 });
    const entries = (await call('GET', '/api/timelog')).body.entries;
    assert.equal(entries.length, 1);
    assert.equal(entries[0].minutes, 20);
    assert.match(entries[0].text, /^Έλεγχος αδειών/);

    assert.ok((await call('GET', '/api/export')).body.files.some((f) => f.path === 'reminders.json'));
    await call('POST', '/api/reminders/delete', { id: rem.id });
    assert.deepEqual((await call('GET', '/api/reminders')).body, []);
  });
});

test('api: πίνακες και notebook Me', async () => {
  await withServer(async ({ call, read }) => {
    const tree = (await call('GET', '/api/tree')).body;
    const links = tree.find((n) => n.name === 'Links').tabs[0].pages;
    assert.deepEqual(links.map((p) => [p.name, p.type, p.path]), [['Links', 'table', 'Links/Γενικά/Links.table.json']]);
    assert.deepEqual(tree.find((n) => n.name === 'Me').tabs[0].pages.map((p) => p.name), ['1 Ποιος είμαι', '2 Στόχοι', '3 Project', '4 Τρόπος δουλειάς']);
    // οι ερωτήσεις-οδηγοί δεν είναι tasks
    assert.ok(!(await call('GET', '/api/rows')).body.rows.some((r) => r.path.startsWith('Me/')));

    const created = (await call('POST', '/api/fs/create', { kind: 'page', parent: 'Links/Γενικά', name: 'Εργαλεία', type: 'table' })).body;
    assert.equal(created.path, 'Links/Γενικά/Εργαλεία.table.json');
    const loaded = (await call('GET', '/api/page?path=' + encodeURIComponent(created.path))).body;
    assert.deepEqual(JSON.parse(loaded.content), { columns: ['Τίτλος', 'URL', 'Κατηγορία', 'Σημειώσεις'], rows: [] });
    const content = '{\n  "columns": ["Τίτλος","URL"],\n  "rows": [\n    ["Πύλη Azure","https://portal.azure.com"],\n    ["Grafana","https://grafana.example.com"]\n  ]\n}\n';
    assert.equal((await call('PUT', '/api/page', { path: created.path, content, baseVersion: loaded.version })).status, 200);
    assert.equal(read(created.path), content);

    // η αναζήτηση βρίσκει γραμμές πινάκων, χωρίς τόνους
    const hits = (await call('GET', '/api/search?q=' + encodeURIComponent('πυλη'))).body;
    assert.deepEqual(hits.filter((h) => h.type === 'table').map((h) => [h.path, h.row, h.text]), [[created.path, 0, 'Πύλη Azure']]);

    const renamed = (await call('POST', '/api/fs/rename', { path: created.path, name: 'Tools' })).body;
    assert.equal(renamed.path, 'Links/Γενικά/Tools.table.json');
    assert.equal((await call('GET', '/api/search?q=grafana')).body.find((h) => h.type === 'table').path, renamed.path);
  });
});
