import { useEffect, useMemo, useRef, useState } from 'react';
import DocEditor from './DocEditor.jsx';
import { api } from './api.js';
import { NoteIcon } from './icons.jsx';
import { ui, refresh } from './store.js';

function useEscape(onClose) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
}

const ICONS = { page: '📄', person: '👤', line: '·', table: '▦', note: '💬' };
const STATUS_ICONS = { todo: '☐', doing: '◐', waiting: '⏸', backlog: '▫', done: '☑' };

export function Palette({ onClose }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [index, setIndex] = useState(0);
  const [pos, setPos] = useState(() => ({ x: Math.max(16, Math.round(window.innerWidth / 2 - 330)), y: Math.round(window.innerHeight * 0.1) }));
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const previewed = useRef(false);
  useEscape(onClose);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return undefined;
    }
    let alive = true;
    const t = setTimeout(() => {
      api.search(query).then((r) => {
        if (!alive) return;
        setResults(r);
        setIndex(0);
      });
    }, 120);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query]);

  useEffect(() => {
    listRef.current?.children[index]?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  /** Πηγαίνει στο αποτέλεσμα. Στην προεπισκόπηση το πλαίσιο μένει ανοιχτό και κρατά την εστίαση. */
  const show = (r, preview) => {
    if (!r) return;
    const replace = previewed.current;
    previewed.current = true;
    if (r.type === 'person') ui.openPerson(r.handle, { replace });
    else if (r.type === 'table') ui.openPage(r.path, { row: r.row, replace });
    else if (r.type === 'note') {
      // η σημείωση ανήκει σε γραμμή: πάμε στη γραμμή και, στο τελικό άνοιγμα, ανοίγουμε και τη σημείωση
      ui.openPage(r.path, { rowId: r.id, line: r.line, noFocus: preview, replace });
      if (!preview) ui.openNote(r.id, r.detail);
    }
    else ui.openPage(r.path, { line: r.type === 'line' ? r.line : 0, noFocus: preview, replace });
    if (preview) setTimeout(() => inputRef.current?.focus(), 200);
    else onClose();
  };
  const select = (i) => {
    const next = Math.max(0, Math.min(results.length - 1, i));
    setIndex(next);
    show(results[next], true);
  };

  const drag = (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    const start = { x: e.clientX - pos.x, y: e.clientY - pos.y };
    const move = (ev) =>
      setPos({
        x: Math.max(0, Math.min(window.innerWidth - 120, ev.clientX - start.x)),
        y: Math.max(0, Math.min(window.innerHeight - 60, ev.clientY - start.y)),
      });
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  return (
    <div className="palette search-panel" style={{ left: pos.x, top: pos.y }}>
      <div className="search-head" onMouseDown={drag} title="Σύρε για μετακίνηση">
        <span>Αναζήτηση</span>
        <small>βέλη ή κλικ: προεπισκόπηση · Enter ή διπλό κλικ: άνοιγμα</small>
        <button type="button" title="Κλείσιμο (Esc)" onClick={onClose}>✕</button>
      </div>
      <input
        ref={inputRef}
        autoFocus
        value={query}
        placeholder="Αναζήτηση σε σελίδες, tasks, links, επαφές…"
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            select(index + 1);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            select(index - 1);
          } else if (e.key === 'Enter') show(results[index], false);
        }}
      />
      <div className="palette-list" ref={listRef}>
        {results.map((r, i) => (
          <button
            type="button"
            key={`${r.type}:${r.id || ''}:${r.path || r.handle}:${r.line ?? r.row ?? ''}`}
            className={i === index ? 'active' : ''}
            onClick={() => select(i)}
            onDoubleClick={() => show(r, false)}
          >
            <span className="pal-icon">{r.status ? STATUS_ICONS[r.status] : ICONS[r.type]}</span>
            <span className="pal-text">{r.text || '(κενό)'}</span>
            <span className="pal-detail">
              {r.type === 'person'
                ? `@${r.handle}${r.detail ? ` · ${r.detail}` : ''}`
                : `${(r.type === 'table' || r.type === 'note') && r.detail ? `${r.detail.slice(0, 60)} · ` : ''}${r.path.replace(/\.(md|table\.json)$/, '').replaceAll('/', ' › ')}`}
            </span>
          </button>
        ))}
        {query.trim() && !results.length && <div className="palette-empty">Δεν βρέθηκε κάτι.</div>}
      </div>
    </div>
  );
}

export function Modal({ title, onClose, children }) {
  useEscape(onClose);
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

export function CaptureDialog({ onClose }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  useEscape(onClose);
  const submit = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const result = await api.capture(text);
      await refresh('tree');
      ui.toast('Προστέθηκε στη σημερινή ημέρα του journal');
      onClose();
      return result;
    } catch (err) {
      ui.toast(err.message);
      setBusy(false);
      return null;
    }
  };
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          value={text}
          placeholder="Νέο task για σήμερα, π.χ. Απάντηση στον @nikos για το budget #finance"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
        <div className="palette-hint">Enter για καταχώριση στο journal · Esc για ακύρωση</div>
      </div>
    </div>
  );
}

export function NoteWindow({ note, onClose, onFocus }) {
  const [pos, setPos] = useState({ x: note.x, y: note.y });
  const source = useMemo(
    () => ({
      key: `note:${note.id}`,
      load: () => api.note(note.id),
      save: async (content, _base, options) => {
        const result = await api.saveNote(note.id, content, options);
        refresh('notes');
        return result;
      },
      matches: (event) => event.notes.includes(note.id),
    }),
    [note.id],
  );

  const drag = (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    onFocus();
    const start = { x: e.clientX - pos.x, y: e.clientY - pos.y };
    const move = (ev) =>
      setPos({
        x: Math.max(0, Math.min(window.innerWidth - 80, ev.clientX - start.x)),
        y: Math.max(0, Math.min(window.innerHeight - 40, ev.clientY - start.y)),
      });
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  return (
    <div className="note-window" style={{ left: pos.x, top: pos.y, zIndex: 50 + note.z }} onMouseDownCapture={onFocus}>
      <div className="note-head" onMouseDown={drag}>
        <span className="note-title"><NoteIcon /> {note.title || 'Σημειώσεις'}</span>
        <button type="button" title="Κλείσιμο" onClick={onClose}>✕</button>
      </div>
      <DocEditor source={source} compact />
    </div>
  );
}
