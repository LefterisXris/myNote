import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { fileListeners, flushers, setSaveState, ui, fold } from './store.js';
import { Modal } from './Overlays.jsx';
import { dialog } from './dialog.jsx';
import { parseTable, serializeTable, parsePasted, isUrl } from '../../shared/table.js';

const collator = new Intl.Collator('el', { numeric: true, sensitivity: 'base' });

/** Πεδίο κελιού ή επικεφαλίδας: Enter, Tab και κλικ αλλού αποθηκεύουν, Esc ακυρώνει. */
function CellInput({ initial, placeholder, onDone }) {
  const [value, setValue] = useState(initial);
  const finished = useRef(false);
  const finish = (commit, move) => {
    if (finished.current) return;
    finished.current = true;
    onDone(commit ? value : null, move);
  };
  return (
    <input
      className="cell-input"
      autoFocus
      value={value}
      placeholder={placeholder}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(true, 'down');
        else if (e.key === 'Tab') {
          e.preventDefault();
          finish(true, e.shiftKey ? 'left' : 'right');
        } else if (e.key === 'Escape') finish(false);
      }}
      onBlur={() => finish(true)}
    />
  );
}

/**
 * Σελίδα-πίνακας: φίλτρο, ταξινόμηση, επεξεργασία κελιών επί τόπου, προσθήκη γραμμών και στηλών.
 * jump: { row, nonce } για μετάβαση σε γραμμή από την αναζήτηση.
 */
