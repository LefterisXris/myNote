import { useMemo, useState } from 'react';
import { api } from './api.js';
import { dialog } from './dialog.jsx';
import { useStore, refresh, ui, today } from './store.js';
import { UNITS, UNIT_LABELS, describeRecurrence, reminderState } from '../../shared/reminders.js';

const blank = () => ({ text: '', interval: 1, unit: 'month', start: today() });

function ReminderForm({ initial, submitLabel, onSubmit, onCancel }) {
  const [form, setForm] = useState(initial);
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (!form.text.trim()) return;
    if (await onSubmit({ ...form, interval: Number(form.interval) })) setForm(blank());
  };
  return (
    <form className="reminder-form" onSubmit={submit}>
      <input className="grow" placeholder="Τι πρέπει να θυμηθείς; π.χ. Έλεγχος αδειών ομάδας" value={form.text} onChange={set('text')} />
      <label>
        κάθε
        <input type="number" min="1" max="99" value={form.interval} onChange={set('interval')} />
      </label>
      <select value={form.unit} onChange={set('unit')}>
        {UNITS.map((u) => <option key={u} value={u}>{UNIT_LABELS[u]}</option>)}
      </select>
      <label>
        από
        <input type="date" value={form.start} onChange={set('start')} required />
      </label>
      <button type="submit" className="primary">{submitLabel}</button>
      {onCancel && <button type="button" onClick={onCancel}>Άκυρο</button>}
    </form>
  );
}

function stateText(r) {
  if (r.state === 'today') return 'Σήμερα';
  if (r.state === 'overdue') return `Εκπρόθεσμη ${-r.days} ημ.`;
  return `σε ${r.days} ημ.`;
}

export default function RemindersView() {
  const reminders = useStore((s) => s.reminders);
  const [editing, setEditing] = useState(null);
  const list = useMemo(
    () => reminders.map((r) => ({ ...r, ...reminderState(r, today()) })).sort((a, b) => a.due.localeCompare(b.due)),
    [reminders],
  );
  const run = async (fn) => {
    try {
      await fn();
      await refresh('reminders');
      return true;
    } catch (err) {
      ui.toast(err.message);
      return false;
    }
  };
  const groups = [
    ['Εκκρεμούν', list.filter((r) => r.state !== 'upcoming')],
    ['Επόμενες', list.filter((r) => r.state === 'upcoming')],
  ];

  return (
    <div className="reminders">
      <div className="reminders-body">
        <h1>Υπενθυμίσεις</h1>
        <ReminderForm initial={blank()} submitLabel="Προσθήκη" onSubmit={(data) => run(() => api.createReminder(data))} />
        {groups.map(([title, items]) =>
          items.length ? (
            <section key={title}>
              <h3>{title} <small>{items.length}</small></h3>
              {items.map((r) =>
                editing === r.id ? (
                  <ReminderForm
                    key={r.id}
                    initial={{ text: r.text, interval: r.interval, unit: r.unit, start: r.start }}
                    submitLabel="Αποθήκευση"
                    onCancel={() => setEditing(null)}
                    onSubmit={async (data) => {
                      const ok = await run(() => api.updateReminder({ id: r.id, ...data }));
                      if (ok) setEditing(null);
                      return false;
                    }}
                  />
                ) : (
                  <div key={r.id} className={`reminder ${r.state}`}>
                    <span className={`badge ${r.state}`}>
                      {r.state === 'overdue' ? '⚠ ' : r.state === 'today' ? '● ' : ''}
                      {stateText(r)}
                    </span>
                    <span className="reminder-text">{r.text}</span>
                    <span className="reminder-meta">
                      {describeRecurrence(r)} · επόμενη {r.due}
                      {r.lastDone ? ` · τελευταία ${r.lastDone}` : ''}
                    </span>
                    <button type="button" className="primary" title="Έγινε για αυτή την περίοδο" onClick={() => run(() => api.doneReminder(r.id, false))}>
                      ✓ Έγινε
                    </button>
                    <button type="button" title="Πρόσθεσέ το ως task στη σημερινή ημέρα του journal" onClick={() => run(() => api.doneReminder(r.id, true)).then((ok) => ok && ui.toast('Προστέθηκε στη σημερινή ημέρα'))}>
                      → Σήμερα
                    </button>
                    <button type="button" className="icon-btn" title="Επεξεργασία" onClick={() => setEditing(r.id)}>✎</button>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Διαγραφή"
                      onClick={async () => {
                        const ok = await dialog.confirm({ title: 'Διαγραφή υπενθύμισης', message: `Να διαγραφεί η υπενθύμιση "${r.text}";`, confirmText: 'Διαγραφή', danger: true });
                        if (ok) run(() => api.removeReminder(r.id));
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ),
              )}
            </section>
          ) : null,
        )}
        {!list.length && <div className="empty small">Δεν υπάρχουν υπενθυμίσεις ακόμη. Πρόσθεσε κάτι που επαναλαμβάνεται, π.χ. μηνιαίο έλεγχο.</div>}
      </div>
    </div>
  );
}
