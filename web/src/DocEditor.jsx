import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { mdToDoc, docToMd } from '../../shared/markdown.js';
import { KINDS, KIND_EMOJI, KIND_LABELS, STATUSES, STATUS_LABELS } from '../../shared/rows.js';
import {
  buildExtensions,
  cycleCheckbox,
  togglePriority,
  mapRows,
  currentRow,
  ensureRowId,
  setFollowUp,
  setDue,
  promptLink,
  insertDays,
  posForLine,
  posForRow,
  posForHeading,
  rowKey,
} from './extensions.js';
import { subscribe, fileListeners, flushers, toggleTimer, ui, setSaveState, useStore, today } from './store.js';
import { api } from './api.js';
import { NoteIcon } from './icons.jsx';
import { isoWeek, toDate } from '../../shared/dates.js';

const COLORS = ['#d0342c', '#d9730d', '#1f8a4c', '#1d6fd6', '#8e44ad', '#7a7f87'];

const WEEKDAYS = ['Κυριακή', 'Δευτέρα', 'Τρίτη', 'Τετάρτη', 'Πέμπτη', 'Παρασκευή', 'Σάββατο'];

/** Φέρνει ένα πρότυπο, συμπληρώνει τα {{πεδία}} και το βάζει στη θέση του δρομέα. */
async function insertTemplate(editor, path, title) {
  try {
    const { content } = await api.page(path);
    const date = today();
    const values = { date, weekday: WEEKDAYS[toDate(date).getDay()], week: isoWeek(date), title: title || '' };
    const text = content
      .replace(/\{\{(\w+)\}\}/g, (all, key) => values[key] ?? all)
      .replace(/[ \t]\^[a-z0-9]{4,12}$/gm, '');
    editor.chain().focus().insertContent(mdToDoc(text).content).run();
  } catch (err) {
    ui.toast(err.message);
  }
}

function Toolbar({ editor, compact, templates, title }) {
  const dateRef = useRef(null);
  const dueRef = useRef(null);
  if (!editor) return null;
  const row = currentRow(editor);
  const attrs = row?.node.attrs || {};
  const btn = (label, title, active, onClick, cls = '') => (
    <button
      type="button"
      className={`tb ${cls} ${active ? 'active' : ''}`}
      title={title}
      onMouseDown={(e) => {
        e.preventDefault();
        onClick();
      }}
    >
      {label}
    </button>
  );
  const chain = () => editor.chain().focus();
  return (
    <div className="toolbar">
      {btn('B', 'Έντονα (Ctrl+B)', editor.isActive('bold'), () => chain().toggleBold().run(), 'tb-b')}
      {btn('I', 'Πλάγια (Ctrl+I)', editor.isActive('italic'), () => chain().toggleItalic().run(), 'tb-i')}
      {btn('U', 'Υπογράμμιση (Ctrl+U)', editor.isActive('underline'), () => chain().toggleUnderline().run(), 'tb-u')}
      {btn('S', 'Διαγραφή', editor.isActive('strike'), () => chain().toggleStrike().run(), 'tb-s')}
      {btn('</>', 'Κώδικας', editor.isActive('code'), () => chain().toggleCode().run())}
      {btn('🖍', 'Highlight', editor.isActive('highlight'), () => chain().toggleHighlight().run())}
      <span className="swatches" title="Χρώμα κειμένου">
        <button type="button" className="swatch none" title="Χωρίς χρώμα" onMouseDown={(e) => { e.preventDefault(); chain().unsetColor().run(); }} />
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            className={`swatch ${editor.isActive('textStyle', { color: c }) ? 'active' : ''}`}
            style={{ background: c }}
            title={c}
            onMouseDown={(e) => {
              e.preventDefault();
              chain().setColor(c).run();
            }}
          />
        ))}
      </span>
      {btn('🔗', 'Link (Ctrl+K)', editor.isActive('link'), () => promptLink(editor))}
      {!compact && <span className="sep" />}
      {!compact && btn('H1', 'Επικεφαλίδα 1', editor.isActive('heading', { level: 1 }), () => chain().toggleHeading({ level: 1 }).run())}
      {!compact && btn('H2', 'Επικεφαλίδα 2', editor.isActive('heading', { level: 2 }), () => chain().toggleHeading({ level: 2 }).run())}
      {!compact && btn('H3', 'Επικεφαλίδα 3', editor.isActive('heading', { level: 3 }), () => chain().toggleHeading({ level: 3 }).run())}
      {btn('•', 'Κουκκίδες', editor.isActive('bulletList'), () => chain().toggleBulletList().run())}
      {btn('1.', 'Αρίθμηση', editor.isActive('orderedList'), () => chain().toggleOrderedList().run())}
      {btn('{ }', 'Μπλοκ κώδικα', editor.isActive('codeBlock'), () => chain().toggleCodeBlock().run())}
      <span className="sep" />
      {btn('☑', 'Κατάσταση: επόμενη (Ctrl+1)', !!attrs.status, () => cycleCheckbox(editor))}
      {btn('!', 'Προτεραιότητα (Ctrl+2)', !!attrs.priority, () => togglePriority(editor), 'tb-prio')}
      {!compact && (
        <>
      <select
        className="tb-select"
        title="Τύπος γραμμής (Ctrl+3)"
        value={attrs.kind || ''}
        disabled={!row}
        onChange={(e) => {
          mapRows(editor, () => ({ kind: e.target.value || null }));
          editor.commands.focus();
        }}
      >
        <option value="">Task</option>
        {KINDS.map((k) => (
          <option key={k} value={k}>
            {KIND_EMOJI[k]} {KIND_LABELS[k]}
          </option>
        ))}
      </select>
      <select
        className="tb-select"
        title="Κατάσταση"
        value={attrs.status || ''}
        disabled={!row}
        onChange={(e) => {
          mapRows(editor, () => ({ status: e.target.value || null }));
          editor.commands.focus();
        }}
      >
        <option value="">Χωρίς κατάσταση</option>
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      {btn('⏰', 'Ημερομηνία follow-up', false, () => dateRef.current?.showPicker?.())}
      <input
        ref={dateRef}
        type="date"
        className="hidden-date"
        tabIndex={-1}
        onChange={(e) => {
          setFollowUp(editor, e.target.value);
          e.target.value = '';
          editor.commands.focus();
        }}
      />
      {btn('🎯', 'Προθεσμία (due date)', false, () => dueRef.current?.showPicker?.())}
      <input
        ref={dueRef}
        type="date"
        className="hidden-date"
        tabIndex={-1}
        onChange={(e) => {
          setDue(editor, e.target.value);
          e.target.value = '';
          editor.commands.focus();
        }}
      />
      {btn('▶', 'Χρονόμετρο για αυτή τη γραμμή', false, () => {
        const r = ensureRowId(editor);
        if (r) toggleTimer(r.id, r.text);
      })}
      {btn(<NoteIcon />, 'Σημειώσεις γραμμής', false, () => {
        const r = ensureRowId(editor);
        if (r) ui.openNote(r.id, r.text);
      })}
      {btn('＋Ημέρα', 'Νέα ημέρα: η επόμενη ημερομηνία ως επικεφαλίδα', false, () => insertDays(editor, 'day', title), 'tb-wide')}
      {btn('＋Εβδομάδα', 'Νέα εβδομάδα: οι εργάσιμες ημέρες ως την Παρασκευή, με διαχωριστικό', false, () => insertDays(editor, 'week', title), 'tb-wide')}
      {templates.length > 0 && (
        <select
          className="tb-select"
          title="Εισαγωγή προτύπου στη θέση του δρομέα"
          value=""
          onChange={(e) => e.target.value && insertTemplate(editor, e.target.value, title)}
        >
          <option value="">Πρότυπο…</option>
          {templates.map((t) => (
            <option key={t.path} value={t.path}>{t.name}</option>
          ))}
        </select>
      )}
        </>
      )}
    </div>
  );
}

