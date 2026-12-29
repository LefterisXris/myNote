import { useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { useStore, ui, today } from './store.js';
import { addDays, addMonths, monthStart, monthEnd, weekStart, eachDay } from '../../shared/dates.js';
import { occurrencesBetween } from '../../shared/reminders.js';
import { formatMinutes, displayText, KIND_EMOJI } from '../../shared/rows.js';

const MONTHS = ['Ιανουάριος', 'Φεβρουάριος', 'Μάρτιος', 'Απρίλιος', 'Μάιος', 'Ιούνιος', 'Ιούλιος', 'Αύγουστος', 'Σεπτέμβριος', 'Οκτώβριος', 'Νοέμβριος', 'Δεκέμβριος'];
const WEEKDAYS = ['Δευτέρα', 'Τρίτη', 'Τετάρτη', 'Πέμπτη', 'Παρασκευή', 'Σάββατο', 'Κυριακή'];
const MAX_ITEMS = 5;

export default function CalendarView() {
  const tick = useStore((s) => s.tick);
  const totals = useStore((s) => s.time.totals);
  const reminders = useStore((s) => s.reminders);
  const tree = useStore((s) => s.tree);
  const [month, setMonth] = useState(() => monthStart(today()));
  const [data, setData] = useState({ rows: [], entries: [] });

  useEffect(() => {
    let alive = true;
    Promise.all([api.rows(), api.timelog()])
      .then(([rows, log]) => alive && setData({ rows: rows.rows, entries: log.entries }))
      .catch((err) => ui.toast(err.message));
    return () => {
      alive = false;
    };
  }, [tick, totals]);

  const from = weekStart(month);
  const to = addDays(weekStart(monthEnd(month)), 6);
  const days = useMemo(() => eachDay(from, to), [from, to]);

  const byDay = useMemo(() => {
    const map = new Map(days.map((d) => [d, { items: [], minutes: 0 }]));
    const rank = (r) => (r.kind === 'meeting' || r.kind === 'call' ? 0 : r.priority ? 1 : r.status === 'done' ? 3 : 2);
    for (const row of [...data.rows].sort((a, b) => rank(a) - rank(b))) {
      // ένα task εμφανίζεται στην ημέρα του journal όπου βρίσκεται
      if (row.day && map.has(row.day)) map.get(row.day).items.push({ type: 'row', row });
    }
    for (const row of data.rows) {
      if (row.followUp && row.followUp !== row.day && row.status !== 'done' && map.has(row.followUp)) {
        map.get(row.followUp).items.unshift({ type: 'due', row });
      }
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

  return (
    <div className="calendar">
      <div className="tasks-bar">
        <div className="segmented">
          <button type="button" onClick={() => setMonth(addMonths(month, -1))} title="Προηγούμενος μήνας">‹</button>
          <button type="button" onClick={() => setMonth(monthStart(t))}>Σήμερα</button>
          <button type="button" onClick={() => setMonth(addMonths(month, 1))} title="Επόμενος μήνας">›</button>
        </div>
        <strong className="cal-title">
          {MONTHS[Number(month.slice(5, 7)) - 1]} {month.slice(0, 4)}
        </strong>
        <span className="cal-legend">
          <span>📅 meeting</span>
          <span>⏰ follow-up</span>
          <span>🔁 υπενθύμιση</span>
        </span>
      </div>
      <div className="cal-head">
        {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
      </div>
      <div className="cal-grid" style={{ gridTemplateRows: `repeat(${days.length / 7}, minmax(0, 1fr))` }}>
        {days.map((date) => {
          const day = byDay.get(date);
          const outside = date.slice(0, 7) !== month.slice(0, 7);
          return (
            <div key={date} className={`cal-day ${outside ? 'outside' : ''} ${date === t ? 'today' : ''}`}>
              <div className="cal-day-head">
                <button type="button" className="cal-num" onClick={() => openDay(date)} title="Άνοιγμα της ημέρας στο journal">
                  {Number(date.slice(8))}
                </button>
                {day.minutes > 0 && <span className="cal-time">{formatMinutes(day.minutes)}</span>}
              </div>
              {day.items.slice(0, MAX_ITEMS).map((item, i) =>
                item.type === 'reminder' ? (
                  <button type="button" key={`r${item.rem.id}${i}`} className={`cal-item ${item.done ? 'done' : ''}`} onClick={() => ui.openView('reminders')} title={item.rem.text}>
                    🔁 {item.rem.text}
                  </button>
                ) : (
                  <button
                    type="button"
                    key={`${item.type}${item.row.id}`}
                    className={`cal-item ${item.row.status === 'done' ? 'done' : ''} ${item.type === 'due' && date < t ? 'late' : ''}`}
                    onClick={() => ui.openPage(item.row.path, { rowId: item.row.id, line: item.row.line })}
                    title={item.row.text}
                  >
                    {item.type === 'due' ? '⏰ ' : item.row.kind ? `${KIND_EMOJI[item.row.kind]} ` : ''}
                    {item.row.priority && <span className="row-prio">!</span>}
                    {displayText(item.row.text)}
                  </button>
                ),
              )}
              {day.items.length > MAX_ITEMS && (
                <button type="button" className="cal-more" onClick={() => openDay(date)}>
                  +{day.items.length - MAX_ITEMS} ακόμη
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
