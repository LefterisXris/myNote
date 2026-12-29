import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { dialog } from './dialog.jsx';
import { useStore, refresh, ui, fold, setSaveState } from './store.js';
import { KIND_EMOJI } from '../../shared/rows.js';

const FIELDS = [
  ['name', 'Όνομα'],
  ['role', 'Ρόλος'],
  ['team', 'Ομάδα'],
  ['company', 'Εταιρεία'],
  ['email', 'Email'],
  ['phone', 'Τηλέφωνο'],
  ['areas', 'Τομείς ευθύνης (π.χ. Azure, Άδειες, CI/CD)'],
];
const STATUS_ICONS = { todo: '☐', doing: '◐', waiting: '⏸', backlog: '▫', done: '☑' };

function PersonCard({ handle }) {
  const tick = useStore((s) => s.tick);
  const [person, setPerson] = useState(null);
  const setSaved = (ok) => setSaveState(`person:${handle}`, ok ? null : 'dirty');
  const timer = useRef(null);
  const latest = useRef(null);

  useEffect(() => {
    let alive = true;
    api
      .person(handle)
      .then((p) => {
        if (!alive) return;
        // δεν πατάμε πάνω σε ό,τι πληκτρολογεί ο χρήστης εκείνη τη στιγμή
        setPerson((current) => (current && latest.current ? { ...current, mentions: p.mentions } : p));
      })
      .catch((err) => ui.toast(err.message));
    return () => {
      alive = false;
    };
  }, [handle, tick]);

  const flush = async () => {
    clearTimeout(timer.current);
    if (!latest.current) return;
    const data = latest.current;
    latest.current = null;
    try {
      await api.savePerson(data);
      setSaved(true);
      refresh('people');
    } catch (err) {
      ui.toast(err.message);
    }
  };
  useEffect(() => () => { flush().then(() => setSaved(true)); }, [handle]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!person) return <div className="empty">Φόρτωση…</div>;

  const change = (field, value) => {
    const next = { ...person, [field]: value };
    setPerson(next);
    const { mentions: _m, ...data } = next;
    latest.current = data;
    setSaved(false);
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 600);
  };

  const remove = async () => {
    const ok = await dialog.confirm({ title: 'Διαγραφή επαφής', message: `Να διαγραφεί η επαφή @${handle};`, confirmText: 'Διαγραφή', danger: true });
    if (!ok) return;
    latest.current = null;
    await api.removePerson(handle).catch((err) => ui.toast(err.message));
    await refresh('people');
  };

  return (
    <div className="person">
      <div className="person-head">
        <h1>{person.name || `@${handle}`}</h1>
        <span className="tok tok-mention">@{handle}</span>
        <button type="button" className="danger" onClick={remove}>Διαγραφή</button>
      </div>
      <div className="person-form">
        {FIELDS.map(([field, label]) => (
          <label key={field} className={field === 'areas' ? 'wide' : ''}>
            <span>{label}</span>
            <input value={person[field] || ''} onChange={(e) => change(field, e.target.value)} />
          </label>
        ))}
        <label className="wide">
          <span>Σημειώσεις</span>
          <textarea rows={6} value={person.notes || ''} onChange={(e) => change('notes', e.target.value)} />
        </label>
      </div>
      <h3>Αναφορές <small>{person.mentions.length}</small></h3>
      <div className="mentions">
        {person.mentions.map((m) => (
          <button type="button" key={`${m.path}:${m.line}`} className={`mention ${m.status || ''}`} onClick={() => ui.openPage(m.path, { line: m.line, rowId: m.id })}>
            <span className="pal-icon">{m.status ? STATUS_ICONS[m.status] : '·'}</span>
            <span className="pal-text">{m.kind ? `${KIND_EMOJI[m.kind]} ` : ''}{m.text}</span>
            <span className="pal-detail">{m.path.slice(0, -3).replaceAll('/', ' › ')}{m.day ? ` · ${m.day}` : ''}</span>
          </button>
        ))}
        {!person.mentions.length && <div className="empty small">Καμία αναφορά ακόμη. Γράψε @{handle} σε οποιαδήποτε γραμμή.</div>}
      </div>
    </div>
  );
}

export default function PeopleView({ selected, onSelect }) {
  const people = useStore((s) => s.people);
  const [query, setQuery] = useState('');
  const q = fold(query.trim());
  const shown = people.filter((p) => !q || fold(Object.values(p).join(' ')).includes(q));
  const current = people.find((p) => p.handle === selected) || null;

  const add = async () => {
    const handle = await dialog.prompt({ title: 'Νέα επαφή', label: 'Handle', placeholder: 'π.χ. maria ή maria.p', hint: 'Με αυτό θα την αναφέρεις στις σημειώσεις, ως @handle.', confirmText: 'Δημιουργία' });
    if (!handle) return;
    try {
      const clean = handle.trim().replace(/^@/, '').toLowerCase();
      await api.createPerson({ handle: clean, name: '' });
      await refresh('people');
      onSelect(clean);
    } catch (err) {
      ui.toast(err.message);
    }
  };

  return (
    <div className="people">
      <div className="people-list">
        <div className="people-search">
          <input placeholder="Αναζήτηση με όνομα ή θέμα…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="button" onClick={add} title="Νέα επαφή">＋</button>
        </div>
        {shown.map((p) => (
          <button type="button" key={p.handle} className={`person-item ${p.handle === selected ? 'active' : ''}`} onClick={() => onSelect(p.handle)}>
            <strong>{p.name || `@${p.handle}`}</strong>
            <small>{[p.role, p.team].filter(Boolean).join(' · ') || `@${p.handle}`}</small>
            {p.areas && <small className="areas">{p.areas}</small>}
          </button>
        ))}
        {!shown.length && <div className="empty small">{people.length ? 'Δεν βρέθηκε επαφή.' : 'Δεν υπάρχουν επαφές ακόμη.'}</div>}
      </div>
      <div className="people-detail">
        {current ? <PersonCard key={current.handle} handle={current.handle} /> : <div className="empty">Διάλεξε μια επαφή ή δημιούργησε νέα με το ＋.</div>}
      </div>
    </div>
  );
}
