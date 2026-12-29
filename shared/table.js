// Πίνακες: σελίδες με κατάληξη .table.json.
//   { "columns": ["Τίτλος", "URL"], "rows": [["Jira", "https://…"], …] }
// Κάθε γραμμή του πίνακα γράφεται σε δική της γραμμή αρχείου, ώστε να διαβάζεται και να συγκρίνεται εύκολα.

export const TABLE_EXT = '.table.json';
export const DEFAULT_COLUMNS = ['Τίτλος', 'URL', 'Κατηγορία', 'Σημειώσεις'];

export function emptyTable(columns = DEFAULT_COLUMNS) {
  return { columns: [...columns], rows: [] };
}

/** Διαβάζει πίνακα από κείμενο. Ανεκτικό: ό,τι λείπει συμπληρώνεται, ό,τι περισσεύει κρατιέται. */
export function parseTable(text) {
  let data = {};
  try {
    data = JSON.parse(text) || {};
  } catch {
    data = {};
  }
  const columns = Array.isArray(data.columns) && data.columns.length ? data.columns.map((c) => String(c ?? '')) : [...DEFAULT_COLUMNS];
  const rows = (Array.isArray(data.rows) ? data.rows : []).filter(Array.isArray).map((r) => r.map((c) => String(c ?? '')));
  const width = Math.max(columns.length, ...rows.map((r) => r.length));
  while (columns.length < width) columns.push(`Στήλη ${columns.length + 1}`);
  for (const r of rows) while (r.length < width) r.push('');
  return { columns, rows };
}

export function serializeTable(table) {
  const rows = table.rows.map((r) => `    ${JSON.stringify(r)}`).join(',\n');
  return `{\n  "columns": ${JSON.stringify(table.columns)},\n  "rows": [${rows ? `\n${rows}\n  ` : ''}]\n}\n`;
}

export const isUrl = (value) => /^(https?:\/\/|mailto:|file:\/\/)\S+$/i.test(String(value).trim());

/**
 * Κείμενο από Excel ή από λίστα: μία εγγραφή ανά γραμμή, στήλες χωρισμένες με tab.
 * Μια γραμμή που είναι μόνο διεύθυνση μπαίνει στη στήλη των URL.
 */
export function parsePasted(text, columns) {
  const urlCol = Math.max(0, columns.findIndex((c) => /url|link|διεύθυνση/i.test(c)));
  return text
    .replace(/\r/g, '')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => {
      const cells = line.split('\t').map((c) => c.trim());
      if (cells.length === 1 && isUrl(cells[0]) && urlCol > 0) {
        const row = Array(urlCol + 1).fill('');
        row[urlCol] = cells[0];
        return row;
      }
      return cells;
    });
}