/**
 * Editor ενός Markdown εγγράφου.
 * source: { key, load(): {content, version}, save(content, baseVersion, options): {version} }
 * jump: { line?, rowId?, nonce } για μετάβαση σε γραμμή.
 */
export default function DocEditor({ source, jump, compact = false, title = '', allowTemplates = false }) {
  const tree = useStore((s) => s.tree);
  const templates = allowTemplates ? (tree.find((n) => n.name === 'Templates')?.tabs || []).flatMap((t) => t.pages).filter((p) => p.type !== 'table') : [];
  const [status, setStatusLocal] = useState('loading');
  const setStatus = (next) => {
    setStatusLocal(next);
    setSaveState(source.key, next);
  };
  const [conflict, setConflict] = useState(null);
  const session = useRef({ baseline: null, current: null, version: null, timer: null, saving: false, again: false, loaded: false });
  const extensions = useMemo(() => buildExtensions(), []);

  const save = async (options = {}) => {
    const s = session.current;
    if (!s.loaded || s.current === s.baseline) return;
    if (s.saving) {
      s.again = true;
      return;
    }
    const md = s.current;
    s.saving = true;
    setStatus('saving');
    try {
      const result = await source.save(md, s.version, options);
      s.version = result.version;
      s.baseline = md;
      setStatus('saved');
      setConflict(null);
    } catch (err) {
      if (err.status === 409) {
        try {
          setConflict(await source.load());
        } catch {
          setStatus('error');
        }
      } else {
        setStatus('error');
        ui.toast(`Η αποθήκευση απέτυχε: ${err.message}`);
      }
    } finally {
      s.saving = false;
      if (s.again) {
        s.again = false;
        save();
      }
    }
  };

  const editor = useEditor({
    extensions,
    shouldRerenderOnTransaction: true,
    editorProps: { attributes: { class: 'doc', spellcheck: 'false' } },
    onUpdate: ({ editor: ed }) => {
      const s = session.current;
      if (!s.loaded) return;
      s.current = docToMd(ed.getJSON());
      if (s.current === s.baseline) return;
      setStatus('dirty');
      clearTimeout(s.timer);
      s.timer = setTimeout(save, 500);
    },
  });

  const apply = (disk) => {
    const s = session.current;
    const pos = editor.state.selection.from;
    // η φόρτωση δεν μπαίνει στο ιστορικό, ώστε το undo να μην αδειάζει τη σελίδα
    editor.chain().setMeta('addToHistory', false).setContent(mdToDoc(disk.content), { emitUpdate: false }).run();
    s.baseline = s.current = docToMd(editor.getJSON());
    s.version = disk.version;
    s.loaded = true;
    try {
      editor.commands.setTextSelection(Math.min(pos, editor.state.doc.content.size));
    } catch {
      // η παλιά θέση δεν υπάρχει πια
    }
    setStatus('saved');
    setConflict(null);
  };

  // φόρτωση, εξωτερικές αλλαγές, αποθήκευση στο κλείσιμο
  useEffect(() => {
    if (!editor) return undefined;
    let alive = true;
    const s = session.current;
    source
      .load()
      .then((disk) => {
        if (!alive) return;
        apply(disk);
        // έτοιμο για πληκτρολόγηση χωρίς κλικ
        if (!jump) editor.commands.focus(compact ? 'end' : 'start');
      })
      .catch((err) => {
        if (alive) setStatus('error');
        ui.toast(err.message);
      });

    const onFiles = async (event) => {
      if (!source.matches(event) || !s.loaded || s.saving) return;
      try {
        const disk = await source.load();
        if (!alive || disk.version === s.version) return;
        if (s.current === s.baseline) apply(disk);
        else setConflict(disk);
      } catch {
        // η σελίδα σβήστηκε ή μετονομάστηκε: το χειρίζεται το App
      }
    };
    fileListeners.add(onFiles);

    const flush = async () => {
      clearTimeout(s.timer);
      if (s.loaded && s.current !== s.baseline) {
        const md = s.current;
        const result = await source.save(md, s.version, { keepalive: true }).catch(() => null);
        if (result) {
          s.version = result.version;
          s.baseline = md;
          if (alive && s.current === md) setStatus('saved');
        }
      }
    };
    flushers.add(flush);
    window.addEventListener('beforeunload', flush);

    // τα widgets διαβάζουν χρόνους και σημειώσεις από το store
    const unsubscribe = subscribe(() => {
      if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta('refresh', true));
    });

    return () => {
      alive = false;
      flush();
      setSaveState(source.key, null);
      fileListeners.delete(onFiles);
      flushers.delete(flush);
      window.removeEventListener('beforeunload', flush);
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  // μετάβαση σε γραμμή
  useEffect(() => {
    if (!editor || status === 'loading' || !jump) return;
    const pos = jump.rowId ? posForRow(editor.state.doc, jump.rowId) : jump.heading ? posForHeading(editor.state.doc, jump.heading) : null;
    const target = pos ?? (jump.line != null ? posForLine(editor.state.doc, jump.line) : null);
    if (target == null) return;
    editor.commands.setTextSelection(target + 1);
    const dom = editor.view.nodeDOM(target);
    dom?.scrollIntoView?.({ block: 'center' });
    editor.view.dispatch(editor.state.tr.setMeta(rowKey, { flash: target }));
    setTimeout(() => {
      if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(rowKey, { flash: null }));
    }, 1800);
    if (!jump.noFocus) editor.commands.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, jump?.nonce, status === 'loading']);

  return (
    <div className={`editor ${compact ? 'compact' : ''}`}>
      <div className="editor-head">
        <Toolbar editor={editor} compact={compact} templates={templates} title={title} />
      </div>
      {conflict && (
        <div className="conflict">
          Το αρχείο άλλαξε στον δίσκο ενώ είχες μη αποθηκευμένες αλλαγές.
          <button type="button" onClick={() => apply(conflict)}>Φόρτωση από τον δίσκο</button>
          <button
            type="button"
            onClick={() => {
              session.current.version = conflict.version;
              setConflict(null);
              save({ force: true });
            }}
          >
            Κράτα τις δικές μου
          </button>
        </div>
      )}
      <div
        className="editor-body"
        onMouseDown={(e) => {
          if (e.target !== e.currentTarget || !editor) return;
          e.preventDefault();
          const box = editor.view.dom.getBoundingClientRect();
          const left = Math.min(box.right - 2, Math.max(box.left + 2, e.clientX));
          const at = e.clientY > box.bottom ? null : editor.view.posAtCoords({ left, top: Math.max(box.top + 2, e.clientY) });
          if (at) editor.chain().focus().setTextSelection(at.pos).run();
          else editor.commands.focus('end');
        }}
      >
        {editor && status !== 'loading' && editor.isEmpty && templates.length > 0 && (
          <div className="template-chips">
            Ξεκίνα από πρότυπο:
            {templates.map((t) => (
              <button type="button" key={t.path} onMouseDown={(e) => { e.preventDefault(); insertTemplate(editor, t.path, title); }}>
                {t.name}
              </button>
            ))}
          </div>
        )}
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
