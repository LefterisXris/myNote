import { useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { useStore, ui, today } from './store.js';
import { addDays, addMonths, monthStart, monthEnd, weekStart, eachDay, toDate } from '../../shared/dates.js';
import { occurrencesBetween } from '../../shared/reminders.js';
import { formatMinutes, displayText, KIND_EMOJI } from '../../shared/rows.js';

const MONTHS = ['Ιανουάριος', 'Φεβρουάριος', 'Μάρτιος', 'Απρίλιος', 'Μάιος', 'Ιούνιος', 'Ιούλιος', 'Αύγουστος', 'Σεπτέμβριος', 'Οκτώβριος', 'Νοέμβριος', 'Δεκέμβριος'];
const WEEKDAYS = ['Κυριακή', 'Δευτέρα', 'Τρίτη', 'Τετάρτη', 'Πέμπτη', 'Παρασκευή', 'Σάββατο'];
const VIEWS = [
  ['day', 'Ημέρα'],
  ['workweek', 'Εργάσιμη εβδομάδα'],
  ['week', 'Εβδομάδα'],
  ['month', 'Μήνας'],
];
const MONTH_MAX_ITEMS = 5;
const short = (d) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

/** Οι ημέρες που δείχνει κάθε προβολή γύρω από μια ημερομηνία αναφοράς. */
function daysFor(view, anchor) {
  if (view === 'day') return [anchor];
  if (view === 'workweek') return eachDay(weekStart(anchor), addDays(weekStart(anchor), 4));
  if (view === 'week') return eachDay(weekStart(anchor), addDays(weekStart(anchor), 6));
  return eachDay(weekStart(monthStart(anchor)), addDays(weekStart(monthEnd(anchor)), 6));
}

function step(view, anchor, dir) {
  if (view === 'day') return addDays(anchor, dir);
  if (view === 'month') return addMonths(monthStart(anchor), dir);
  return addDays(anchor, 7 * dir);
}

function title(view, anchor, days) {
  if (view === 'month') return `${MONTHS[Number(anchor.slice(5, 7)) - 1]} ${anchor.slice(0, 4)}`;
  if (view === 'day') return `${WEEKDAYS[toDate(anchor).getDay()]} ${short(anchor)}/${anchor.slice(0, 4)}`;
  return `${short(days[0])} – ${short(days[days.length - 1])}/${days[days.length - 1].slice(0, 4)}`;
}

export default function CalendarView() {
  const tick = useStore((s) => s.tick);
  const totals = useStore((s) => s.time.totals);
  const reminders = useStore((s) => s.reminders);
  const tree = useStore((s) => s.tree);
  const [view, setView] = useState(() => localStorage.getItem('cal.view') || 'month');
  const [anchor, setAnchor] = useState(() => today());
  const [data, setData] = useState({ rows: [], entries: [] });

  useEffect(() => localStorage.setItem('cal.view', view), [view]);
  useEffect(() => {
    let alive = true;
    Promise.all([api.rows(), api.timelog()])
      .then(([rows, log]) => alive && setData({ rows: rows.rows, entries: log.entries }))
      .catch((err) => ui.toast(err.message));
    return () => {
      alive = false;
    };
  }, [tick, totals]);

  const days = useMemo(() => daysFor(view, anchor), [view, anchor]);
  const from = days[0];
  const to = days[days.length - 1];

  const byDay = useMemo(() => {
    const map = new Map(days.map((d) => [d, { items: [], minutes: 0 }]));
    const rank = (r) => (r.kind === 'meeting' || r.kind === 'call' ? 0 : r.priority ? 1 : r.status === 'done' ? 3 : 2);
    for (const row of [...data.rows].sort((a, b) => rank(a) - rank(b))) {
      // ένα task εμφανίζεται στην ημέρα του journal όπου βρίσκεται
      if (row.day && map.has(row.day)) map.get(row.day).items.push({ type: 'row', row });
    }
    for (const row of data.rows) {
      if (row.status === 'done') continue;
      if (row.followUp && row.followUp !== row.day && map.has(row.followUp)) map.get(row.followUp).items.unshift({ type: 'follow', row });
      if (row.due && row.due !== row.day && map.has(row.due)) map.get(row.due).items.unshift({ type: 'due', row });
    }
    for (const rem of reminders) {
      for (const date of occurrencesBetween(rem, from, to)) {
        map.get(date)?.items.unshift({ type: 'reminder', rem, done: !!rem.lastDone && date <= rem.lastDone });
      }
    }
    for (const e of data.entries) if (map.has(e.date)) map.get(e.date).minutes += e.minutes;
    return map;
  }, [data, reminders, days, from, to]);

  const journalPages = useMemo(
    () => new Set((tree.find((n) => n.name === 'Journal')?.tabs || []).flatMap((t) => t.pages.map((p) => p.path))),
    [tree],
  );
  const openDay = (date) => {
    const path = `Journal/${date.slice(0, 4)}/${date.slice(0, 7)}.md`;
    if (journalPages.has(path)) ui.openPage(path, { heading: date });
    else ui.toast('Δεν υπάρχει σελίδα journal για αυτόν τον μήνα.');
  };
  const t = today();
  const isMonth = view === 'month';

  const Item = ({ item, date }) => {
    if (item.type === 'reminder') {
      return (
        <button type="button" className={`cal-item ${item.done ? 'done' : ''}`} onClick={() => ui.openView('reminders')} title={item.rem.text}>
          🔁 {item.rem.text}
        </button>
      );
    }
    const { row } = item;
    const mark = item.type === 'due' ? '🎯 ' : item.type === 'follow' ? '⏰ ' : row.kind ? `${KIND_EMOJI[row.kind]} ` : '';
    return (
      <button
        type="button"
        className={`cal-item ${row.status === 'done' ? 'done' : ''} ${item.type !== 'row' && date < t ? 'late' : ''}`}
        onClick={() => ui.openPage(row.path, { rowId: row.id, line: row.line })}
        title={row.text}
      >
        {!isMonth && item.type === 'row' && <span className="row-check" data-status={row.status} />}
        {mark}
        {row.priority && <span className="row-prio">!</span>}
        {displayText(row.text)}
      </button>
    );
  };

  return (
    <div className="calendar">
      <div className="tasks-bar">
        <div className="segmented">
          <button type="button" onClick={() => setAnchor(step(view, anchor, -1))} title="Προηγούμενο">‹</button>
          <button type="button" onClick={() => setAnchor(t)}>Σήμερα</button>
          <button type="button" onClick={() => setAnchor(step(view, anchor, 1))} title="Επόμενο">›</button>
        </div>
        <div className="segmented">
          {VIEWS.map(([key, label]) => (
            <button type="button" key={key} className={view === key ? 'active' : ''} onClick={() => setView(key)}>
              {label}
            </button>
          ))}
        </div>
        <strong className="cal-title">{title(view, anchor, days)}</strong>
        <span className="cal-legend">
          <span>📅 meeting</span>
          <span>🎯 προθεσμία</span>
          <span>⏰ follow-up</span>
          <span>🔁 υπενθύμιση</span>
        </span>
      </div>

      {isMonth ? (
        <>
          <div className="cal-head">
            {[1, 2, 3, 4, 5, 6, 0].map((w) => <span key={w}>{WEEKDAYS[w]}</span>)}
          </div>
          <div className="cal-grid" style={{ gridTemplateRows: `repeat(${days.length / 7}, minmax(0, 1fr))` }}>
            {days.map((date) => {
              const day = byDay.get(date);
              const outside = date.slice(0, 7) !== anchor.slice(0, 7);
              return (
                <div key={date} className={`cal-day ${outside ? 'outside' : ''} ${date === t ? 'today' : ''}`}>
                  <div className="cal-day-head">
                    <button type="button" className="cal-num" onClick={() => openDay(date)} title="Άνοιγμα της ημέρας στο journal">
                      {Number(date.slice(8))}
                    </button>
                    {day.minutes > 0 && <span className="cal-time">{formatMinutes(day.minutes)}</span>}
                  </div>
                  {day.items.slice(0, MONTH_MAX_ITEMS).map((item, i) => <Item key={i} item={item} date={date} />)}
                  {day.items.length > MONTH_MAX_ITEMS && (
                    <button
                      type="button"
                      className="cal-more"
                      onClick={() => {
                        setAnchor(date);
                        setView('day');
                      }}
                    >
                      +{day.items.length - MONTH_MAX_ITEMS} ακόμη
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div className="cal-columns" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
          {days.map((date) => {
            const day = byDay.get(date);
            return (
              <div key={date} className={`cal-col ${date === t ? 'today' : ''}`}>
                <div className="cal-col-head">
                  <button type="button" onClick={() => openDay(date)} title="Άνοιγμα της ημέρας στο journal">
                    <span className="cal-num">{Number(date.slice(8))}</span>
                    {WEEKDAYS[toDate(date).getDay()]}
                  </button>
                  {day.minutes > 0 && <span className="cal-time">{formatMinutes(day.minutes)}</span>}
                </div>
                <div className="cal-col-body">
                  {day.items.map((item, i) => <Item key={i} item={item} date={date} />)}
                  {!day.items.length && <div className="cal-empty">–</div>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
