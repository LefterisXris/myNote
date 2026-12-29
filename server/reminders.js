// Επαναλαμβανόμενες υπενθυμίσεις στο reminders.json.
import path from 'node:path';
import { readText, writeAtomic, HttpError } from './store.js';
import { genId } from '../shared/rows.js';
import { UNITS, completionDate } from '../shared/reminders.js';
import { localDate } from '../shared/dates.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function createReminders(root) {
  const file = path.join(root, 'reminders.json');

  function list() {
    try {
      const data = JSON.parse(readText(file) ?? '{}');
      return Array.isArray(data.reminders) ? data.reminders : [];
    } catch {
      return [];
    }
  }

  const save = (reminders) => writeAtomic(file, JSON.stringify({ reminders }, null, 2) + '\n');

  function clean(input, base = {}) {
    const rem = { ...base };
    if (input.text !== undefined) rem.text = String(input.text).replace(/\s+/g, ' ').trim();
    if (input.unit !== undefined) rem.unit = input.unit;
    if (input.interval !== undefined) rem.interval = Number(input.interval);
    if (input.start !== undefined) rem.start = input.start;
    if (input.lastDone !== undefined) rem.lastDone = input.lastDone || null;
    if (!rem.text) throw new HttpError(400, 'Λείπει το κείμενο της υπενθύμισης');
    if (!UNITS.includes(rem.unit)) throw new HttpError(400, 'Μη έγκυρη μονάδα επανάληψης');
    if (!Number.isInteger(rem.interval) || rem.interval < 1) throw new HttpError(400, 'Μη έγκυρο διάστημα επανάληψης');
    if (!DATE_RE.test(rem.start || '')) throw new HttpError(400, 'Μη έγκυρη ημερομηνία έναρξης');
    if (rem.lastDone && !DATE_RE.test(rem.lastDone)) throw new HttpError(400, 'Μη έγκυρη ημερομηνία ολοκλήρωσης');
    return rem;
  }

  function find(reminders, id) {
    const rem = reminders.find((r) => r.id === id);
    if (!rem) throw new HttpError(404, 'Η υπενθύμιση δεν βρέθηκε');
    return rem;
  }

  function create(input) {
    const reminders = list();
    const rem = clean({ unit: 'month', interval: 1, start: localDate(), ...input }, { id: genId(), lastDone: null });
    reminders.push(rem);
    save(reminders);
    return rem;
  }

  function update(id, input) {
    const reminders = list();
    const rem = find(reminders, id);
    Object.assign(rem, clean(input, rem));
    save(reminders);
    return rem;
  }

  function remove(id) {
    const reminders = list();
    find(reminders, id);
    save(reminders.filter((r) => r.id !== id));
  }

  /** Σημειώνει την τρέχουσα εμφάνιση ως ολοκληρωμένη. */
  function done(id, today = localDate()) {
    const reminders = list();
    const rem = find(reminders, id);
    rem.lastDone = completionDate(rem, today);
    save(reminders);
    return rem;
  }

  return { list, create, update, remove, done };
}
