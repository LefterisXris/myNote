// Ημερομηνίες ως κείμενο YYYY-MM-DD, πάντα σε τοπική ώρα.

const pad = (n) => String(n).padStart(2, '0');

export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function toDate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(str, n) {
  const d = toDate(str);
  d.setDate(d.getDate() + n);
  return localDate(d);
}

/** Προσθέτει μήνες κρατώντας την ημέρα, με όριο το τέλος του μήνα (31 Ιαν + 1 = 28 Φεβ). */
export function addMonths(str, n) {
  const [y, m, d] = str.split('-').map(Number);
  const first = new Date(y, m - 1 + n, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return localDate(new Date(first.getFullYear(), first.getMonth(), Math.min(d, last)));
}

export function diffDays(a, b) {
  return Math.round((toDate(b) - toDate(a)) / 86400000);
}

/** Δευτέρα της εβδομάδας. */
export function weekStart(str) {
  return addDays(str, -((toDate(str).getDay() + 6) % 7));
}

export const monthStart = (str) => `${str.slice(0, 7)}-01`;
export const monthEnd = (str) => addDays(addMonths(monthStart(str), 1), -1);

export function eachDay(from, to) {
  const out = [];
  for (let d = from; d <= to && out.length < 800; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Αριθμός εβδομάδας κατά ISO, π.χ. "2026-W53". */
export function isoWeek(str) {
  const d = toDate(str);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const year = d.getFullYear();
  const jan4 = new Date(year, 0, 4);
  const week = 1 + Math.round(((d - jan4) / 86400000 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
  return `${year}-W${pad(week)}`;
}

export const RANGES = ['today', 'week', 'last-week', 'month', 'last-month'];

/** Επιστρέφει { from, to } για ένα προκαθορισμένο διάστημα. */
export function rangeFor(preset, today = localDate()) {
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'week': {
      const from = weekStart(today);
      return { from, to: addDays(from, 6) };
    }
    case 'last-week': {
      const from = addDays(weekStart(today), -7);
      return { from, to: addDays(from, 6) };
    }
    case 'month':
      return { from: monthStart(today), to: monthEnd(today) };
    case 'last-month': {
      const from = addMonths(monthStart(today), -1);
      return { from, to: monthEnd(from) };
    }
    default:
      throw new Error(`Άγνωστο διάστημα: ${preset}`);
  }
}
