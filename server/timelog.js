// Καταγραφή χρόνου: timelog.jsonl (ολοκληρωμένες εγγραφές) και state.json (ενεργό χρονόμετρο).
import fs from 'node:fs';
import path from 'node:path';
import { readText, writeAtomic, HttpError } from './store.js';
import { localDate } from './journal.js';

export function createTimelog(root) {
  const logFile = path.join(root, 'timelog.jsonl');
  const stateFile = path.join(root, 'state.json');
  let totals = {};
  let entries = [];
  let active = null;

  function reload() {
    totals = {};
    entries = [];
    for (const line of (readText(logFile) ?? '').split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        const e = JSON.parse(line);
        if (e.id && Number.isFinite(e.minutes)) {
          totals[e.id] = (totals[e.id] || 0) + e.minutes;
          entries.push(e);
        }
      } catch {
        // αγνοούμε χαλασμένες γραμμές
      }
    }
    try {
      active = JSON.parse(readText(stateFile) ?? '{}').active ?? null;
    } catch {
      active = null;
    }
  }

  function append(entry) {
    fs.appendFileSync(logFile, JSON.stringify(entry) + '\n');
    totals[entry.id] = (totals[entry.id] || 0) + entry.minutes;
    entries.push(entry);
  }

  function saveState() {
    writeAtomic(stateFile, JSON.stringify({ active }, null, 2) + '\n');
  }

  function stop() {
    if (!active) return;
    const end = new Date();
    const minutes = Math.max(1, Math.round((end - new Date(active.start)) / 60000));
    append({ id: active.id, date: localDate(new Date(active.start)), start: active.start, end: end.toISOString(), minutes, text: active.text || undefined });
    active = null;
    saveState();
  }

  function start(id, text = '') {
    if (active?.id === id) return;
    stop();
    active = { id, start: new Date().toISOString(), text };
    saveState();
  }

  function add(id, minutes, date = localDate(), text = '') {
    if (!Number.isFinite(minutes) || minutes === 0) throw new HttpError(400, 'Μη έγκυρη διάρκεια');
    if ((totals[id] || 0) + minutes < 0) throw new HttpError(400, 'Ο συνολικός χρόνος δεν μπορεί να γίνει αρνητικός');
    append({ id, date, minutes, manual: true, text: text || undefined });
  }

  reload();
  return { reload, start, stop, add, state: () => ({ active, totals }), entries: () => entries };
}
