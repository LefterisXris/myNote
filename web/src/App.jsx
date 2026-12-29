import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DocEditor from './DocEditor.jsx';
import TasksView from './TasksView.jsx';
import PeopleView from './PeopleView.jsx';
import TabBar from './TabBar.jsx';
import TableView from './TableView.jsx';
import { dialog, DialogHost } from './dialog.jsx';
import DashboardView from './DashboardView.jsx';
import CalendarView from './CalendarView.jsx';
import RemindersView from './RemindersView.jsx';
import { reminderState } from '../../shared/reminders.js';
import { Palette, CaptureDialog, NoteWindow, Modal } from './Overlays.jsx';
import { api } from './api.js';
import { useStore, refresh, connect, ui, flushAll, stopTimer, useSaveSummary, hasUnsaved, today } from './store.js';

const load = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

function useElapsed(start) {
  const [, setNow] = useState(0);
  useEffect(() => {
    if (!start) return undefined;
    const t = setInterval(() => setNow((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [start]);
  if (!start) return '';
  const total = Math.max(0, Math.floor((Date.now() - new Date(start)) / 1000));
  const p = (n) => String(n).padStart(2, '0');
  return `${Math.floor(total / 3600)}:${p(Math.floor((total % 3600) / 60))}:${p(total % 60)}`;
}

function pageSource(path) {
  return {
    key: path,
    load: () => api.page(path),
    save: (content, baseVersion, options) => api.savePage(path, content, baseVersion, options),
    matches: (event) => event.pages.includes(path),
  };
}

export default function App() {
  const tree = useStore((s) => s.tree);
  const time = useStore((s) => s.time);
  const reminders = useStore((s) => s.reminders);
  const dueCount = reminders.filter((r) => reminderState(r, today()).state !== 'upcoming').length;
  const [moving, setMoving] = useState(null);
  const [dragNb, setDragNb] = useState(null);
  const [overNb, setOverNb] = useState(null); // { name, after }
  const [ready, setReady] = useState(false);
  const [view, setView] = useState(() => load('nav.view', 'page'));
  const [sel, setSel] = useState(() => load('nav.sel', { nb: null, tab: null, path: null }));
  const [person, setPerson] = useState(null);
  const [jump, setJump] = useState(null);
  const [palette, setPalette] = useState(false);
  const [capture, setCapture] = useState(false);
  const [notes, setNotes] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [sidebar, setSidebar] = useState(() => load('ui.sidebar', 'full')); // full | mini | hidden
  const [pagesOpen, setPagesOpen] = useState(() => load('ui.pages', true));
  const [theme, setTheme] = useState(() => (load('theme', 'light') === 'dark' ? 'dark' : 'light'));
  const [hideLabels, setHideLabels] = useState(() => load('ui.hideLabels', false));
  const [hideDone, setHideDone] = useState(() => load('ui.hideDone', false));
  const [hideDates, setHideDates] = useState(() => load('ui.hideDates', false));
  useEffect(() => localStorage.setItem('ui.hideDates', JSON.stringify(hideDates)), [hideDates]);
  useEffect(() => localStorage.setItem('ui.hideLabels', JSON.stringify(hideLabels)), [hideLabels]);
  useEffect(() => localStorage.setItem('ui.hideDone', JSON.stringify(hideDone)), [hideDone]);
  const importRef = useRef(null);
  const saveSummary = useSaveSummary();

  // προειδοποίηση μόνο αν κλείνει η εφαρμογή με κάτι που δεν έχει αποθηκευτεί
  useEffect(() => {
    const warn = (e) => {
      if (!hasUnsaved()) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  const nonce = useRef(0);
  const elapsed = useElapsed(time.active?.start);

  useEffect(() => localStorage.setItem('ui.sidebar', JSON.stringify(sidebar)), [sidebar]);
  useEffect(() => localStorage.setItem('ui.pages', JSON.stringify(pagesOpen)), [pagesOpen]);
  useEffect(() => {
    localStorage.setItem('theme', JSON.stringify(theme));
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const toast = useCallback((message) => {
    const id = ++nonce.current;
    setToasts((t) => [...t, { id, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);

  // 'replace' όταν μια πλοήγηση δεν πρέπει να προσθέσει βήμα στο ιστορικό (προεπισκόπηση αναζήτησης)
  const historyMode = useRef('push');
  const setHistoryMode = (replace) => {
    historyMode.current = replace ? 'replace' : 'push';
    if (replace) setTimeout(() => { historyMode.current = 'push'; }, 80);
  };

  const openPage = useCallback((path, target = {}) => {
    setHistoryMode(target.replace);
    const [nb, tab] = path.split('/');
    setSel({ nb, tab, path });
    setView('page');
    setJump(target.line != null || target.rowId || target.heading || target.row != null ? { ...target, nonce: ++nonce.current } : null);
  }, []);

  const openNote = useCallback((id, title) => {
    setNotes((list) => {
      const z = Math.max(0, ...list.map((n) => n.z)) + 1;
      if (list.some((n) => n.id === id)) return list.map((n) => (n.id === id ? { ...n, z } : n));
      const x = Math.max(240, window.innerWidth - 520 - list.length * 28);
      return [...list, { id, title, z, x, y: 120 + list.length * 28 }];
    });
  }, []);

  const openPerson = useCallback((handle, options = {}) => {
    setHistoryMode(options.replace);
    setPerson(handle.toLowerCase());
    setView('people');
  }, []);

  Object.assign(ui, { openPage, openNote, openPerson, toast, openView: setView });

  // μία ειδοποίηση στην εκκίνηση, αν υπάρχουν υπενθυμίσεις που εκκρεμούν
  const announced = useRef(false);
  useEffect(() => {
    if (!ready || announced.current) return;
    announced.current = true;
    if (dueCount) toast(dueCount === 1 ? 'Εκκρεμεί 1 υπενθύμιση' : `Εκκρεμούν ${dueCount} υπενθυμίσεις`);
  }, [ready, dueCount, toast]);

  useEffect(() => {
    refresh()
      .then(() => setReady(true))
      .catch((err) => toast(err.message));
    const source = connect();
    return () => source.close();
  }, [toast]);

  // Ιστορικό πλοήγησης: τα κουμπιά πίσω/μπροστά του ποντικιού και τα Alt+βέλη δουλεύουν όπως στον browser.
  const lastSnapshot = useRef(null);
  useEffect(() => {
    const snapshot = { view, sel, person };
    const key = JSON.stringify(snapshot);
    if (key === lastSnapshot.current) return;
    const first = lastSnapshot.current === null;
    lastSnapshot.current = key;
    if (first || historyMode.current === 'replace') window.history.replaceState(snapshot, '');
    else window.history.pushState(snapshot, '');
    historyMode.current = 'push';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, sel.nb, sel.tab, sel.path, person]);
  useEffect(() => {
    const onPop = (e) => {
      const s = e.state;
      if (!s || !s.view) return;
      lastSnapshot.current = JSON.stringify({ view: s.view, sel: s.sel, person: s.person });
      setView(s.view);
      setSel(s.sel);
      setPerson(s.person);
      setJump(null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => localStorage.setItem('nav.view', JSON.stringify(view)), [view]);
  useEffect(() => localStorage.setItem('nav.sel', JSON.stringify(sel)), [sel]);

  // η επιλογή ακολουθεί το δέντρο: αν κάτι χάθηκε, πάμε στο πρώτο διαθέσιμο
  const notebook = tree.find((n) => n.name === sel.nb) || tree[0] || null;
  const tab = notebook?.tabs.find((t) => t.name === sel.tab) || notebook?.tabs[0] || null;
  const page = tab?.pages.find((p) => p.path === sel.path) || tab?.pages[0] || null;
  const source = useMemo(() => (page ? pageSource(page.path) : null), [page?.path]);

  const goToday = useCallback(async () => {
    try {
      await flushAll();
      const info = await api.today();
      if (!info.exists || info.carry > 0) {
        const ok = await dialog.confirm({
          title: info.exists ? 'Μεταφορά ανοιχτών tasks' : `Νέα ημέρα: ${info.date}`,
          message: info.exists
            ? `Να μεταφερθούν ${info.carry} ανοιχτά tasks από την προηγούμενη ημέρα στη σημερινή;`
            : 'Τα ανοιχτά tasks της προηγούμενης ημέρας θα μεταφερθούν στη νέα.',
          confirmText: info.exists ? 'Μεταφορά' : 'Ξεκίνα την ημέρα',
        });
        if (!ok) {
          if (info.pageExists) openPage(info.path, { heading: info.date, line: 0 });
          return;
        }
      }
      const result = await api.newDay();
      await refresh('tree');
      openPage(result.path, { heading: info.date, line: 0 });
      if (result.created) toast(`Νέα ημέρα. Μεταφέρθηκαν ${result.moved} ανοιχτά tasks.`);
      else if (result.moved) toast(`Μεταφέρθηκαν ${result.moved} ανοιχτά tasks στη σημερινή ημέρα.`);
    } catch (err) {
      toast(err.message);
    }
  }, [openPage, toast]);

  useEffect(() => {
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.shiftKey && !e.altKey && e.code === 'KeyF') {
        e.preventDefault();
        e.stopPropagation();
        setPalette(true);
      } else if (e.altKey && !mod && e.code === 'KeyN') {
        e.preventDefault();
        e.stopPropagation();
        setCapture(true);
      } else if (e.altKey && !mod && e.code === 'KeyT') {
        e.preventDefault();
        goToday();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [goToday]);

  // ---- ενέργειες δέντρου
  const act = async (fn) => {
    try {
      await flushAll();
      const result = await fn();
      await refresh('tree');
      return result;
    } catch (err) {
      toast(err.message);
      return null;
    }
  };
  const add = async (kind, parent, label, type) => {
    const titles = { notebook: 'Νέο notebook', tab: 'Νέο tab', page: type === 'table' ? 'Νέος πίνακας' : 'Νέα σελίδα' };
    const name = await dialog.prompt({ title: titles[kind], label: 'Όνομα', confirmText: 'Δημιουργία' });
    if (!name) return;
    const result = await act(() => api.create(kind, parent, name, type));
    if (!result) return;
    const [nb, tabName] = result.path.split('/');
    setSel({ nb, tab: tabName ?? null, path: kind === 'page' ? result.path : null });
    setView('page');
  };
  const rename = async (path, current) => {
    const name = await dialog.prompt({ title: 'Μετονομασία', label: 'Νέο όνομα', initial: current, confirmText: 'Μετονομασία' });
    if (!name || name === current) return;
    const result = await act(() => api.rename(path, name));
    if (!result) return;
    const parts = result.path.split('/');
    setSel((s) => ({
      nb: parts[0],
      tab: parts[1] ?? s.tab,
      path: parts.length === 3 ? result.path : s.path?.startsWith(`${path}/`) ? result.path + s.path.slice(path.length) : s.path,
    }));
  };
  const remove = async (path, label) => {
    const ok = await dialog.confirm({
      title: 'Διαγραφή',
      message: `Να διαγραφεί ${label.replace(/^(notebook|tab)/, (w) => `το ${w}`).replace(/^σελίδα/, 'η σελίδα')};`,
      hint: 'Δεν χάνεται οριστικά: μεταφέρεται στον φάκελο .trash των δεδομένων.',
      confirmText: 'Διαγραφή',
      danger: true,
    });
    if (!ok) return;
    await act(() => api.remove(path));
  };

  const exportData = async () => {
    await flushAll();
    const link = document.createElement('a');
    link.href = '/api/export';
    link.click();
  };
  const importData = async (file) => {
    if (!file) return;
    const ok = await dialog.confirm({
      title: 'Import δεδομένων',
      message: `Να γίνει επαναφορά από το "${file.name}"; Όλα τα τωρινά δεδομένα θα αντικατασταθούν.`,
      hint: 'Τα τωρινά δεδομένα μεταφέρονται πρώτα στον φάκελο .trash.',
      confirmText: 'Αντικατάσταση',
      danger: true,
    });
    if (!ok) return;
    try {
      await flushAll();
      const result = await api.importData(await file.text());
      await dialog.alert({ title: 'Η επαναφορά ολοκληρώθηκε', message: `Φορτώθηκαν ${result.files} αρχεία. Η εφαρμογή θα ανανεωθεί.` });
      window.location.reload();
    } catch (err) {
      toast(`Η επαναφορά απέτυχε: ${err.message}`);
    }
  };

  const allTabs = tree.filter((n) => n.name !== 'Journal').flatMap((n) => n.tabs.map((t) => `${n.name}/${t.name}`));
  const movePage = async (target) => {
    const from = moving;
    setMoving(null);
    const result = await act(() => api.move(from.path, target));
    if (!result) return;
    const [nb, tabName] = result.path.split('/');
    setSel({ nb, tab: tabName, path: result.path });
  };

  const ItemActions = ({ path, name, label, onMove }) => (
    <span className="item-actions">
      {onMove && <button type="button" title="Μετακίνηση σε άλλο tab" onClick={(e) => { e.stopPropagation(); onMove(); }}>⇄</button>}
      <button type="button" title="Μετονομασία" onClick={(e) => { e.stopPropagation(); rename(path, name); }}>✎</button>
      <button type="button" title="Διαγραφή" onClick={(e) => { e.stopPropagation(); remove(path, label); }}>✕</button>
    </span>
  );

  if (!ready) return <div className="splash">MyNotes</div>;

  return (
    <div className={`app ${hideLabels ? 'hide-labels' : ''} ${hideDone ? 'hide-done' : ''} ${hideDates ? 'hide-dates' : ''}`}>
      {sidebar === 'hidden' ? (
        <button type="button" className="sidebar-rail" title="Εμφάνιση μενού" onClick={() => setSidebar('full')}>
          »
        </button>
      ) : (
        <aside className={`sidebar ${sidebar}`}>
          <div className="brand">
            <span className="brand-name">MyNotes</span>
            <button
              type="button"
              className="icon-btn"
              title={sidebar === 'mini' ? 'Ανάπτυξη μενού' : 'Σύμπτυξη μενού'}
              onClick={() => setSidebar(sidebar === 'mini' ? 'full' : 'mini')}
            >
              {sidebar === 'mini' ? '»' : '«'}
            </button>
            <button type="button" className="icon-btn" title="Απόκρυψη μενού" onClick={() => setSidebar('hidden')}>✕</button>
          </div>
          <nav className="nav">
            <button type="button" onClick={goToday} title="Σήμερα (Alt+T)">
              <span>📆</span> <span className="label">Σήμερα</span>
            </button>
            <button type="button" className={view === 'tasks' ? 'active' : ''} onClick={() => setView('tasks')} title="Tasks">
              <span>☑</span> <span className="label">Tasks</span>
            </button>
            <button type="button" className={view === 'dashboard' ? 'active' : ''} onClick={() => setView('dashboard')} title="Dashboard">
              <span>📊</span> <span className="label">Dashboard</span>
            </button>
            <button type="button" className={view === 'calendar' ? 'active' : ''} onClick={() => setView('calendar')} title="Ημερολόγιο">
              <span>🗓</span> <span className="label">Ημερολόγιο</span>
            </button>
            <button type="button" className={view === 'reminders' ? 'active' : ''} onClick={() => setView('reminders')} title="Υπενθυμίσεις">
              <span>🔁</span> <span className="label">Υπενθυμίσεις</span>
              {dueCount > 0 && <span className="badge-count">{dueCount}</span>}
            </button>
            <button type="button" className={view === 'people' ? 'active' : ''} onClick={() => setView('people')} title="Επαφές">
              <span>👤</span> <span className="label">Επαφές</span>
            </button>
            <button type="button" onClick={() => setPalette(true)} title="Αναζήτηση παντού (Ctrl+Shift+F)">
              <span>🔍</span> <span className="label">Αναζήτηση</span> <kbd>Ctrl ⇧ F</kbd>
            </button>
            <button type="button" onClick={() => setCapture(true)} title="Καταχώριση (Alt+N)">
              <span>＋</span> <span className="label">Καταχώριση</span> <kbd>Alt N</kbd>
            </button>
          </nav>
          <div className="section-title">
            Notebooks
            <button type="button" title="Νέο notebook" onClick={() => add('notebook', '', 'το νέο notebook')}>＋</button>
          </div>
          <div className="notebooks">
            {tree.map((nb) => (
              <div
                key={nb.name}
                className={`nb ${view === 'page' && notebook?.name === nb.name ? 'active' : ''} ${dragNb === nb.name ? 'dragging' : ''} ${
                  overNb?.name === nb.name && dragNb !== nb.name ? (overNb.after ? 'drop-below' : 'drop-above') : ''
                }`}
                title={`${nb.name} · σύρε για αλλαγή σειράς`}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', nb.name);
                  setDragNb(nb.name);
                }}
                onDragOver={(e) => {
                  if (!dragNb) return;
                  e.preventDefault();
                  const box = e.currentTarget.getBoundingClientRect();
                  const after = e.clientY > box.top + box.height / 2;
                  if (overNb?.name !== nb.name || overNb.after !== after) setOverNb({ name: nb.name, after });
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragNb && overNb && overNb.name !== dragNb) {
                    const names = tree.map((n) => n.name).filter((n) => n !== dragNb);
                    names.splice(names.indexOf(overNb.name) + (overNb.after ? 1 : 0), 0, dragNb);
                    act(() => api.order('', names));
                  }
                  setDragNb(null);
                  setOverNb(null);
                }}
                onDragEnd={() => {
                  setDragNb(null);
                  setOverNb(null);
                }}
                onClick={() => {
                  setSel({ nb: nb.name, tab: null, path: null });
                  setView('page');
                }}
              >
                <span className="nb-initial">{nb.name.slice(0, 2)}</span>
                <span className="nb-name">{nb.name}</span>
                <ItemActions path={nb.name} name={nb.name} label={`notebook "${nb.name}" με όλα τα περιεχόμενά του`} />
              </div>
            ))}
          </div>
          <nav className="nav sidebar-foot">
            <div className={`save-summary ${saveSummary}`} title="Κατάσταση αποθήκευσης">
              <span className="save-dot" />
              <span className="label">
                {{ saved: 'Όλα αποθηκευμένα', dirty: 'Αποθήκευση…', error: 'Σφάλμα αποθήκευσης' }[saveSummary]}
              </span>
            </div>
            <div className="hide-group">
              <span className="label hide-title">Απόκρυψη</span>
              <button type="button" className={hideLabels ? 'on' : ''} onClick={() => setHideLabels(!hideLabels)} title="Απόκρυψη ή εμφάνιση των #labels">
                <span className="sym">#</span><span className="label">labels</span>
              </button>
              <button type="button" className={hideDates ? 'on' : ''} onClick={() => setHideDates(!hideDates)} title="Απόκρυψη ή εμφάνιση των προθεσμιών (🎯) και των follow-ups (⏰)">
                <span className="sym">⏰</span><span className="label">ημ/νίες</span>
              </button>
              <button type="button" className={hideDone ? 'on' : ''} onClick={() => setHideDone(!hideDone)} title="Απόκρυψη ή εμφάνιση των ολοκληρωμένων γραμμών στις σελίδες">
                <span className="sym">✓</span><span className="label">done</span>
              </button>
            </div>
            <button type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} title="Αλλαγή θέματος">
              <span>{theme === 'dark' ? '☀' : '🌙'}</span> <span className="label">{theme === 'dark' ? 'Φωτεινό θέμα' : 'Σκούρο θέμα'}</span>
            </button>
            <button type="button" onClick={exportData} title="Export όλων των δεδομένων σε αρχείο .json">
              <span>⬇</span> <span className="label">Export δεδομένων</span>
            </button>
            <button type="button" onClick={() => importRef.current?.click()} title="Import δεδομένων από αρχείο .json">
              <span>⬆</span> <span className="label">Import δεδομένων</span>
            </button>
            <input
              ref={importRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                importData(e.target.files[0]);
                e.target.value = '';
              }}
            />
          </nav>
        </aside>
      )}

      <main className="main">
        {time.active && (
          <div className="timer-bar">
            <span className="dot" />
            <span className="timer-text">{time.active.text || 'Χρονόμετρο'}</span>
            <span className="timer-elapsed">{elapsed}</span>
            <button type="button" onClick={stopTimer}>■ Διακοπή</button>
          </div>
        )}

        {view === 'page' && (
          <>
            <TabBar
              tabs={notebook?.tabs || []}
              active={tab?.name}
              onSelect={(name) => setSel({ nb: notebook.name, tab: name, path: null })}
              onCreate={async (name) => {
                const result = await act(() => api.create('tab', notebook.name, name));
                if (result) setSel({ nb: notebook.name, tab: result.path.split('/')[1], path: null });
              }}
              onRename={async (old, name) => {
                const from = `${notebook.name}/${old}`;
                const result = await act(() => api.rename(from, name));
                if (!result) return;
                setSel((s) => ({
                  nb: notebook.name,
                  tab: s.tab === old || !s.tab ? result.path.split('/')[1] : s.tab,
                  path: s.path?.startsWith(`${from}/`) ? result.path + s.path.slice(from.length) : s.path,
                }));
              }}
              onDelete={(name) => remove(`${notebook.name}/${name}`, `tab "${name}" με όλες τις σελίδες του`)}
              onReorder={(names) => act(() => api.order(notebook.name, names))}
            />
            <div className="workspace">
              <div className="page-area">
                {page ? (
                  <>
                    <h1 className="page-title">{page.name}</h1>
                    {page.type === 'table' ? (
                      <TableView key={page.path} path={page.path} jump={jump} />
                    ) : (
                      <DocEditor key={page.path} source={source} jump={jump} title={page.name} allowTemplates={notebook.name !== 'Templates'} />
                    )}
                  </>
                ) : (
                  <div className="empty">
                    {!notebook ? 'Δημιούργησε ένα notebook για να ξεκινήσεις.' : !tab ? 'Πρόσθεσε ένα tab με το ＋ επάνω.' : 'Πρόσθεσε μια σελίδα από αριστερά.'}
                  </div>
                )}
              </div>
              <div className={`pages ${pagesOpen ? '' : 'collapsed'}`}>
                <div className="pages-head">
                  {pagesOpen && <span>Σελίδες</span>}
                  <button
                    type="button"
                    className="icon-btn"
                    title={pagesOpen ? 'Σύμπτυξη σελίδων' : 'Εμφάνιση σελίδων'}
                    onClick={() => setPagesOpen(!pagesOpen)}
                  >
                    {pagesOpen ? '»' : '«'}
                  </button>
                </div>
                {pagesOpen && (
                  <>
                    {tab?.pages.map((p) => (
                      <div
                        key={p.path}
                        className={`page-item ${page?.path === p.path ? 'active' : ''}`}
                        onClick={() => {
                          setSel({ nb: notebook.name, tab: tab.name, path: p.path });
                          setJump(null);
                        }}
                      >
                        {p.type === 'table' && <span className="page-kind" title="Πίνακας">▦</span>}
                        <span className="page-name">{p.name}</span>
                        <ItemActions path={p.path} name={p.name} label={`σελίδα "${p.name}"`} onMove={() => setMoving(p)} />
                      </div>
                    ))}
                    {tab && (
                      <>
                      <button type="button" className="page-add" onClick={() => add('page', `${notebook.name}/${tab.name}`, 'τη νέα σελίδα')}>
                        ＋ Νέα σελίδα
                      </button>
                      <button type="button" className="page-add" onClick={() => add('page', `${notebook.name}/${tab.name}`, 'τον νέο πίνακα', 'table')} title="Πίνακας με φίλτρο και ταξινόμηση, π.χ. για links">
                        ▦ Νέος πίνακας
                      </button>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          </>
        )}
        {view === 'tasks' && <TasksView />}
        {view === 'people' && <PeopleView selected={person} onSelect={setPerson} />}
        {view === 'dashboard' && <DashboardView />}
        {view === 'calendar' && <CalendarView />}
        {view === 'reminders' && <RemindersView />}
      </main>

      {notes.map((n) => (
        <NoteWindow
          key={n.id}
          note={n}
          onFocus={() => openNote(n.id, n.title)}
          onClose={() => setNotes((list) => list.filter((x) => x.id !== n.id))}
        />
      ))}
      {moving && (
        <Modal title={`Μετακίνηση της σελίδας "${moving.name}"`} onClose={() => setMoving(null)}>
          <div className="modal-list">
            {allTabs
              .filter((t) => !moving.path.startsWith(`${t}/`))
              .map((t) => (
                <button type="button" key={t} onClick={() => movePage(t)}>
                  {t.replace('/', ' › ')}
                </button>
              ))}
          </div>
        </Modal>
      )}
      {palette && <Palette onClose={() => setPalette(false)} />}
      {capture && <CaptureDialog onClose={() => setCapture(false)} />}
      <DialogHost />
      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className="toast">{t.message}</div>
        ))}
      </div>
    </div>
  );
}
