import { useEffect, useMemo, useRef, useState } from 'react';
import DocEditor from './DocEditor.jsx';
import { api } from './api.js';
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

const ICONS = { page: '📄', person: '👤', line: '·' };
const STATUS_ICONS = { todo: '☐', doing: '◐', waiting: '⏸', backlog: '▫', done: '☑' };

export function Palette({ onClose }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [index, setIndex] = useState(0);
  const listRef = useRef(null);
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

  const open = (r) => {
    if (!r) return;
    onClose();
    if (r.type === 'person') ui.openPerson(r.handle);
    else ui.openPage(r.path, r.type === 'line' ? { line: r.line } : {});
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          value={query}
          placeholder="Αναζήτηση σε σελίδες, tasks, links, επαφές…"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setIndex((i) => Math.min(results.length - 1, i + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setIndex((i) => Math.max(0, i - 1));
            } else if (e.key === 'Enter') open(results[index]);
          }}
        />
        <div className="palette-list" ref={listRef}>
          {results.map((r, i) => (
            <button
              type="button"
              key={`${r.type}:${r.path || r.handle}:${r.line ?? ''}`}
              className={i === index ? 'active' : ''}
              onMouseEnter={() => setIndex(i)}
              onClick={() => open(r)}
            >
              <span className="pal-icon">{r.status ? STATUS_ICONS[r.status] : ICONS[r.type]}</span>
              <span className="pal-text">{r.text || '(κενό)'}</span>
              <span className="pal-detail">
                {r.type === 'person' ? `@${r.handle}${r.detail ? ` · ${r.detail}` : ''}` : r.path.slice(0, -3).replaceAll('/', ' › ')}
              </span>
            </button>
          ))}
          {query.trim() && !results.length && <div className="palette-empty">Δεν βρέθηκε κάτι.</div>}
        </div>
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
        <span className="note-title">☰ {note.title || 'Σημειώσεις'}</span>
        <button type="button" title="Κλείσιμο" onClick={onClose}>✕</button>
      </div>
      <DocEditor source={source} compact />
    </div>
  );
}
