// Επαναλαμβανόμενες υπενθυμίσεις.
//   { id, text, unit: 'day'|'week'|'month'|'year', interval, start: 'YYYY-MM-DD', lastDone: 'YYYY-MM-DD'|null }
// Το lastDone σημαίνει ότι όλες οι εμφανίσεις μέχρι και εκείνη την ημερομηνία έχουν καλυφθεί.

import { addDays, addMonths, diffDays, localDate } from './dates.js';

export const UNITS = ['day', 'week', 'month', 'year'];
export const UNIT_LABELS = { day: 'ημέρες', week: 'εβδομάδες', month: 'μήνες', year: 'χρόνια' };
export const UNIT_LABELS_ONE = { day: 'ημέρα', week: 'εβδομάδα', month: 'μήνα', year: 'χρόνο' };

export function describeRecurrence(rem) {
  return rem.interval === 1 ? `κάθε ${UNIT_LABELS_ONE[rem.unit]}` : `κάθε ${rem.interval} ${UNIT_LABELS[rem.unit]}`;
}

/** Η k-οστή εμφάνιση (k = 0 είναι η ημερομηνία έναρξης). */
export function occurrence(rem, k) {
  const n = k * Math.max(1, rem.interval || 1);
  switch (rem.unit) {
    case 'day':
      return addDays(rem.start, n);
    case 'week':
      return addDays(rem.start, 7 * n);
    case 'year':
      return addMonths(rem.start, 12 * n);
    default:
      return addMonths(rem.start, n);
  }
}

/** Η πρώτη εμφάνιση μετά την ημερομηνία (ή η έναρξη, αν after είναι null). */
function firstAfter(rem, after) {
  if (!after || after < rem.start) return rem.start;
  let k = 0;
  if (rem.unit === 'day' || rem.unit === 'week') {
    const step = (rem.unit === 'week' ? 7 : 1) * Math.max(1, rem.interval || 1);
    k = Math.floor(diffDays(rem.start, after) / step);
  }
  for (let guard = 0; guard < 5000; guard++, k++) {
    const date = occurrence(rem, k);
    if (date > after) return date;
  }
  return occurrence(rem, k);
}

/** Πότε πρέπει να γίνει την επόμενη φορά. */
export const nextDue = (rem) => firstAfter(rem, rem.lastDone);

export function reminderState(rem, today = localDate()) {
  const due = nextDue(rem);
  const days = diffDays(today, due);
  return { due, days, state: days < 0 ? 'overdue' : days === 0 ? 'today' : 'upcoming' };
}

/** Η ημερομηνία που γράφεται ως lastDone όταν ολοκληρώνεται η τρέχουσα εμφάνιση. */
export function completionDate(rem, today = localDate()) {
  const due = nextDue(rem);
  return due > today ? due : today;
}

/** Όλες οι εμφανίσεις μέσα στο διάστημα, ανεξάρτητα από το αν έχουν γίνει. */
export function occurrencesBetween(rem, from, to) {
  const out = [];
  let date = from <= rem.start ? rem.start : firstAfter(rem, addDays(from, -1));
  while (date <= to && out.length < 400) {
    out.push(date);
    date = firstAfter(rem, date);
  }
  return out;
}
