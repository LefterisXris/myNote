// Πρόσβαση στα αρχεία του φακέλου δεδομένων.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

import { TABLE_EXT, emptyTable, serializeTable } from '../shared/table.js';

/** Τα είδη σελίδας: κείμενο (.md) και πίνακας (.table.json). */
const PAGE_EXTS = [TABLE_EXT, '.md'];
export const pageExt = (rel) => PAGE_EXTS.find((e) => String(rel).endsWith(e)) || null;

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function version(content) {
  return crypto.createHash('sha1').update(content).digest('hex').slice(0, 12);
}

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

export function sanitizeName(name) {
  const clean = String(name ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  if (!clean || RESERVED.test(clean)) throw new HttpError(400, 'Μη έγκυρο όνομα');
  return clean.slice(0, 120);
}

export function safeJoin(base, rel) {
  const full = path.resolve(base, rel);
  if (full !== base && !full.startsWith(base + path.sep)) throw new HttpError(400, 'Μη έγκυρη διαδρομή');
  return full;
}

export function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

export function writeAtomic(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, content);
  for (let attempt = 0; ; attempt++) {
    try {
      fs.renameSync(tmp, file);
      return;
    } catch (err) {
      if (attempt >= 4) {
        // π.χ. το αρχείο είναι προσωρινά κλειδωμένο από άλλο πρόγραμμα
        fs.writeFileSync(file, content);
        fs.rmSync(tmp, { force: true });
        return;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40);
    }
  }
}

const collator = new Intl.Collator('el', { numeric: true, sensitivity: 'base' });

function listDir(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !e.name.startsWith('.'));
  } catch {
    return [];
  }
}

