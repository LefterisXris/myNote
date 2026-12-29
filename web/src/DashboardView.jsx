import { useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { useStore, ui, today } from './store.js';
import { rangeFor, toDate } from '../../shared/dates.js';
import { timeReport, taskStats } from '../../shared/report.js';
import { reminderState } from '../../shared/reminders.js';
import { formatMinutes, displayText, KIND_EMOJI } from '../../shared/rows.js';

const RANGE_LABELS = [
  ['today', 'Σήμερα'],
  ['week', 'Εβδομάδα'],
  ['last-week', 'Προηγ. εβδομάδα'],
  ['month', 'Μήνας'],
  ['last-month', 'Προηγ. μήνας'],
];
const KINDS = [
  ['task', 'Tasks'],
  ['meeting', 'Meetings'],
  ['call', 'Κλήσεις'],
  ['email', 'Email'],
];
const WEEKDAYS = ['Κυ', 'Δε', 'Τρ', 'Τε', 'Πε', 'Πα', 'Σα'];
const PLOT_HEIGHT = 190;

const hours = (minutes) => {
  const h = minutes / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)}ω`;
};
const shortDate = (d) => `${d.slice(8)}/${d.slice(5, 7)}`;

function niceStep(maxMinutes) {
  const target = Math.max(60, maxMinutes) / 4;
  return [30, 60, 120, 180, 240, 360, 480, 720].find((s) => s >= target) || 1440;
}

function DayChart({ days }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(...days.map((d) => d.minutes), 60);
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let t = 0; t <= top; t += step) ticks.push(t);
  const labelEvery = days.length > 16 ? 2 : 1;
  const active = hover === null ? null : days[hover];

  return (
    <div className="chart">
      <div className="legend">
        {KINDS.map(([key, label]) => (
          <span key={key}>
            <i className={`key s-${key}`} />
            {label}
          </span>
        ))}
      </div>
      <div className="plot" style={{ height: PLOT_HEIGHT }}>
        {ticks.map((t) => (
          <div key={t} className={`grid-line ${t === 0 ? 'base' : ''}`} style={{ bottom: (t / top) * PLOT_HEIGHT }}>
            <span>{hours(t)}</span>
          </div>
        ))}
        <div className="columns">
          {days.map((day, i) => (
            <div
              key={day.date}
              className={`column-slot ${hover === i ? 'hover' : ''}`}
              tabIndex={0}
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-label={`${day.date}: ${formatMinutes(day.minutes)}`}
            >
              <div className="stack">
                {KINDS.filter(([key]) => day.byKind[key] > 0).map(([key]) => (
                  <div key={key} className={`segment s-${key}`} style={{ height: Math.max(2, (day.byKind[key] / top) * PLOT_HEIGHT - 2) }} />
                ))}
              </div>
            </div>
          ))}
        </div>
        {active && (
          <div className="tooltip" style={{ left: `calc(46px + (100% - 46px) * ${(hover + 0.5) / days.length})` }}>
            <strong>{formatMinutes(active.minutes)}</strong>
            <span className="tip-title">
              {WEEKDAYS[toDate(active.date).getDay()]} {shortDate(active.date)}
            </span>
            {KINDS.filter(([key]) => active.byKind[key] > 0).map(([key, label]) => (
              <span key={key} className="tip-row">
                <i className={`line-key s-${key}`} />
                <b>{formatMinutes(active.byKind[key])}</b> {label}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="x-axis">
        {days.map((day, i) => (
          <span key={day.date} className={day.date === today() ? 'now' : ''}>
            {i % labelEvery === 0 ? (days.length <= 7 ? `${WEEKDAYS[toDate(day.date).getDay()]} ${day.date.slice(8)}` : day.date.slice(8)) : ''}
          </span>
        ))}
      </div>
      <details className="table-view">
        <summary>Πίνακας</summary>
        <table>
          <thead>
            <tr>
              <th>Ημέρα</th>
              {KINDS.map(([key, label]) => <th key={key}>{label}</th>)}
              <th>Σύνολο</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date}>
                <td>{WEEKDAYS[toDate(day.date).getDay()]} {shortDate(day.date)}</td>
                {KINDS.map(([key]) => <td key={key}>{day.byKind[key] ? formatMinutes(day.byKind[key]) : ''}</td>)}
                <td>{day.minutes ? formatMinutes(day.minutes) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function Bars({ items, colorClass, onPick, empty }) {
  const max = Math.max(...items.map((i) => i.minutes), 1);
  if (!items.length) return <div className="empty small">{empty}</div>;
  return (
    <div className="bars">
      {items.map((item) => (
        <div key={item.key} className={`bar-row ${onPick ? 'clickable' : ''}`} onClick={onPick ? () => onPick(item) : undefined} title={item.label}>
          <span className="bar-label">{item.label}</span>
          <span className="bar-track">
            <span className={`bar ${colorClass ? colorClass(item) : 's-task'}`} style={{ width: `${Math.max(1, (item.minutes / max) * 100)}%` }} />
          </span>
          <span className="bar-value">{formatMinutes(item.minutes)}</span>
        </div>
      ))}
    </div>
  );
}

function RowList({ rows, empty, showDue }) {
  if (!rows.length) return <div className="empty small">{empty}</div>;
  const t = today();
  return (
    <div className="mini-list">
      {rows.slice(0, 12).map((row) => (
        <button type="button" key={row.id} onClick={() => ui.openPage(row.path, { rowId: row.id, line: row.line })}>
          <span className="row-check" data-status={row.status} />
          <span className="pal-text">
            {row.priority && <span className="row-prio">!</span>}
            {row.kind ? `${KIND_EMOJI[row.kind]} ` : ''}
            {displayText(row.text)}
          </span>
          {showDue && row.due && <span className={`tok tok-deadline ${row.due < t ? 'overdue' : ''}`}>🎯{shortDate(row.due)}</span>}
          {showDue && row.followUp && <span className={`tok tok-due ${row.followUp < t ? 'overdue' : ''}`}>⏰{shortDate(row.followUp)}</span>}
        </button>
      ))}
      {rows.length > 12 && <div className="more">+{rows.length - 12} ακόμη</div>}
    </div>
  );
}

export default function DashboardView() {
  const tick = useStore((s) => s.tick);
  const totals = useStore((s) => s.time.totals);
  const reminders = useStore((s) => s.reminders);
  const [preset, setPreset] = useState(() => localStorage.getItem('dash.range') || 'week');
  const [data, setData] = useState(null);

  useEffect(() => localStorage.setItem('dash.range', preset), [preset]);
  useEffect(() => {
    let alive = true;
    Promise.all([api.rows(), api.timelog()])
      .then(([rows, log]) => alive && setData({ rows: rows.rows, untracked: rows.untracked, entries: log.entries }))
      .catch((err) => ui.toast(err.message));
    return () => {
      alive = false;
    };
  }, [tick, totals]);

  const range = useMemo(() => rangeFor(preset, today()), [preset]);
  const report = useMemo(
    () => data && timeReport({ entries: data.entries, rows: [...data.rows, ...data.untracked], ...range }),
    [data, range],
  );
  const stats = useMemo(() => data && taskStats({ rows: data.rows, today: today(), ...range }), [data, range]);
  const due = useMemo(
    () =>
      reminders
        .map((r) => ({ ...r, ...reminderState(r, today()) }))
        .filter((r) => r.state !== 'upcoming')
        .sort((a, b) => a.due.localeCompare(b.due)),
    [reminders],
  );

  if (!report) return <div className="empty">Φόρτωση…</div>;
  const kindLabel = Object.fromEntries(KINDS);

  return (
    <div className="dashboard viz-root">
      <div className="tasks-bar">
        <div className="segmented">
          {RANGE_LABELS.map(([key, label]) => (
            <button type="button" key={key} className={preset === key ? 'active' : ''} onClick={() => setPreset(key)}>
              {label}
            </button>
          ))}
        </div>
        <span className="range-text">
          {range.from === range.to ? shortDate(range.from) : `${shortDate(range.from)} – ${shortDate(range.to)}`}
        </span>
      </div>

      <div className="dash-body">
        <div className="tiles">
          <div className="tile">
            <span>Χρόνος που καταγράφηκε</span>
            <strong>{formatMinutes(report.total)}</strong>
          </div>
          <div className="tile">
            <span>Μέσος όρος ανά ημέρα με καταγραφή</span>
            <strong>{report.trackedDays ? formatMinutes(report.averagePerTrackedDay) : '–'}</strong>
          </div>
          <div className="tile">
            <span>Tasks που ολοκληρώθηκαν</span>
            <strong>{stats.doneInRange.length}</strong>
          </div>
          <div className="tile">
            <span>Ανοιχτά tasks τώρα</span>
            <strong>{stats.open}</strong>
          </div>
          <div className={`tile ${stats.overdue.length + stats.dueOverdue.length ? 'alert' : ''}`}>
            <span>Εκπρόθεσμα (προθεσμίες και follow-ups)</span>
            <strong>
              {stats.overdue.length + stats.dueOverdue.length > 0 && <i className="status-icon">⚠</i>}
              {stats.overdue.length + stats.dueOverdue.length}
            </strong>
          </div>
        </div>

        {report.days.length > 1 && (
          <section className="card wide">
            <h3>Χρόνος ανά ημέρα</h3>
            {report.total ? <DayChart days={report.days} /> : <div className="empty small">Δεν έχει καταγραφεί χρόνος σε αυτό το διάστημα.</div>}
          </section>
        )}

        <section className="card">
          <h3>Ανά τύπο</h3>
          <Bars
            items={report.byKind.filter((k) => k.minutes > 0).map((k) => ({ ...k, label: kindLabel[k.key] }))}
            colorClass={(item) => `s-${item.key}`}
            empty="Δεν έχει καταγραφεί χρόνος."
          />
        </section>
        <section className="card">
          <h3>Ανά label</h3>
          <Bars
            items={report.byLabel.slice(0, 8).map((l) => ({ ...l, label: l.key.startsWith('(') ? l.key : `#${l.key}` }))}
            empty="Δεν έχει καταγραφεί χρόνος."
          />
          {report.byLabel.length > 1 && <p className="note">Ένα task με δύο labels μετράει και στα δύο.</p>}
        </section>
        <section className="card wide">
          <h3>Ανά task</h3>
          <Bars
            items={report.byTask.slice(0, 10).map((t) => ({ ...t, key: t.id, label: displayText(t.text) }))}
            colorClass={(item) => `s-${item.kind}`}
            onPick={(item) => item.path && ui.openPage(item.path, { rowId: item.id, line: item.line })}
            empty="Δεν έχει καταγραφεί χρόνος."
          />
        </section>

        <section className="card">
          <h3>Προθεσμίες <small>εκπρόθεσμες και επόμενες 7 ημέρες</small></h3>
          <RowList rows={[...stats.dueOverdue, ...stats.dueSoon]} showDue empty="Καμία προθεσμία κοντά." />
        </section>
        <section className="card">
          <h3>Follow-ups <small>εκπρόθεσμα και επόμενες 7 ημέρες</small></h3>
          <RowList rows={[...stats.overdue, ...stats.upcoming]} showDue empty="Κανένα follow-up σε εκκρεμότητα." />
        </section>
        <section className="card">
          <h3>Waiting <small>όσα περιμένουν άλλους</small></h3>
          <RowList rows={stats.waiting} showDue empty="Τίποτα σε αναμονή." />
        </section>
        <section className="card">
          <h3>Υπενθυμίσεις που εκκρεμούν</h3>
          {due.length ? (
            <div className="mini-list">
              {due.map((r) => (
                <button type="button" key={r.id} onClick={() => ui.openView('reminders')}>
                  <span className="pal-icon">🔁</span>
                  <span className="pal-text">{r.text}</span>
                  <span className={`tok tok-due ${r.state === 'overdue' ? 'overdue' : ''}`}>{r.state === 'today' ? 'σήμερα' : shortDate(r.due)}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="empty small">Καμία υπενθύμιση σε εκκρεμότητα.</div>
          )}
        </section>
        <section className="card">
          <h3>Ολοκληρώθηκαν <small>στο διάστημα</small></h3>
          <RowList rows={stats.doneInRange} empty="Κανένα ολοκληρωμένο task στο διάστημα." />
        </section>
      </div>
    </div>
  );
}
