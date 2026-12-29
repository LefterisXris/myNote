import { useEffect, useRef, useState } from 'react';

/** Πεδίο που γράφεις επί τόπου: Enter αποθηκεύει, Esc ακυρώνει. */
function InlineInput({ initial = '', placeholder, onCommit, onCancel }) {
  const [value, setValue] = useState(initial);
  const done = useRef(false);
  const finish = (commit) => {
    if (done.current) return;
    done.current = true;
    const name = value.trim();
    if (commit && name && name !== initial) onCommit(name);
    else onCancel();
  };
  return (
    <input
      className="tab-input"
      autoFocus
      value={value}
      placeholder={placeholder}
      size={Math.max(8, value.length + 1)}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(true);
        else if (e.key === 'Escape') finish(false);
      }}
      onBlur={() => finish(true)}
    />
  );
}

/**
 * Τα tabs ενός notebook.
 * - σύρσιμο για αλλαγή σειράς
 * - αργό δεύτερο κλικ στο ενεργό tab για μετονομασία επί τόπου
 * - δεξί κλικ για μετονομασία ή διαγραφή
 * - το ＋ ανοίγει πεδίο επί τόπου για νέο tab
 */
export default function TabBar({ tabs, active, onSelect, onCreate, onRename, onDelete, onReorder }) {
  const [editing, setEditing] = useState(null); // όνομα tab ή '+' για νέο
  const [menu, setMenu] = useState(null);
  const [dragging, setDragging] = useState(null);
  const [over, setOver] = useState(null); // { name, after }
  const renameTimer = useRef(null);

  useEffect(() => {
    if (!menu) return undefined;
    const close = () => setMenu(null);
    window.addEventListener('mousedown', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('blur', close);
    };
  }, [menu]);
  useEffect(() => () => clearTimeout(renameTimer.current), []);

  const click = (name) => {
    clearTimeout(renameTimer.current);
    if (name !== active) {
      onSelect(name);
      return;
    }
    // δεύτερο, αργό κλικ στο ήδη ενεργό tab: μετονομασία (το γρήγορο διπλό κλικ το ακυρώνει)
    renameTimer.current = setTimeout(() => setEditing(name), 350);
  };

  const drop = () => {
    if (dragging && over && over.name !== dragging) {
      const names = tabs.map((t) => t.name).filter((n) => n !== dragging);
      names.splice(names.indexOf(over.name) + (over.after ? 1 : 0), 0, dragging);
      onReorder(names);
    }
    setDragging(null);
    setOver(null);
  };

  return (
    <div className="tabs" onDragOver={(e) => dragging && e.preventDefault()} onDrop={drop}>
      {tabs.map((t) =>
        editing === t.name ? (
          <div key={t.name} className="tab active editing">
            <InlineInput initial={t.name} onCommit={(name) => { setEditing(null); onRename(t.name, name); }} onCancel={() => setEditing(null)} />
          </div>
        ) : (
          <div
            key={t.name}
            className={`tab ${active === t.name ? 'active' : ''} ${dragging === t.name ? 'dragging' : ''} ${
              over?.name === t.name && dragging !== t.name ? (over.after ? 'drop-after' : 'drop-before') : ''
            }`}
            title={active === t.name ? 'Κλικ ξανά για μετονομασία · σύρε για αλλαγή σειράς · δεξί κλικ για περισσότερα' : undefined}
            draggable
            onClick={() => click(t.name)}
            onDoubleClick={() => clearTimeout(renameTimer.current)}
            onContextMenu={(e) => {
              e.preventDefault();
              clearTimeout(renameTimer.current);
              setMenu({ x: e.clientX, y: e.clientY, name: t.name });
            }}
            onDragStart={(e) => {
              clearTimeout(renameTimer.current);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', t.name);
              setDragging(t.name);
            }}
            onDragOver={(e) => {
              if (!dragging) return;
              e.preventDefault();
              const box = e.currentTarget.getBoundingClientRect();
              const after = e.clientX > box.left + box.width / 2;
              if (over?.name !== t.name || over.after !== after) setOver({ name: t.name, after });
            }}
            onDragEnd={() => {
              setDragging(null);
              setOver(null);
            }}
          >
            {t.name}
          </div>
        ),
      )}
      {editing === '+' ? (
        <div className="tab active editing">
          <InlineInput placeholder="Όνομα tab" onCommit={(name) => { setEditing(null); onCreate(name); }} onCancel={() => setEditing(null)} />
        </div>
      ) : (
        <button type="button" className="tab add" title="Νέο tab" onClick={() => setEditing('+')}>
          ＋
        </button>
      )}
      {menu && (
        <div className="status-menu" style={{ left: menu.x, top: menu.y }} onMouseDown={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => { setEditing(menu.name); setMenu(null); }}>Μετονομασία</button>
          <button type="button" className="danger-item" onClick={() => { const name = menu.name; setMenu(null); onDelete(name); }}>Διαγραφή…</button>
        </div>
      )}
    </div>
  );
}
