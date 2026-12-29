import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { NoteIcon } from './icons.jsx';
import { useStore, ui, today, fold, toggleTimer, setTime } from './store.js';
import { STATUSES, STATUS_LABELS, KIND_EMOJI, formatMinutes, durationInput } from '../../shared/rows.js';

const LIST_ORDER = ['doing', 'todo', 'waiting', 'backlog', 'done'];

function useLocal(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => localStorage.setItem(key, JSON.stringify(value)), [key, value]);
  return [value, setValue];
}

function weekEnd() {
  const d = new Date();
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function weekStart() {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function Chips({ row }) {
  const t = today();
  const hasNote = useStore((s) => s.noteIds).has(row.id);
  return (
    <>
      {hasNote && (
        <button type="button" className="note-chip" title="Η γραμμή έχει σημειώσεις" onClick={(e) => { e.stopPropagation(); ui.openNote(row.id, row.text); }}>
          <NoteIcon />
        </button>
      )}
      {row.due && <span className={`tok tok-deadline ${row.due < t && row.status !== 'done' ? 'overdue' : ''}`} title="Προθεσμία">🎯{row.due}</span>}
      {row.followUp && <span className={`tok tok-due ${row.followUp < t ? 'overdue' : ''}`} title="Follow-up">⏰{row.followUp}</span>}
      {row.labels.map((l) => (
        <span key={l} className="tok tok-label">#{l}</span>
      ))}
    </>
  );
}

function cleanText(row) {
  // τα tokens εμφανίζονται ως chips, οπότε τα αφαιρούμε από το κείμενο
  return row.text
    .replace(/[⏰🎯]\s?\d{4}-\d{2}-\d{2}/gu, '')
    .replace(/(^|\s)#[\p{L}][\p{L}\p{N}_-]*/gu, '$1')
    .replace(/\s+/g, ' ')
    .trim() || row.text;
}

function TimeControls({ row, time }) {
  const total = time.totals[row.id] || 0;
  const active = time.active?.id === row.id;
  const [editing, setEditing] = useState(false);
  const current = total ? durationInput(total) : '';
  const finish = async (value, commit) => {
    setEditing(false);
    if (commit && value.trim() !== '' && value.trim() !== current) await setTime(row.id, value.trim());
  };
  return (
    <span className="task-time" onClick={(e) => e.stopPropagation()}>
      {editing ? (
        <input
          className="rt-input"
          autoFocus
          defaultValue={current}
          placeholder="λεπτά"
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') finish(e.target.value, true);
            else if (e.key === 'Escape') finish('', false);
          }}
          onBlur={(e) => finish(e.target.value, true)}
        />
      ) : (
        <button type="button" className={`rt-time ${total ? '' : 'empty'}`} title="Χρόνος: κλικ για να γράψεις το σύνολο (π.χ. 10, 1h30m, 1:30)" onClick={() => setEditing(true)}>
          {total ? formatMinutes(total) : '⏱'}
        </button>
      )}
      <button
        type="button"
        className={`rt-timer ${active ? 'active' : ''}`}
        title={active ? 'Διακοπή χρονομέτρου' : 'Έναρξη χρονομέτρου'}
        onClick={(e) => { e.stopPropagation(); toggleTimer(row.id, row.text); }}
      >
        {active ? '■' : '▶'}
      </button>
    </span>
  );
}

export default function TasksView() {
  const tick = useStore((s) => s.tick);
  const time = useStore((s) => s.time);
  const [data, setData] = useState({ rows: [], labels: [] });
  const [mode, setMode] = useLocal('tasks.mode', 'list');
  const [statuses, setStatuses] = useLocal('tasks.statuses', ['doing', 'todo', 'waiting', 'backlog']);
  const [range, setRange] = useLocal('tasks.range', 'all');
  const [label, setLabel] = useState('');
  const [person, setPerson] = useState('');
  const [text, setText] = useState('');
  const [dragOver, setDragOver] = useState(null);
  const focusId = useRef(null);
  const boardRef = useRef(null);

  useEffect(() => {
    let alive = true;
    api.rows().then((d) => alive && setData(d)).catch((err) => ui.toast(err.message));
    return () => {
      alive = false;
    };
  }, [tick]);

  useEffect(() => {
    if (!focusId.current) return;
    boardRef.current?.querySelector(`[data-card="${focusId.current}"]`)?.focus();
    focusId.current = null;
  });

  const people = useMemo(() => [...new Set(data.rows.flatMap((r) => r.people))].sort(), [data.rows]);

  const filtered = useMemo(() => {
    const t = today();
    const [ws, we] = [weekStart(), weekEnd()];
    const needle = fold(text.trim());
    return data.rows
      .filter((r) => {
        if (label && !r.labels.includes(label)) return false;
        if (person && !r.people.includes(person)) return false;
        if (needle && !fold(`${r.text} ${r.path}`).includes(needle)) return false;
        if (range === 'today') return r.day === t || (r.followUp && r.followUp <= t) || (r.due && r.due <= t);
        if (range === 'week') return (r.day && r.day >= ws && r.day <= we) || (r.followUp && r.followUp <= we) || (r.due && r.due <= we);
        return true;
      })
      .sort(
        (a, b) =>
          Number(b.priority) - Number(a.priority) ||
          (a.due || a.followUp || '9').localeCompare(b.due || b.followUp || '9') ||
          (b.day || '').localeCompare(a.day || '') ||
          a.path.localeCompare(b.path) ||
          a.line - b.line,
      );
  }, [data.rows, label, person, text, range]);

  const setStatus = async (row, status) => {
    if (row.status === status) return;
    setData((d) => ({ ...d, rows: d.rows.map((r) => (r.id === row.id ? { ...r, status } : r)) }));
    try {
      await api.updateRow(row.id, status);
    } catch (err) {
      ui.toast(err.message);
      api.rows().then(setData);
    }
  };

  const open = (row) => ui.openPage(row.path, { rowId: row.id, line: row.line });
  const where = (row) => {
    const parts = row.path.slice(0, -3).split('/');
    if (parts[0] === 'Journal') return `Journal · ${row.day || parts[2]}`;
    return `${parts[0]} › ${parts[2]}${row.day ? ` · ${row.day}` : ''}`;
  };

  const Check = ({ row }) => (
    <span
      className="row-check"
      data-status={row.status}
      title={STATUS_LABELS[row.status]}
      onClick={(e) => {
        e.stopPropagation();
        setStatus(row, row.status === 'done' ? 'todo' : 'done');
      }}
    />
  );

  const cardKeys = (e, row) => {
    const i = STATUSES.indexOf(row.status);
    const move = (to) => {
      if (to < 0 || to >= STATUSES.length) return;
      e.preventDefault();
      focusId.current = row.id;
      setStatus(row, STATUSES[to]);
    };
    if (e.key === ']' || e.key === 'ArrowRight') move(i + 1);
    else if (e.key === '[' || e.key === 'ArrowLeft') move(i - 1);
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) move(STATUSES.indexOf('done'));
    else if (e.key === 'Enter') open(row);
  };

  return (
    <div className="tasks">
      <div className="tasks-bar">
        <div className="segmented">
          <button type="button" className={mode === 'list' ? 'active' : ''} onClick={() => setMode('list')}>Λίστα</button>
          <button type="button" className={mode === 'kanban' ? 'active' : ''} onClick={() => setMode('kanban')}>Kanban</button>
        </div>
        <div className="segmented">
          {[['all', 'Όλα'], ['today', 'Σήμερα'], ['week', 'Εβδομάδα']].map(([k, l]) => (
            <button type="button" key={k} className={range === k ? 'active' : ''} onClick={() => setRange(k)}>{l}</button>
          ))}
        </div>
        <input className="filter-text" placeholder="Φίλτρο κειμένου…" value={text} onChange={(e) => setText(e.target.value)} />
        <select value={label} onChange={(e) => setLabel(e.target.value)}>
          <option value="">Όλα τα labels</option>
          {data.labels.map((l) => <option key={l} value={l}>#{l}</option>)}
        </select>
        <select value={person} onChange={(e) => setPerson(e.target.value)}>
          <option value="">Όλα τα άτομα</option>
          {people.map((p) => <option key={p} value={p}>@{p}</option>)}
        </select>
        {mode === 'list' && (
          <div className="status-filter">
            {LIST_ORDER.map((s) => (
              <button
                type="button"
                key={s}
                className={statuses.includes(s) ? 'active' : ''}
                onClick={() => setStatuses(statuses.includes(s) ? statuses.filter((x) => x !== s) : [...statuses, s])}
              >
                {STATUS_LABELS[s]}
              </button>
            ))}
          </div>
        )}
      </div>

      {mode === 'list' ? (
        <div className="task-list">
          {LIST_ORDER.filter((s) => statuses.includes(s)).map((s) => {
            const rows = filtered.filter((r) => r.status === s);
            if (!rows.length) return null;
            return (
              <section key={s}>
                <h3>{STATUS_LABELS[s]} <small>{rows.length}</small></h3>
                {rows.map((row) => (
                  <div key={row.id} className={`task ${row.status}`} onClick={() => open(row)}>
                    <Check row={row} />
                    <span className="task-main">
                      {row.priority && <span className="row-prio">!</span>}
                      {row.kind && <span className="row-kind">{KIND_EMOJI[row.kind]}</span>}
                      <span className="task-text">{cleanText(row)}</span>
                      <Chips row={row} />
                    </span>
                    <span className="task-where">{where(row)}</span>
                    <TimeControls row={row} time={time} />
                    <select
                      className="task-status"
                      value={row.status}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setStatus(row, e.target.value)}
                    >
                      {STATUSES.map((x) => <option key={x} value={x}>{STATUS_LABELS[x]}</option>)}
                    </select>
                  </div>
                ))}
              </section>
            );
          })}
          {!filtered.some((r) => statuses.includes(r.status)) && <div className="empty">Δεν υπάρχουν tasks με αυτά τα φίλτρα.</div>}
        </div>
      ) : (
        <div className="board" ref={boardRef}>
          {STATUSES.map((s) => {
            const rows = filtered.filter((r) => r.status === s);
            const shown = s === 'done' ? rows.slice(0, 30) : rows;
            return (
              <div
                key={s}
                className={`column ${dragOver === s ? 'over' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(s);
                }}
                onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setDragOver(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(null);
                  const row = data.rows.find((r) => r.id === e.dataTransfer.getData('text/plain'));
                  if (row) setStatus(row, s);
                }}
              >
                <h3>{STATUS_LABELS[s]} <small>{rows.length}</small></h3>
                <div className="cards">
                  {shown.map((row) => (
                    <div
                      key={row.id}
                      data-card={row.id}
                      className={`card ${row.status}`}
                      tabIndex={0}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', row.id);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDoubleClick={() => open(row)}
                      onKeyDown={(e) => cardKeys(e, row)}
                      title="Διπλό κλικ για άνοιγμα · [ και ] για μετακίνηση · Ctrl+Enter για done"
                    >
                      <div className="card-text">
                        {row.priority && <span className="row-prio">!</span>}
                        {row.kind && <span className="row-kind">{KIND_EMOJI[row.kind]}</span>}
                        {cleanText(row)}
                      </div>
                      <div className="card-chips"><Chips row={row} /></div>
                      <div className="card-foot">
                        <span className="task-where">{where(row)}</span>
                        <TimeControls row={row} time={time} />
                      </div>
                    </div>
                  ))}
                  {rows.length > shown.length && <div className="more">+{rows.length - shown.length} ακόμη</div>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
