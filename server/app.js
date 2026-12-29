// HTTP server: API, στατικά αρχεία, ζωντανές ενημερώσεις (SSE), παρακολούθηση φακέλου.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createStore, HttpError } from './store.js';
import { createIndex } from './indexer.js';
import { createTimelog } from './timelog.js';
import { ensureDay, capture, carryPreview, localDate, journalPath } from './journal.js';
import { seed, ensureTemplates, ensureContext } from './seed.js';
import { createReminders } from './reminders.js';
import { STATUSES, DAY_HEADING_RE } from '../shared/rows.js';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function readBody(req, limit = 30 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new HttpError(413, 'Πολύ μεγάλο αρχείο'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const body = await readBody(req);
  if (!body.length) return {};
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw new HttpError(400, 'Μη έγκυρο JSON');
  }
}

export function createApp({ dataDir, distDir }) {
  const store = createStore(dataDir);
  seed(store);
  ensureTemplates(store);
  ensureContext(store);
  const reminders = createReminders(dataDir);
  const index = createIndex(store);
  const timelog = createTimelog(dataDir);
  index.rescan();

  // ---- SSE
  const clients = new Set();
  let everConnected = false;
  function broadcast(event) {
    const payload = `data: ${JSON.stringify(event)}\n\n`;
    for (const res of clients) res.write(payload);
  }
  const heartbeat = setInterval(() => {
    for (const res of clients) res.write(': ping\n\n');
  }, 25000);

  // ---- παρακολούθηση φακέλου
  let pending = new Set();
  let timer = null;
  function flushChanges() {
    timer = null;
    const changed = [...pending];
    pending = new Set();
    const scopes = new Set(changed.map((f) => f.split('/')[0]));
    if (scopes.has('notebooks')) index.rescan();
    if (scopes.has('timelog.jsonl') || scopes.has('state.json')) timelog.reload();
    broadcast({
      type: 'change',
      scopes: [...scopes],
      pages: changed.filter((f) => f.startsWith('notebooks/')).map((f) => f.slice('notebooks/'.length)),
      notes: changed.filter((f) => f.startsWith('notes/')).map((f) => f.slice(6, -3)),
    });
  }
  let watcher = null;
  try {
    watcher = fs.watch(dataDir, { recursive: true }, (_event, filename) => {
      if (!filename) return;
      const rel = filename.split(path.sep).join('/');
      if (rel.includes('.tmp-') || rel.startsWith('.trash')) return;
      pending.add(rel);
      if (!timer) timer = setTimeout(flushChanges, 150);
    });
  } catch (err) {
    console.error('Η παρακολούθηση του φακέλου δεν είναι διαθέσιμη:', err.message);
  }

  // ---- routes
  const routes = [];
  const route = (method, pattern, handler) => routes.push({ method, pattern, handler });

  route('GET', '/api/ping', () => ({ app: 'mynotes', dataDir }));
  route('GET', '/api/tree', () => store.tree());

  route('GET', '/api/page', ({ query }) => store.readPage(query.get('path')));
  route('PUT', '/api/page', async ({ req }) => {
    const { path: rel, content, baseVersion, force } = await readJson(req);
    if (typeof content !== 'string') throw new HttpError(400, 'Λείπει το περιεχόμενο');
    const result = store.writePage(rel, content, force ? null : baseVersion);
    index.refresh(rel);
    // ο indexer μπορεί να πρόσθεσε ids
    return { ...result, version: store.readPage(rel).version };
  });

  route('POST', '/api/fs/create', async ({ req }) => {
    const { kind, parent, name, type } = await readJson(req);
    const result = store.create(kind, parent || '', name, type);
    index.rescan();
    return result;
  });
  route('POST', '/api/fs/rename', async ({ req }) => {
    const { path: rel, name } = await readJson(req);
    const result = store.rename(rel, name);
    index.rescan();
    return result;
  });
  route('POST', '/api/fs/order', async ({ req }) => {
    const { parent, order } = await readJson(req);
    return store.setOrder(parent, order);
  });
  route('POST', '/api/fs/move', async ({ req }) => {
    const { path: rel, tab } = await readJson(req);
    const result = store.movePage(rel, tab);
    index.rescan();
    return result;
  });
  route('POST', '/api/fs/delete', async ({ req }) => {
    const { path: rel } = await readJson(req);
    store.remove(rel);
    index.rescan();
    return { ok: true };
  });

  route('GET', '/api/rows', () => ({ rows: index.rows(), untracked: index.untracked(), labels: index.labels() }));
  route('GET', '/api/timelog', () => ({ entries: timelog.entries() }));

  route('GET', '/api/reminders', () => reminders.list());
  route('POST', '/api/reminders', async ({ req }) => reminders.create(await readJson(req)));
  route('PUT', '/api/reminders', async ({ req }) => {
    const { id, ...data } = await readJson(req);
    return reminders.update(id, data);
  });
  route('POST', '/api/reminders/delete', async ({ req }) => {
    reminders.remove((await readJson(req)).id);
    return { ok: true };
  });
  route('POST', '/api/reminders/done', async ({ req }) => {
    const { id, toJournal } = await readJson(req);
    const rem = reminders.done(id);
    if (toJournal) {
      capture(store, `${rem.text} 🔁`);
      index.rescan();
    }
    return rem;
  });
  route('POST', '/api/rows/update', async ({ req }) => {
    const { id, status } = await readJson(req);
    if (!STATUSES.includes(status)) throw new HttpError(400, 'Μη έγκυρο status');
    return index.updateRowById(id, { status });
  });

  route('GET', '/api/search', ({ query }) => index.search(query.get('q') || ''));

  route('GET', '/api/notes', () => store.noteIds());
  route('GET', '/api/note', ({ query }) => store.readNote(query.get('id')));
  route('PUT', '/api/note', async ({ req }) => {
    const { id, content } = await readJson(req);
    return store.writeNote(id, String(content ?? ''));
  });

  route('POST', '/api/assets', async ({ req }) => store.saveAsset(await readBody(req), req.headers['content-type']));

  route('GET', '/api/time', () => timelog.state());
  route('POST', '/api/time/start', async ({ req }) => {
    const { id, text } = await readJson(req);
    if (!id) throw new HttpError(400, 'Λείπει το id');
    timelog.start(id, text || index.row(id)?.text || '');
    return timelog.state();
  });
  route('POST', '/api/time/stop', () => {
    timelog.stop();
    return timelog.state();
  });
  route('POST', '/api/time/add', async ({ req }) => {
    const { id, minutes } = await readJson(req);
    if (!id) throw new HttpError(400, 'Λείπει το id');
    timelog.add(id, Number(minutes), undefined, index.row(id)?.text || '');
    return timelog.state();
  });

  route('POST', '/api/time/set', async ({ req }) => {
    const { id, minutes } = await readJson(req);
    if (!id) throw new HttpError(400, 'Λείπει το id');
    const row = index.row(id);
    // ο χρόνος μετράει στην ημέρα του journal όπου βρίσκεται η γραμμή, αλλιώς σήμερα
    timelog.setTotal(id, Number(minutes), row?.day || localDate(), row?.text || '');
    return timelog.state();
  });

  route('GET', '/api/journal/today', () => {
    const date = localDate();
    const rel = journalPath(date);
    const lines = index.pages.get(rel)?.lines;
    return {
      date,
      path: rel,
      pageExists: !!lines,
      exists: !!lines?.some((l) => DAY_HEADING_RE.exec(l)?.[1] === date),
      carry: carryPreview(store, date),
    };
  });
  route('POST', '/api/journal/new-day', () => {
    const result = ensureDay(store);
    index.rescan();
    return result;
  });
  route('POST', '/api/journal/capture', async ({ req }) => {
    const { text } = await readJson(req);
    if (!String(text || '').trim()) throw new HttpError(400, 'Κενό κείμενο');
    const result = capture(store, text);
    index.rescan();
    return result;
  });

  route('POST', '/api/import', async ({ req }) => {
    const body = await readBody(req, 1024 * 1024 * 1024);
    let payload;
    try {
      payload = JSON.parse(body.toString('utf8'));
    } catch {
      throw new HttpError(400, 'Το αρχείο δεν είναι έγκυρο JSON');
    }
    const result = store.importData(payload);
    index.rescan();
    timelog.reload();
    return result;
  });

  route('GET', '/api/people', () => store.people());
  route('GET', '/api/person', ({ query }) => {
    const handle = query.get('handle');
    return { ...store.readPerson(handle), mentions: index.mentions(handle) };
  });
  route('POST', '/api/person', async ({ req }) => {
    const { handle, ...data } = await readJson(req);
    return store.writePerson(String(handle || '').trim(), data, { mustBeNew: true });
  });
  route('PUT', '/api/person', async ({ req }) => {
    const { handle, ...data } = await readJson(req);
    return store.writePerson(handle, data);
  });
  route('POST', '/api/person/delete', async ({ req }) => {
    const { handle } = await readJson(req);
    store.removePerson(handle);
    return { ok: true };
  });

  function serveFile(res, file) {
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(data);
    });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    try {
      if (pathname === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        res.write(': connected\n\n');
        clients.add(res);
        everConnected = true;
        req.on('close', () => clients.delete(res));
        return;
      }
      if (pathname === '/api/export' && req.method === 'GET') {
        const name = `mynotes-backup-${localDate()}.json`;
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${name}"`,
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify(store.exportData()));
        return;
      }
      if (pathname.startsWith('/api/')) {
        const match = routes.find((r) => r.method === req.method && r.pattern === pathname);
        if (!match) throw new HttpError(404, 'Άγνωστο endpoint');
        const result = await match.handler({ req, query: url.searchParams });
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(result ?? null));
        return;
      }
      if (pathname.startsWith('/assets/')) {
        const name = path.basename(pathname);
        const inData = path.join(store.dirs.assets, name);
        serveFile(res, fs.existsSync(inData) ? inData : path.join(distDir, 'assets', name));
        return;
      }
      const rel = pathname === '/' ? 'index.html' : pathname.slice(1);
      const file = path.resolve(distDir, rel);
      const inside = file.startsWith(distDir + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile();
      serveFile(res, inside ? file : path.join(distDir, 'index.html'));
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      if (!res.headersSent) res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: err.message || 'Σφάλμα' }));
    }
  });

  function close() {
    clearInterval(heartbeat);
    if (timer) clearTimeout(timer);
    watcher?.close();
    for (const res of clients) res.end();
    return new Promise((resolve) => server.close(resolve));
  }

  return { server, close, store, index, timelog, clientCount: () => clients.size, everConnected: () => everConnected };
}