export default function TableView({ path, jump }) {
  const [table, setTable] = useState(null);
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(`table.sort:${path}`)) || null;
    } catch {
      return null;
    }
  });
  const [edit, setEdit] = useState(null); // { row, col } ή { header: col }
  const [pasting, setPasting] = useState(false);
  const [flash, setFlash] = useState(null);
  const session = useRef({ table: null, version: null, timer: null, dirty: false, saving: false });
  const bodyRef = useRef(null);

  useEffect(() => localStorage.setItem(`table.sort:${path}`, JSON.stringify(sort)), [path, sort]);

  const save = async (options = {}) => {
    const s = session.current;
    clearTimeout(s.timer);
    if (!s.dirty || s.saving) return;
    s.saving = true;
    const content = serializeTable(s.table);
    try {
      const result = await api.savePage(path, content, s.version, options);
      s.version = result.version;
      s.dirty = serializeTable(s.table) !== content;
      setSaveState(path, s.dirty ? 'dirty' : 'saved');
    } catch (err) {
      if (err.status === 409) {
        ui.toast('Ο πίνακας άλλαξε στον δίσκο και φορτώθηκε ξανά.');
        s.dirty = false;
        await load();
      } else {
        setSaveState(path, 'error');
        ui.toast(`Η αποθήκευση απέτυχε: ${err.message}`);
      }
    } finally {
      s.saving = false;
      if (s.dirty) s.timer = setTimeout(save, 400);
    }
  };

  const load = async () => {
    const page = await api.page(path);
    const next = parseTable(page.content);
    session.current.table = next;
    session.current.version = page.version;
    setTable(next);
    setSaveState(path, 'saved');
  };

  useEffect(() => {
    let alive = true;
    const s = session.current;
    load().catch((err) => alive && ui.toast(err.message));
    const onFiles = (event) => {
      if (!event.pages.includes(path) || s.dirty || s.saving) return;
      api.page(path).then((page) => alive && page.version !== s.version && load()).catch(() => {});
    };
    fileListeners.add(onFiles);
    const flush = () => save({ keepalive: true });
    flushers.add(flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      alive = false;
      flush();
      fileListeners.delete(onFiles);
      flushers.delete(flush);
      window.removeEventListener('beforeunload', flush);
      setSaveState(path, null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  /** Αλλάζει τον πίνακα και προγραμματίζει αποθήκευση. */
  const change = (fn) => {
    const s = session.current;
    const next = { columns: [...s.table.columns], rows: s.table.rows.map((r) => [...r]) };
    fn(next);
    s.table = next;
    s.dirty = true;
    setTable(next);
    setSaveState(path, 'dirty');
    clearTimeout(s.timer);
    s.timer = setTimeout(save, 400);
  };

  // οι γραμμές που φαίνονται, με τη σειρά που φαίνονται (δείκτες στον πραγματικό πίνακα)
  const visible = useMemo(() => {
    if (!table) return [];
    const terms = fold(filter).split(/\s+/).filter(Boolean);
    let list = table.rows.map((_, i) => i);
    if (terms.length) list = list.filter((i) => terms.every((t) => fold(table.rows[i].join(' ')).includes(t)));
    if (sort) {
      const dir = sort.dir === 'desc' ? -1 : 1;
      list.sort((a, b) => {
        const x = table.rows[a][sort.col] || '';
        const y = table.rows[b][sort.col] || '';
        if (!x || !y) return x ? -1 : y ? 1 : a - b; // τα κενά πάντα στο τέλος
        return dir * collator.compare(x, y) || a - b;
      });
    }
    return list;
  }, [table, filter, sort]);

  // μετάβαση από την αναζήτηση
  useEffect(() => {
    if (!table || jump?.row == null) return;
    setFilter('');
    setFlash(jump.row);
    setTimeout(() => bodyRef.current?.querySelector(`[data-row="${jump.row}"]`)?.scrollIntoView({ block: 'center' }), 50);
    const t = setTimeout(() => setFlash(null), 2000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump?.nonce, table === null]);

  if (!table) return <div className="empty">Φόρτωση…</div>;

  const addRow = () => {
    setFilter('');
    setSort(null);
    const row = table.rows.length;
    change((t) => t.rows.push(Array(t.columns.length).fill('')));
    setEdit({ row, col: 0 });
    setTimeout(() => bodyRef.current?.querySelector(`[data-row="${row}"]`)?.scrollIntoView({ block: 'nearest' }), 50);
  };

  /** Κλείνει την επεξεργασία και πετάει τις εντελώς άδειες γραμμές που έμειναν από γρήγορη καταχώριση. */
  const endEdit = () => {
    setEdit(null);
    if (session.current.table.rows.some((r) => r.every((c) => !c))) change((t) => { t.rows = t.rows.filter((r) => r.some((c) => c)); });
  };

  /** Τέλος επεξεργασίας κελιού: αποθήκευση και μετακίνηση στο επόμενο κελί αν ζητήθηκε. */
  const cellDone = (row, col, value, move) => {
    if (value !== null && value !== table.rows[row][col]) change((t) => { t.rows[row][col] = value.trim(); });
    if (!move || value === null) {
      endEdit();
      return;
    }
    const at = visible.indexOf(row);
    const last = table.columns.length - 1;
    let next = null;
    if (move === 'down') next = at + 1 < visible.length ? { row: visible[at + 1], col } : 'new';
    if (move === 'right') next = col < last ? { row, col: col + 1 } : at + 1 < visible.length ? { row: visible[at + 1], col: 0 } : 'new';
    if (move === 'left') next = col > 0 ? { row, col: col - 1 } : at > 0 ? { row: visible[at - 1], col: last } : { row, col };
    if (next === 'new') {
      // Enter ή Tab στο τελευταίο κελί: νέα γραμμή, για γρήγορη καταχώριση πολλών εγγραφών
      const filled = (value ?? table.rows[row][col]).trim() !== '' || table.rows[row].some((c) => c);
      if (!filled) {
        endEdit();
        return;
      }
      const index = session.current.table.rows.length;
      change((t) => t.rows.push(Array(t.columns.length).fill('')));
      setFilter('');
      setSort(null);
      next = { row: index, col: move === 'down' ? col : 0 };
    }
    setEdit(next);
  };

  const headerDone = (col, value) => {
    setEdit(null);
    if (value === null) return;
    const name = value.trim();
    if (col === table.columns.length) {
      if (!name) return;
      change((t) => {
        t.columns.push(name);
        for (const r of t.rows) r.push('');
      });
    } else if (name && name !== table.columns[col]) change((t) => { t.columns[col] = name; });
  };

  const removeColumn = async (col) => {
    const used = table.rows.some((r) => r[col]);
    if (table.columns.length === 1) return;
    if (used) {
      const ok = await dialog.confirm({ title: 'Διαγραφή στήλης', message: `Να διαγραφεί η στήλη "${table.columns[col]}" με όλα τα δεδομένα της;`, confirmText: 'Διαγραφή', danger: true });
      if (!ok) return;
    }
    setSort(null);
    change((t) => {
      t.columns.splice(col, 1);
      for (const r of t.rows) r.splice(col, 1);
    });
  };

  const cycleSort = (col) =>
    setSort((s) => (s?.col !== col ? { col, dir: 'asc' } : s.dir === 'asc' ? { col, dir: 'desc' } : null));

  return (
    <div className="table-page">
      <div className="table-bar">
        <input className="table-filter" placeholder="Φίλτρο σε όλες τις στήλες…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <span className="table-count">
          {visible.length === table.rows.length ? `${table.rows.length} εγγραφές` : `${visible.length} από ${table.rows.length}`}
        </span>
        <button type="button" className="primary" onClick={addRow}>＋ Γραμμή</button>
        <button type="button" onClick={() => setEdit({ header: table.columns.length })}>＋ Στήλη</button>
        <button type="button" onClick={() => setPasting(true)} title="Πολλές εγγραφές μαζί, π.χ. με αντιγραφή από Excel">Επικόλληση πολλών</button>
      </div>
      <div className="table-scroll" ref={bodyRef}>
        <table className="data-table">
          <thead>
            <tr>
              {table.columns.map((name, col) => (
                <th key={col} className={sort?.col === col ? 'sorted' : ''}>
                  {edit?.header === col ? (
                    <CellInput initial={name} onDone={(v) => headerDone(col, v)} />
                  ) : (
                    <div className="th-inner">
                      <button type="button" className="th-name" onClick={() => cycleSort(col)} title="Κλικ για ταξινόμηση">
                        {name}
                        <span className="sort-mark">{sort?.col === col ? (sort.dir === 'asc' ? '▲' : '▼') : ''}</span>
                      </button>
                      <button type="button" className="th-tool" title="Μετονομασία στήλης" onClick={() => setEdit({ header: col })}>✎</button>
                      <button type="button" className="th-tool" title="Διαγραφή στήλης" onClick={() => removeColumn(col)}>✕</button>
                    </div>
                  )}
                </th>
              ))}
              {edit?.header === table.columns.length && (
                <th>
                  <CellInput initial="" placeholder="Όνομα στήλης" onDone={(v) => headerDone(table.columns.length, v)} />
                </th>
              )}
              <th className="row-tools-col" />
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row} data-row={row} className={flash === row ? 'flash' : ''}>
                {table.columns.map((_, col) => {
                  const value = table.rows[row][col] || '';
                  const editing = edit?.row === row && edit.col === col;
                  const link = isUrl(value);
                  return (
                    <td key={col} className={editing ? 'editing' : ''} onClick={() => !editing && !link && setEdit({ row, col })}>
                      {editing ? (
                        <CellInput initial={value} onDone={(v, move) => cellDone(row, col, v, move)} />
                      ) : link ? (
                        <span className="cell-link">
                          <a href={value} target="_blank" rel="noreferrer" title={value}>{value.replace(/^https?:\/\//i, '')}</a>
                          <button type="button" className="cell-edit" title="Επεξεργασία" onClick={() => setEdit({ row, col })}>✎</button>
                        </span>
                      ) : (
                        <span className="cell-text" title={value.length > 60 ? value : undefined}>{value}</span>
                      )}
                    </td>
                  );
                })}
                {edit?.header === table.columns.length && <td />}
                <td className="row-tools-col">
                  <button
                    type="button"
                    className="row-delete"
                    title="Διαγραφή γραμμής"
                    onClick={() => {
                      setEdit(null);
                      change((t) => t.rows.splice(row, 1));
                    }}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!table.rows.length && <div className="empty small">Ο πίνακας είναι άδειος. Πρόσθεσε γραμμή με το "＋ Γραμμή" ή επικόλλησε πολλές μαζί.</div>}
        {table.rows.length > 0 && !visible.length && <div className="empty small">Καμία εγγραφή δεν ταιριάζει με το φίλτρο.</div>}
      </div>
      {pasting && (
        <PasteDialog
          columns={table.columns}
          onClose={() => setPasting(false)}
          onAdd={(rows) => {
            setPasting(false);
            if (!rows.length) return;
            change((t) => {
              const width = Math.max(t.columns.length, ...rows.map((r) => r.length));
              while (t.columns.length < width) t.columns.push(`Στήλη ${t.columns.length + 1}`);
              for (const r of [...t.rows, ...rows]) while (r.length < width) r.push('');
              t.rows.push(...rows);
            });
            ui.toast(`Προστέθηκαν ${rows.length} εγγραφές`);
          }}
        />
      )}
    </div>
  );
}

function PasteDialog({ columns, onClose, onAdd }) {
  const [text, setText] = useState('');
  const rows = useMemo(() => parsePasted(text, columns), [text, columns]);
  return (
    <Modal title="Επικόλληση πολλών εγγραφών" onClose={onClose}>
      <p className="note">
        Μία εγγραφή ανά γραμμή. Οι στήλες χωρίζονται με tab, όπως όταν αντιγράφεις κελιά από το Excel, με τη σειρά: {columns.join(', ')}.
        Μια γραμμή που είναι μόνο διεύθυνση μπαίνει στη στήλη των URL.
      </p>
      <textarea className="paste-area" autoFocus rows={10} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
      <div className="modal-actions">
        <span className="note">{rows.length ? `${rows.length} εγγραφές έτοιμες` : ''}</span>
        <button type="button" onClick={onClose}>Άκυρο</button>
        <button type="button" className="primary" disabled={!rows.length} onClick={() => onAdd(rows)}>Προσθήκη</button>
      </div>
    </Modal>
  );
}
