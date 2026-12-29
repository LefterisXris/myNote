// Πολλαπλοί δρομείς: σύρσιμο με τη ροδέλα (μεσαίο κουμπί) πάνω από γραμμές, ή Alt+κλικ για προσθήκη δρομέα.
// Η πληκτρολόγηση, το Backspace/Delete, τα βέλη, το Home/End, η αντιγραφή και η επικόλληση ισχύουν σε όλους.
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export const multiKey = new PluginKey('multicursor');

const lo = (r) => Math.min(r.from, r.to);
const hi = (r) => Math.max(r.from, r.to);

function inText(doc, pos) {
  return pos >= 0 && pos <= doc.content.size && doc.resolve(pos).parent.isTextblock;
}

/** Μία περιοχή ανά οπτική γραμμή ανάμεσα στα δύο σημεία. Το from είναι η αρχή του συρσίματος, το to ο δρομέας. */
function rangesBetween(view, a, b) {
  const top = Math.min(a.y, b.y);
  const bottom = Math.max(a.y, b.y);
  const ranges = [];
  const seen = new Set();
  for (let y = top; y <= bottom + 0.5; y += 4) {
    const p1 = view.posAtCoords({ left: a.x, top: y });
    const p2 = view.posAtCoords({ left: b.x, top: y });
    if (!p1 || !p2 || !inText(view.state.doc, p1.pos) || !inText(view.state.doc, p2.pos)) continue;
    if (view.state.doc.resolve(p1.pos).parent !== view.state.doc.resolve(p2.pos).parent) continue;
    const key = `${Math.round(view.coordsAtPos(p2.pos).top)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    ranges.push({ from: p1.pos, to: p2.pos });
  }
  return ranges;
}

function setRanges(view, ranges) {
  const tr = view.state.tr.setMeta(multiKey, ranges.length ? { ranges } : null);
  if (ranges.length) tr.setSelection(TextSelection.create(tr.doc, ranges[ranges.length - 1].to));
  view.dispatch(tr);
}

/** Εφαρμόζει μια αλλαγή σε κάθε περιοχή, από το τέλος του εγγράφου προς την αρχή. */
function editAll(view, change) {
  const state = multiKey.getState(view.state);
  const tr = view.state.tr;
  for (const r of [...state.ranges].sort((x, y) => hi(y) - hi(x))) change(tr, lo(r), hi(r), r);
  const ranges = state.ranges.map((r) => {
    const pos = tr.mapping.map(hi(r), 1);
    return { from: pos, to: pos };
  });
  tr.setMeta(multiKey, { ranges });
  tr.setSelection(TextSelection.create(tr.doc, ranges[ranges.length - 1].to));
  view.dispatch(tr.scrollIntoView());
}

function moveAll(view, fn, extend) {
  const { doc } = view.state;
  const ranges = multiKey.getState(view.state).ranges.map((r) => {
    const $pos = doc.resolve(r.to);
    const to = Math.max($pos.start(), Math.min($pos.end(), fn($pos)));
    return { from: extend ? r.from : to, to };
  });
  setRanges(view, ranges);
}

function multiPlugin() {
  return new Plugin({
    key: multiKey,
    state: {
      init: () => null,
      apply(tr, value) {
        const meta = tr.getMeta(multiKey);
        if (meta !== undefined) return meta;
        if (!value) return null;
        // κλικ ή μετακίνηση του κανονικού δρομέα ακυρώνει τους πολλαπλούς
        if (tr.selectionSet && !tr.docChanged) return null;
        return { ranges: value.ranges.map((r) => ({ from: tr.mapping.map(r.from), to: tr.mapping.map(r.to) })) };
      },
    },
    props: {
      decorations(state) {
        const value = multiKey.getState(state);
        if (!value) return null;
        const decos = [];
        for (const r of value.ranges) {
          if (r.from !== r.to) decos.push(Decoration.inline(lo(r), hi(r), { class: 'multi-sel' }));
          decos.push(
            Decoration.widget(r.to, () => {
              const caret = document.createElement('span');
              caret.className = 'multi-caret';
              return caret;
            }, { key: `mc${r.to}`, side: 0, ignoreSelection: true }),
          );
        }
        return DecorationSet.create(state.doc, decos);
      },

      handleDOMEvents: {
        mousedown(view, event) {
          if (event.button === 1) {
            // μεσαίο κουμπί: σύρσιμο για δρομείς σε πολλές γραμμές (και όχι αυτόματη κύλιση του browser)
            event.preventDefault();
            view.focus();
            const start = { x: event.clientX, y: event.clientY };
            const update = (e) => setRanges(view, rangesBetween(view, start, { x: e.clientX, y: e.clientY }));
            const up = (e) => {
              window.removeEventListener('mousemove', update);
              window.removeEventListener('mouseup', up);
              update(e);
            };
            window.addEventListener('mousemove', update);
            window.addEventListener('mouseup', up);
            update(event);
            return true;
          }
          if (event.button === 0 && event.altKey) {
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
            if (!at || !inText(view.state.doc, at.pos)) return false;
            event.preventDefault();
            const current = multiKey.getState(view.state)?.ranges || [
              { from: view.state.selection.anchor, to: view.state.selection.head },
            ];
            const ranges = [...current.filter((r) => r.to !== at.pos), { from: at.pos, to: at.pos }];
            setRanges(view, ranges.sort((x, y) => x.to - y.to));
            return true;
          }
          return false;
        },
        auxclick: (_view, event) => {
          if (event.button === 1) event.preventDefault();
          return event.button === 1;
        },
        copy(view, event) {
          const value = multiKey.getState(view.state);
          if (!value || !value.ranges.some((r) => r.from !== r.to)) return false;
          event.clipboardData.setData('text/plain', value.ranges.map((r) => view.state.doc.textBetween(lo(r), hi(r))).join('\n'));
          event.preventDefault();
          return true;
        },
      },

      handleTextInput(view, _from, _to, text) {
        if (!multiKey.getState(view.state)) return false;
        editAll(view, (tr, from, to) => tr.insertText(text, from, to));
        return true;
      },

      handlePaste(view, event) {
        const value = multiKey.getState(view.state);
        const text = event.clipboardData?.getData('text/plain');
        if (!value || !text) return false;
        const lines = text.replace(/\r/g, '').replace(/\n$/, '').split('\n');
        const perLine = lines.length === value.ranges.length;
        const order = new Map([...value.ranges].sort((x, y) => x.to - y.to).map((r, i) => [r, i]));
        editAll(view, (tr, from, to, r) => tr.insertText(perLine ? lines[order.get(r)] : lines.join(' '), from, to));
        return true;
      },

      handleKeyDown(view, event) {
        const value = multiKey.getState(view.state);
        if (!value) return false;
        const mod = event.ctrlKey || event.metaKey;
        switch (event.key) {
          case 'Escape':
            view.dispatch(view.state.tr.setMeta(multiKey, null));
            return true;
          case 'Backspace':
            editAll(view, (tr, from, to) => {
              if (from < to) tr.delete(from, to);
              else if (tr.doc.resolve(from).parentOffset > 0) tr.delete(from - 1, from);
            });
            return true;
          case 'Delete':
            editAll(view, (tr, from, to) => {
              const $pos = tr.doc.resolve(to);
              if (from < to) tr.delete(from, to);
              else if (to < $pos.end()) tr.delete(to, to + 1);
            });
            return true;
          case 'ArrowLeft':
            moveAll(view, ($pos) => $pos.pos - 1, event.shiftKey);
            return true;
          case 'ArrowRight':
            moveAll(view, ($pos) => $pos.pos + 1, event.shiftKey);
            return true;
          case 'Home':
            moveAll(view, ($pos) => $pos.start(), event.shiftKey);
            return true;
          case 'End':
            moveAll(view, ($pos) => $pos.end(), event.shiftKey);
            return true;
          default:
            // οι συνδυασμοί με Ctrl (αντιγραφή, επικόλληση) και η απλή πληκτρολόγηση συνεχίζουν κανονικά
            if (mod || event.key.length === 1 || ['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return false;
            view.dispatch(view.state.tr.setMeta(multiKey, null));
            return false;
        }
      },
    },
  });
}

export const MultiCursor = Extension.create({
  name: 'multiCursor',
  priority: 1100,
  addProseMirrorPlugins() {
    return [multiPlugin()];
  },
});