export function createStore(root) {
  const dirs = {
    root,
    notebooks: path.join(root, 'notebooks'),
    assets: path.join(root, 'assets'),
    notes: path.join(root, 'notes'),
    people: path.join(root, 'people'),
    trash: path.join(root, '.trash'),
  };
  for (const d of [dirs.notebooks, dirs.assets, dirs.notes, dirs.people]) fs.mkdirSync(d, { recursive: true });

  const pageFile = (rel) => {
    if (!rel || !pageExt(rel)) throw new HttpError(400, 'Μη έγκυρη σελίδα');
    return safeJoin(dirs.notebooks, rel);
  };

  const orderFile = (dir) => path.join(dir, '_order.json');
  function readOrder(dir) {
    try {
      const list = JSON.parse(readText(orderFile(dir)) ?? '[]');
      return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }
  /** Πρώτα όσα έχουν οριστεί με το χέρι, μετά τα υπόλοιπα με την προεπιλεγμένη σειρά. */
  function ordered(dir, names) {
    const order = readOrder(dir);
    if (!order.length) return names;
    const rank = (n) => (order.includes(n) ? order.indexOf(n) : order.length + names.indexOf(n));
    return [...names].sort((a, b) => rank(a) - rank(b));
  }

  /** Ορίζει τη σειρά των tabs ενός notebook, ή των ίδιων των notebooks όταν το notebook είναι κενό. */
  function setOrder(notebook, order) {
    const name = String(notebook || '');
    const dir = name ? safeJoin(dirs.notebooks, name) : dirs.notebooks;
    if (name.includes('/') || name.includes('\\') || !fs.existsSync(dir)) throw new HttpError(400, 'Μη έγκυρο notebook');
    if (!Array.isArray(order)) throw new HttpError(400, 'Μη έγκυρη σειρά');
    const existing = new Set(listDir(dir).filter((e) => e.isDirectory()).map((e) => e.name));
    writeAtomic(orderFile(dir), JSON.stringify(order.filter((n) => existing.has(n)), null, 2) + '\n');
    return { ok: true };
  }

  function tree() {
    const sorted = (entries, desc) => {
      const names = entries.map((e) => e.name).sort(collator.compare);
      return desc ? names.reverse() : names;
    };
    return ordered(dirs.notebooks, sorted(listDir(dirs.notebooks).filter((e) => e.isDirectory()))).map((nb) => {
      const desc = nb === 'Journal';
      const nbDir = path.join(dirs.notebooks, nb);
      return {
        name: nb,
        tabs: ordered(nbDir, sorted(listDir(nbDir).filter((e) => e.isDirectory()), desc)).map((tab) => ({
          name: tab,
          pages: sorted(listDir(path.join(nbDir, tab)).filter((e) => e.isFile() && pageExt(e.name)), desc).map((file) => {
            const ext = pageExt(file);
            return { name: file.slice(0, -ext.length), path: `${nb}/${tab}/${file}`, type: ext === TABLE_EXT ? 'table' : 'page' };
          }),
        })),
      };
    });
  }

  const pathsOfType = (type) => tree().flatMap((nb) => nb.tabs.flatMap((t) => t.pages.filter((p) => p.type === type).map((p) => p.path)));
  const allPagePaths = () => pathsOfType('page');
  const tablePaths = () => pathsOfType('table');

  function readPage(rel) {
    const content = readText(pageFile(rel));
    if (content === null) throw new HttpError(404, 'Η σελίδα δεν βρέθηκε');
    return { path: rel, content, version: version(content) };
  }

  function writePage(rel, content, baseVersion) {
    const file = pageFile(rel);
    const current = readText(file);
    if (baseVersion !== undefined && baseVersion !== null && current !== null && version(current) !== baseVersion) {
      throw new HttpError(409, 'Η σελίδα άλλαξε στον δίσκο');
    }
    if (current !== content) writeAtomic(file, content);
    return { path: rel, version: version(content) };
  }

  /** kind: notebook | tab | page. parent: '' | 'Notebook' | 'Notebook/Tab'. */
  function create(kind, parent, name, type) {
    const clean = sanitizeName(name);
    const depth = parent ? parent.split('/').length : 0;
    const expected = { notebook: 0, tab: 1, page: 2 }[kind];
    if (expected === undefined || depth !== expected) throw new HttpError(400, 'Μη έγκυρη θέση');
    const ext = kind !== 'page' ? '' : type === 'table' ? TABLE_EXT : '.md';
    const rel = (parent ? `${parent}/` : '') + clean + ext;
    const full = safeJoin(dirs.notebooks, rel);
    if (fs.existsSync(full)) throw new HttpError(409, 'Υπάρχει ήδη κάτι με αυτό το όνομα');
    if (kind === 'page') writeAtomic(full, type === 'table' ? serializeTable(emptyTable()) : '\n');
    else fs.mkdirSync(full, { recursive: true });
    return { path: rel };
  }

  function rename(rel, name) {
    const from = safeJoin(dirs.notebooks, rel);
    if (!fs.existsSync(from)) throw new HttpError(404, 'Δεν βρέθηκε');
    const ext = pageExt(rel) || '';
    const isPage = !!ext;
    const parent = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/') + 1) : '';
    const toRel = parent + sanitizeName(name) + ext;
    const to = safeJoin(dirs.notebooks, toRel);
    if (to.toLowerCase() !== from.toLowerCase() && fs.existsSync(to)) throw new HttpError(409, 'Υπάρχει ήδη κάτι με αυτό το όνομα');
    fs.renameSync(from, to);
    // ένα notebook ή tab που μετονομάζεται κρατά τη θέση του
    if (!isPage) {
      const dir = path.dirname(to);
      const old = path.basename(from);
      const order = readOrder(dir);
      if (order.includes(old)) writeAtomic(orderFile(dir), JSON.stringify(order.map((n) => (n === old ? path.basename(to) : n)), null, 2) + '\n');
    }
    return { path: toRel };
  }

  function movePage(rel, tab) {
    const from = pageFile(rel);
    const toRel = `${tab}/${path.basename(rel)}`;
    const to = pageFile(toRel);
    if (tab.split('/').length !== 2 || !fs.existsSync(path.dirname(to))) throw new HttpError(400, 'Μη έγκυρο tab');
    if (fs.existsSync(to)) throw new HttpError(409, 'Υπάρχει ήδη σελίδα με αυτό το όνομα');
    fs.renameSync(from, to);
    return { path: toRel };
  }

  /** Η διαγραφή μεταφέρει στο .trash, δεν σβήνει οριστικά. */
  function trash(full, label) {
    if (!fs.existsSync(full)) throw new HttpError(404, 'Δεν βρέθηκε');
    fs.mkdirSync(dirs.trash, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.renameSync(full, path.join(dirs.trash, `${stamp}__${label.replace(/[\\/]/g, '__')}`));
  }

  function remove(rel) {
    if (!rel) throw new HttpError(400, 'Μη έγκυρη διαδρομή');
    trash(safeJoin(dirs.notebooks, rel), rel);
  }

  // ---- συνημμένες σημειώσεις γραμμών

  const noteFile = (id) => {
    if (!/^[a-z0-9]{4,12}$/.test(id)) throw new HttpError(400, 'Μη έγκυρο id');
    return path.join(dirs.notes, `${id}.md`);
  };

  function readNote(id) {
    const content = readText(noteFile(id)) ?? '';
    return { id, content, version: version(content) };
  }

  function writeNote(id, content) {
    const file = noteFile(id);
    if (content.trim() === '') fs.rmSync(file, { force: true });
    else if (readText(file) !== content) writeAtomic(file, content);
    return { id, version: version(content) };
  }

  function noteIds() {
    return listDir(dirs.notes)
      .filter((e) => e.isFile() && e.name.endsWith('.md'))
      .map((e) => e.name.slice(0, -3));
  }

  // ---- εικόνες

  const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };

  function saveAsset(buffer, contentType) {
    const ext = EXT[String(contentType).split(';')[0].trim()];
    if (!ext) throw new HttpError(400, 'Μη υποστηριζόμενος τύπος εικόνας');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
    const name = `img-${stamp}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(dirs.assets, name), buffer);
    return { url: `/assets/${name}` };
  }

  // ---- επαφές

  const PERSON_FIELDS = ['name', 'role', 'team', 'company', 'email', 'phone', 'areas'];
  const HANDLE_RE = /^[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)*$/u;

  const personFile = (handle) => {
    if (!HANDLE_RE.test(handle)) throw new HttpError(400, 'Μη έγκυρο handle (γράμματα, αριθμοί, . _ -)');
    return path.join(dirs.people, `${handle.toLowerCase()}.md`);
  };

  function parsePerson(handle, content) {
    const person = { handle, notes: '' };
    for (const f of PERSON_FIELDS) person[f] = '';
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(content);
    if (!m) {
      person.notes = content;
      return person;
    }
    for (const line of m[1].split(/\r?\n/)) {
      const kv = /^([a-zA-Z_]+):\s*(.*)$/.exec(line);
      if (kv && PERSON_FIELDS.includes(kv[1])) person[kv[1]] = kv[2].trim();
    }
    person.notes = m[2].replace(/^\n+/, '');
    return person;
  }

  function people() {
    return listDir(dirs.people)
      .filter((e) => e.isFile() && e.name.endsWith('.md'))
      .map((e) => parsePerson(e.name.slice(0, -3), readText(path.join(dirs.people, e.name)) ?? ''))
      .sort((a, b) => collator.compare(a.name || a.handle, b.name || b.handle));
  }

  function readPerson(handle) {
    const content = readText(personFile(handle));
    if (content === null) throw new HttpError(404, 'Η επαφή δεν βρέθηκε');
    return parsePerson(handle.toLowerCase(), content);
  }

  function writePerson(handle, data, { mustBeNew = false } = {}) {
    const file = personFile(handle);
    if (mustBeNew && fs.existsSync(file)) throw new HttpError(409, 'Υπάρχει ήδη επαφή με αυτό το handle');
    const head = PERSON_FIELDS.map((f) => `${f}: ${String(data[f] ?? '').replace(/\r?\n/g, ' ').trim()}`).join('\n');
    const notes = String(data.notes ?? '').replace(/\r\n/g, '\n');
    writeAtomic(file, `---\n${head}\n---\n\n${notes}${notes.endsWith('\n') || !notes ? '' : '\n'}`);
    return readPerson(handle);
  }

  function removePerson(handle) {
    trash(personFile(handle), `people__${handle}.md`);
  }

  // ---- export / import όλων των δεδομένων

  const ENTRIES = ['notebooks', 'notes', 'people', 'assets', 'timelog.jsonl', 'state.json', 'reminders.json'];
  const TEXT_EXT = new Set(['.md', '.json', '.jsonl', '.txt', '.svg']);

  function exportData() {
    const files = [];
    const folders = [];
    const walk = (abs, rel) => {
      const stat = fs.statSync(abs, { throwIfNoEntry: false });
      if (!stat) return;
      if (stat.isDirectory()) {
        folders.push(rel);
        for (const name of fs.readdirSync(abs)) {
          if (!name.startsWith('.') && !name.includes('.tmp-')) walk(path.join(abs, name), `${rel}/${name}`);
        }
        return;
      }
      const text = TEXT_EXT.has(path.extname(abs).toLowerCase());
      const encoding = text ? 'utf8' : 'base64';
      files.push({ path: rel, encoding, content: fs.readFileSync(abs).toString(encoding) });
    };
    for (const entry of ENTRIES) walk(path.join(root, entry), entry);
    return { app: 'mynotes', format: 1, exportedAt: new Date().toISOString(), folders, files };
  }

  /** Αντικαθιστά όλα τα δεδομένα. Τα προηγούμενα μεταφέρονται στο .trash. */
  function importData(payload) {
    if (payload?.app !== 'mynotes' || !Array.isArray(payload.files)) {
      throw new HttpError(400, 'Το αρχείο δεν είναι backup του MyNotes');
    }
    const target = (rel) => {
      const clean = String(rel).replace(/\\/g, '/');
      if (!ENTRIES.includes(clean.split('/')[0]) || clean.split('/').some((p) => p.startsWith('.'))) {
        throw new HttpError(400, `Μη αποδεκτή διαδρομή στο backup: ${rel}`);
      }
      return safeJoin(root, clean);
    };
    // πρώτα ελέγχουμε τα πάντα, μετά αγγίζουμε τον δίσκο
    const files = payload.files.map((f) => {
      if (typeof f.content !== 'string' || !['utf8', 'base64'].includes(f.encoding)) {
        throw new HttpError(400, `Χαλασμένη εγγραφή στο backup: ${f.path}`);
      }
      return { file: target(f.path), data: Buffer.from(f.content, f.encoding) };
    });
    const folders = (payload.folders || []).map(target);

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backup = path.join(dirs.trash, `${stamp}__before-import`);
    fs.mkdirSync(backup, { recursive: true });
    for (const entry of ENTRIES) {
      const current = path.join(root, entry);
      if (fs.existsSync(current)) fs.renameSync(current, path.join(backup, entry));
    }
    for (const d of [dirs.notebooks, dirs.assets, dirs.notes, dirs.people, ...folders]) fs.mkdirSync(d, { recursive: true });
    for (const { file, data } of files) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, data);
    }
    return { files: files.length };
  }

  return {
    setOrder,
    exportData,
    importData,
    dirs,
    tree,
    allPagePaths,
    tablePaths,
    pageFile,
    readPage,
    writePage,
    create,
    rename,
    movePage,
    remove,
    readNote,
    writeNote,
    noteIds,
    saveAsset,
    people,
    readPerson,
    writePerson,
    removePerson,
  };
}
