import test from 'node:test';
import assert from 'node:assert/strict';
import { mdToDoc, docToMd } from '../shared/markdown.js';
import { parseRow, formatRow, updateRow, extractTokens, parseDuration } from '../shared/rows.js';

const SAMPLE = `## 2026-12-29 Τρίτη
- [ ] ❗ 📅 Sync με vendor @maria #project-x ABC-123 ⏰2027-01-05 ^k3f9a
- [x] Απλό task ^aaaa1
[/] task χωρίς παύλα ^bbbb2
- [w] ✉️ Απάντηση σε **Γιώργο** ^cccc3
  - υπο-σημείο με *πλάγια* και ~~διαγραφή~~
  - [b] nested task ^dddd4

Ελεύθερο κείμενο με [link](https://example.com/a_b) και <mark>highlight</mark> και <span style="color:#c0392b">χρώμα</span>.
Διαδρομή C:\\Users\\me\\notes και snake_case_name και 2 * 3 * 4.
**bold** ***bold-italic*** τέλος, \`code with * and _\`, <u>υπογράμμιση</u>
1. πρώτο
2. δεύτερο
   - μέσα
3. τρίτο
---
\`\`\`powershell
Get-ChildItem -Recurse |
  Where-Object { $_.Length -gt 1MB }
\`\`\`
![](/assets/img-1.png)
<img src="/assets/img-2.png" alt="" width="320">
| a | b |
|---|---|
| 1 | 2 |
`;

test('markdown: σταθερό round trip', () => {
  const once = docToMd(mdToDoc(SAMPLE));
  assert.equal(once, SAMPLE);
  assert.equal(docToMd(mdToDoc(once)), once);
});

test('markdown: δομή εγγράφου', () => {
  const doc = mdToDoc(SAMPLE);
  assert.equal(doc.content[0].type, 'heading');
  const list = doc.content[1];
  assert.equal(list.type, 'bulletList');
  assert.equal(list.content.length, 2);
  const first = list.content[0].content[0];
  assert.deepEqual(first.attrs, { status: 'todo', priority: true, kind: 'meeting', rowId: 'k3f9a' });
  const plain = doc.content[2];
  assert.equal(plain.type, 'paragraph');
  assert.equal(plain.attrs.status, 'doing');
  const waiting = doc.content[3].content[0];
  assert.equal(waiting.content[0].attrs.kind, 'email');
  assert.equal(waiting.content[1].type, 'bulletList');
  assert.equal(waiting.content[1].content[1].content[0].attrs.status, 'backlog');
});

test('markdown: ειδικοί χαρακτήρες από τον editor', () => {
  const texts = ['# όχι heading', '- όχι λίστα', '1. όχι αρίθμηση', '[ ] όχι task', 'a * b ** c', '<mark>όχι</mark>',
    '[x](y) όχι link', '`όχι code`', '\\\\server\\share', '--- ', 'a ~~ b ~~'];
  for (const text of texts) {
    const doc = { type: 'doc', content: [{ type: 'paragraph', attrs: { status: null, priority: false, kind: null, rowId: null }, content: [{ type: 'text', text }] }] };
    const back = mdToDoc(docToMd(doc));
    assert.equal(back.content.length, 1, text);
    assert.equal(back.content[0].type, 'paragraph', text);
    assert.deepEqual(back.content[0].content, [{ type: 'text', text: text.trimEnd() }], text);
  }
});

test('markdown: γειτονικά marks και κενά στις άκρες', () => {
  const B = { type: 'bold' }, I = { type: 'italic' };
  const cases = [
    [{ text: 'a', marks: [B] }, { text: 'b', marks: [B, I] }],
    [{ text: 'a', marks: [B] }, { text: 'b', marks: [I] }],
    [{ text: 'a', marks: [I] }, { text: 'b', marks: [B] }],
    [{ text: 'a', marks: [I] }, { text: 'b', marks: [B, I] }],
    [{ text: 'x' }, { text: 'bi', marks: [B, I] }, { text: 'y' }],
  ];
  for (const c of cases) {
    const content = c.map((n) => ({ type: 'text', ...n }));
    const doc = { type: 'doc', content: [{ type: 'paragraph', attrs: { status: null, priority: false, kind: null, rowId: null }, content }] };
    const md = docToMd(doc);
    assert.deepEqual(mdToDoc(md).content[0].content, content, md);
  }
  const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a ' }, { type: 'text', text: ' bold ', marks: [B] }, { type: 'text', text: 'c' }] }] };
  assert.equal(docToMd(doc), 'a  **bold** c\n');
});

test('rows: parse, format, update', () => {
  const line = '  - [ ] ❗ 📞 Κλήση @maria.p #ops ⏰2027-01-05 ^ab12c';
  const row = parseRow(line);
  assert.equal(row.status, 'todo');
  assert.equal(row.kind, 'call');
  assert.equal(row.priority, true);
  assert.equal(row.id, 'ab12c');
  assert.equal(formatRow(row), line);
  assert.equal(updateRow(line, { status: 'done' }), '  - [x] ❗ 📞 Κλήση @maria.p #ops ⏰2027-01-05 ^ab12c');
  assert.equal(updateRow('σκέτο κείμενο', { status: 'todo', id: 'zz999' }), '[ ] σκέτο κείμενο ^zz999');
  assert.deepEqual(extractTokens(row.text), { people: ['maria.p'], labels: ['ops'], followUp: '2027-01-05', due: null, jira: [] });
  assert.deepEqual(extractTokens('mail a@b.com http://x/#frag PROJ-12').people, []);
  assert.deepEqual(extractTokens('mail a@b.com http://x/#frag PROJ-12').labels, []);
  assert.deepEqual(extractTokens('PROJ-12 ok').jira, ['PROJ-12']);
});

test('rows: διάρκεια', () => {
  assert.equal(parseDuration('90'), 90);
  assert.equal(parseDuration('1h30m'), 90);
  assert.equal(parseDuration('1.5h'), 90);
  assert.equal(parseDuration('1ω 30λ'), 90);
  assert.equal(parseDuration('1:30'), 90);
  assert.equal(parseDuration('abc'), null);
});
