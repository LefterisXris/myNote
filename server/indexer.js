// Index στη μνήμη: γραμμές όλων των σελίδων, tasks, αναζήτηση, αναφορές ατόμων.
import fs from 'node:fs';
import {
  parseRow,
  updateRow,
  extractTokens,
  plainText,
  genId,
  DAY_HEADING_RE,
  MENTION_RE,
} from '../shared/rows.js';
import { readText, writeAtomic, HttpError, pageExt } from './store.js';
import { parseTable, TABLE_EXT } from '../shared/table.js';

const FENCE_RE = /^\s*(```|~~~)/;
export const TEMPLATES = 'Templates';
const isTemplate = (rel) => rel.startsWith(`${TEMPLATES}/`);

/** Αφαιρεί τόνους και κάνει πεζά, για αναζήτηση στα ελληνικά. */
export function fold(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function createIndex(store) {
  /** path -> { lines, folded, rows } */
  const pages = new Map();
  /** id -> row */
  let rowsById = new Map();
  /** path -> { rows, folded } για τους πίνακες */
  const tables = new Map();

  function loadTable(rel) {
    const content = readText(store.pageFile(rel));
    if (content === null) {
      tables.delete(rel);
      return;
    }
    const { rows } = parseTable(content);
    tables.set(rel, { rows, folded: rows.map((r) => fold(r.join(' '))) });
  }

  function analyse(rel, lines) {
    const rows = [];
    let fence = false;
    let day = null;
    lines.forEach((line, n) => {
      if (FENCE_RE.test(line)) {
        fence = !fence;
        return;
      }
      if (fence) return;
      const dm = DAY_HEADING_RE.exec(line);
      if (dm) {
        day = dm[1];
        return;
      }
      if (/^#{1,6}\s/.test(line)) return;
      const row = parseRow(line);
      if (!row.status && !row.id) return;
      rows.push({
        id: row.id,
        path: rel,
        line: n,
        status: row.status,
        priority: row.priority,
        kind: row.kind,
        text: plainText(row.text),
        day,
        ...extractTokens(row.text),
      });
    });
    return rows;
  }

  /** Κάθε task χρειάζεται μοναδικό id μέσα στο αρχείο του. Επιστρέφει true αν άλλαξαν γραμμές. */
  function ensureIds(lines) {
    const seen = new Set();
    let changed = false;
    let fence = false;
    for (let n = 0; n < lines.length; n++) {
      if (FENCE_RE.test(lines[n])) {
        fence = !fence;
        continue;
      }
      if (fence || /^#{1,6}\s/.test(lines[n])) continue;
      const row = parseRow(lines[n]);
      if (!row.status && !row.id) continue;
      if (row.id && !seen.has(row.id)) {
        seen.add(row.id);
        continue;
      }
      if (!row.status) continue;
      let id = genId();
      while (seen.has(id) || rowsById.has(id)) id = genId();
      seen.add(id);
      lines[n] = updateRow(lines[n], { id });
      changed = true;
    }
    return changed;
  }

  function rebuildRowMap() {
    rowsById = new Map();
    for (const page of pages.values()) for (const row of page.rows) if (row.id) rowsById.set(row.id, row);
  }

  function load(rel) {
    const file = store.pageFile(rel);
    const content = readText(file);
    if (content === null) {
      pages.delete(rel);
      return;
    }
    const eol = content.includes('\r\n') ? '\r\n' : '\n';
    const lines = content.split(/\r?\n/);
    if (isTemplate(rel)) {
      pages.set(rel, { lines, folded: lines.map(fold), rows: [] });
      return;
    }
    if (ensureIds(lines)) writeAtomic(file, lines.join(eol));
    pages.set(rel, { lines, folded: lines.map(fold), rows: analyse(rel, lines) });
  }

  function refresh(rel) {
    if (pageExt(rel) === TABLE_EXT) {
      loadTable(rel);
      return;
    }
    load(rel);
    rebuildRowMap();
  }

  function rescan() {
    const paths = store.allPagePaths();
    const keep = new Set(paths);
    for (const rel of [...pages.keys()]) if (!keep.has(rel)) pages.delete(rel);
    for (const rel of paths) load(rel);
    rebuildRowMap();
    const tablePaths = store.tablePaths();
    for (const rel of [...tables.keys()]) if (!tablePaths.includes(rel)) tables.delete(rel);
    for (const rel of tablePaths) loadTable(rel);
  }

  function rows() {
    return [...pages.values()].flatMap((p) => p.rows).filter((r) => r.status && r.text);
  }

  function findLine(lines, id, hint) {
    const matches = (n) => n >= 0 && n < lines.length && parseRow(lines[n]).id === id;
    if (matches(hint)) return hint;
    for (let n = 0; n < lines.length; n++) if (matches(n)) return n;
    return -1;
  }

  /** Αλλάζει πεδία μιας γραμμής απευθείας στο αρχείο της. */
  function updateRowById(id, changes) {
    const known = rowsById.get(id);
    if (!known) throw new HttpError(404, 'Η γραμμή δεν βρέθηκε');
    const file = store.pageFile(known.path);
    const content = fs.readFileSync(file, 'utf8');
    const eol = content.includes('\r\n') ? '\r\n' : '\n';
    const lines = content.split(/\r?\n/);
    const n = findLine(lines, id, known.line);
    if (n === -1) throw new HttpError(404, 'Η γραμμή δεν βρέθηκε');
    lines[n] = updateRow(lines[n], changes);
    writeAtomic(file, lines.join(eol));
    refresh(known.path);
    return rowsById.get(id);
  }

  function search(query, limit = 60) {
    const terms = fold(query).split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    const hit = (text) => terms.every((t) => text.includes(t));
    const results = [];
    for (const rel of [...pages.keys(), ...tables.keys()]) {
      if (hit(fold(rel))) results.push({ type: 'page', path: rel, line: 0, text: rel.slice(0, -pageExt(rel).length).split('/').pop() });
    }
    for (const [rel, table] of tables) {
      for (let n = 0; n < table.rows.length && results.length < limit; n++) {
        if (!hit(table.folded[n])) continue;
        const cells = table.rows[n].filter(Boolean);
        results.push({ type: 'table', path: rel, row: n, text: cells[0] || '', detail: cells.slice(1).join(' · ') });
      }
    }
    for (const p of store.people()) {
      const hay = fold([p.handle, p.name, p.role, p.team, p.company, p.email, p.phone, p.areas, p.notes].join(' '));
      if (hit(hay)) results.push({ type: 'person', handle: p.handle, text: p.name || p.handle, detail: [p.role, p.areas].filter(Boolean).join(' · ') });
    }
    for (const id of store.noteIds()) {
      if (results.length >= limit) break;
      const row = rowsById.get(id);
      const lines = store.readNote(id).content.split(/\r?\n/);
      const n = lines.findIndex((l) => l.trim() && hit(fold(l)));
      if (n === -1 || !row) continue;
      results.push({ type: 'note', id, path: row.path, line: row.line, text: plainText(lines[n]), detail: row.text });
    }
    outer: for (const [rel, page] of pages) {
      for (let n = 0; n < page.lines.length; n++) {
        if (!page.folded[n].trim() || !hit(page.folded[n])) continue;
        const row = parseRow(page.lines[n]);
        results.push({ type: 'line', path: rel, line: n, text: plainText(row.text).replace(/^#+\s*/, ''), status: row.status });
        if (results.length >= limit) break outer;
      }
    }
    return results;
  }

  function mentions(handle) {
    const target = handle.toLowerCase();
    const out = [];
    for (const [rel, page] of pages) {
      if (isTemplate(rel)) continue;
      let day = null;
      page.lines.forEach((line, n) => {
        const dm = DAY_HEADING_RE.exec(line);
        if (dm) day = dm[1];
        if (!line.includes('@')) return;
        const found = [...line.matchAll(MENTION_RE)].some((m) => m[1].toLowerCase() === target);
        if (!found) return;
        const row = parseRow(line);
        out.push({ path: rel, line: n, text: plainText(row.text), status: row.status, kind: row.kind, id: row.id, day });
      });
    }
    return out.sort((a, b) => (b.day || '').localeCompare(a.day || '') || b.path.localeCompare(a.path) || a.line - b.line);
  }

  function labels() {
    return [...new Set(rows().flatMap((r) => r.labels))].sort();
  }

  /** Γραμμές με id αλλά χωρίς κατάσταση (π.χ. meeting με χρόνο αλλά χωρίς checkbox). */
  const untracked = () => [...pages.values()].flatMap((p) => p.rows).filter((r) => !r.status && r.id);

  return { pages, rescan, refresh, rows, untracked, labels, row: (id) => rowsById.get(id), updateRowById, search, mentions };
}
