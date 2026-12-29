// Επεκτάσεις του editor: γραμμές-tasks, tokens, εικόνες, @ αναφορές.
import { Extension, Node, InputRule, mergeAttributes } from '@tiptap/core';
import { Paragraph } from '@tiptap/extension-paragraph';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { Suggestion } from '@tiptap/suggestion';
import StarterKit from '@tiptap/starter-kit';
import { Highlight } from '@tiptap/extension-highlight';
import { TextStyle, Color } from '@tiptap/extension-text-style';
import {
  genId,
  KINDS,
  KIND_EMOJI,
  KIND_LABELS,
  STATUSES,
  STATUS_LABELS,
  MENTION_RE,
  LABEL_RE,
  FOLLOWUP_RE,
  JIRA_RE,
  formatMinutes,
  plainText,
} from '../../shared/rows.js';
import { api } from './api.js';
import { getState, refresh, toggleTimer, addTime, ui, today, fold } from './store.js';

const CLEAR = { status: null, priority: false, kind: null };

const dataAttr = (name, attr) => ({
  default: null,
  keepOnSplit: false,
  parseHTML: (el) => el.getAttribute(attr),
  renderHTML: (attrs) => (attrs[name] ? { [attr]: attrs[name] } : {}),
});

/** Εφαρμόζει αλλαγή attributes σε κάθε παράγραφο της επιλογής. */
export function mapRows(editor, fn) {
  const { state, view } = editor;
  const { from, to } = state.selection;
  const tr = state.tr;
  let changed = false;
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name !== 'paragraph') return true;
    tr.setNodeMarkup(pos, null, { ...node.attrs, ...fn(node.attrs) });
    changed = true;
    return false;
  });
  if (changed) view.dispatch(tr);
  return changed;
}

export const cycleCheckbox = (editor) =>
  mapRows(editor, (a) => ({ status: !a.status ? 'todo' : a.status === 'done' ? null : 'done' }));
export const togglePriority = (editor) => mapRows(editor, (a) => ({ priority: !a.priority }));
export const cycleKind = (editor) =>
  mapRows(editor, (a) => ({ kind: KINDS[KINDS.indexOf(a.kind) + 1] ?? null }));

/** Η τρέχουσα παράγραφος και η θέση της, ή null. */
export function currentRow(editor) {
  const { $from } = editor.state.selection;
  if ($from.parent.type.name !== 'paragraph') return null;
  return { node: $from.parent, pos: $from.before() };
}

/** Εξασφαλίζει ότι η τρέχουσα γραμμή έχει id και το επιστρέφει. */
export function ensureRowId(editor) {
  const row = currentRow(editor);
  if (!row) return null;
  if (row.node.attrs.rowId) return { id: row.node.attrs.rowId, text: row.node.textContent };
  const id = genId();
  editor.view.dispatch(editor.state.tr.setNodeMarkup(row.pos, null, { ...row.node.attrs, rowId: id }));
  return { id, text: row.node.textContent };
}

/** Βάζει ή αντικαθιστά το ⏰ημερομηνία στην τρέχουσα γραμμή. Κενή ημερομηνία το αφαιρεί. */
export function setFollowUp(editor, date) {
  const row = currentRow(editor);
  if (!row) return;
  const tr = editor.state.tr;
  let found = null;
  row.node.forEach((child, offset) => {
    if (!child.isText || found) return;
    const m = [...child.text.matchAll(FOLLOWUP_RE)][0];
    if (m) found = { from: row.pos + 1 + offset + m.index, to: row.pos + 1 + offset + m.index + m[0].length };
  });
  if (found) {
    if (date) tr.insertText(`⏰${date}`, found.from, found.to);
    else tr.delete(found.from, found.to);
  } else if (date) {
    const end = row.pos + row.node.nodeSize - 1;
    const space = row.node.textContent && !/\s$/.test(row.node.textContent) ? ' ' : '';
    tr.insertText(`${space}⏰${date}`, end);
  }
  editor.view.dispatch(tr);
}

// ---------------------------------------------------------------- παράγραφος-γραμμή

const RowParagraph = Paragraph.extend({
  priority: 1000,

  addAttributes() {
    return {
      status: dataAttr('status', 'data-status'),
      kind: dataAttr('kind', 'data-kind'),
      rowId: dataAttr('rowId', 'data-row-id'),
      priority: {
        default: false,
        keepOnSplit: false,
        parseHTML: (el) => el.hasAttribute('data-priority'),
        renderHTML: (attrs) => (attrs.priority ? { 'data-priority': '' } : {}),
      },
    };
  },

  addKeyboardShortcuts() {
    const run = (fn) => () => fn(this.editor) || true;
    return {
      'Mod-1': run(cycleCheckbox),
      'Mod-2': run(togglePriority),
      'Mod-3': run(cycleKind),
      'Alt-1': run(cycleCheckbox),
      'Alt-2': run(togglePriority),
      'Alt-3': run(cycleKind),
      'Mod-.': () => this.editor.commands.toggleBulletList(),
      'Mod-,': () => this.editor.commands.toggleOrderedList(),
      Enter: () => {
        const { $from } = this.editor.state.selection;
        const node = $from.parent;
        if (node.type.name !== 'paragraph' || !node.attrs.status) return false;
        if (node.content.size === 0) {
          return this.editor.commands.updateAttributes('paragraph', { ...CLEAR, rowId: null });
        }
        const inList = $from.depth > 1 && $from.node($from.depth - 1).type.name === 'listItem';
        const chain = this.editor.chain();
        if (inList) chain.splitListItem('listItem');
        else chain.splitBlock();
        return chain.updateAttributes('paragraph', { ...CLEAR, status: 'todo', rowId: null }).run();
      },
      Backspace: () => {
        const { $from, empty } = this.editor.state.selection;
        const a = $from.parent.attrs;
        if (!empty || $from.parentOffset !== 0 || $from.parent.type.name !== 'paragraph') return false;
        if (!a.status && !a.priority && !a.kind) return false;
        return this.editor.commands.updateAttributes('paragraph', CLEAR);
      },
    };
  },

  addInputRules() {
    return [
      new InputRule({
        find: /^\[( |x)?\]\s$/,
        handler: ({ range, match, chain }) => {
          chain()
            .deleteRange(range)
            .updateAttributes('paragraph', { status: match[1] === 'x' ? 'done' : 'todo' })
            .run();
        },
      }),
    ];
  },
});

// ---------------------------------------------------------------- εικόνα με resize

const Image = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: null },
      width: {
        default: null,
        parseHTML: (el) => Number(el.getAttribute('width')) || null,
        renderHTML: (attrs) => (attrs.width ? { width: attrs.width } : {}),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'img[src]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['img', mergeAttributes(HTMLAttributes)];
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      let current = node;
      const dom = document.createElement('div');
      dom.className = 'image-wrap';
      const img = document.createElement('img');
      const handle = document.createElement('span');
      handle.className = 'image-handle';
      handle.title = 'Σύρε για αλλαγή μεγέθους';
      dom.append(img, handle);
      const sync = () => {
        img.src = current.attrs.src;
        img.alt = current.attrs.alt || '';
        img.style.width = current.attrs.width ? `${current.attrs.width}px` : '';
      };
      sync();
      handle.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const startX = e.clientX;
        const startW = img.offsetWidth;
        const move = (ev) => {
          img.style.width = `${Math.max(40, startW + ev.clientX - startX)}px`;
        };
        const up = () => {
          window.removeEventListener('mousemove', move);
          window.removeEventListener('mouseup', up);
          const pos = getPos();
          if (pos == null) return;
          editor.view.dispatch(
            editor.state.tr.setNodeMarkup(pos, null, { ...current.attrs, width: Math.round(img.offsetWidth) }),
          );
        };
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
      });
      return {
        dom,
        update(next) {
          if (next.type !== current.type) return false;
          current = next;
          sync();
          return true;
        },
        stopEvent: (e) => e.target === handle,
        ignoreMutation: () => true,
      };
    };
  },
});

async function insertImages(view, files, pos) {
  for (const file of files) {
    try {
      const { url } = await api.uploadAsset(file);
      const node = view.state.schema.nodes.image.create({ src: url });
      const tr = view.state.tr;
      if (pos == null) tr.replaceSelectionWith(node);
      else tr.insert(pos, node);
      view.dispatch(tr.scrollIntoView());
    } catch (err) {
      ui.toast(`Η εικόνα δεν αποθηκεύτηκε: ${err.message}`);
    }
  }
}

const imageFiles = (list) => [...(list || [])].filter((f) => f.type.startsWith('image/'));

// ---------------------------------------------------------------- widgets και tokens

function statusMenu(x, y, current, onPick) {
  document.querySelector('.status-menu')?.remove();
  const menu = document.createElement('div');
  menu.className = 'status-menu';
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
  for (const status of STATUSES) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = status === current ? 'active' : '';
    item.innerHTML = `<span class="row-check" data-status="${status}"></span>`;
    item.append(STATUS_LABELS[status]);
    item.addEventListener('mousedown', (e) => {
      e.preventDefault();
      menu.remove();
      onPick(status);
    });
    menu.append(item);
  }
  document.body.append(menu);
  const close = (e) => {
    if (menu.contains(e.target)) return;
    menu.remove();
    window.removeEventListener('mousedown', close, true);
  };
  setTimeout(() => window.addEventListener('mousedown', close, true));
}

function gutter(attrs) {
  return (view, getPos) => {
    const el = document.createElement('span');
    el.className = 'row-gutter';
    el.contentEditable = 'false';
    const setStatus = (status) => {
      const pos = getPos();
      if (pos == null) return;
      const $pos = view.state.doc.resolve(pos);
      view.dispatch(view.state.tr.setNodeMarkup($pos.before(), null, { ...$pos.parent.attrs, status }));
    };
    if (attrs.status) {
      const box = document.createElement('span');
      box.className = 'row-check';
      box.dataset.status = attrs.status;
      box.title = `${STATUS_LABELS[attrs.status]} (δεξί κλικ για αλλαγή)`;
      box.addEventListener('mousedown', (e) => {
        e.preventDefault();
        if (e.button === 0) setStatus(attrs.status === 'done' ? 'todo' : 'done');
      });
      box.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        statusMenu(e.clientX, e.clientY, attrs.status, setStatus);
      });
      el.append(box);
    }
    if (attrs.priority) {
      const p = document.createElement('span');
      p.className = 'row-prio';
      p.textContent = '!';
      p.title = 'Προτεραιότητα';
      el.append(p);
    }
    if (attrs.kind) {
      const k = document.createElement('span');
      k.className = 'row-kind';
      k.textContent = KIND_EMOJI[attrs.kind];
      k.title = KIND_LABELS[attrs.kind];
      el.append(k);
    }
    return el;
  };
}

function tools(id, total, active, hasNote) {
  return (view, getPos) => {
    const el = document.createElement('span');
    el.className = `row-tools${total || active || hasNote ? ' has-data' : ''}`;
    el.contentEditable = 'false';
    const text = () => {
      const pos = getPos();
      return pos == null ? '' : view.state.doc.resolve(pos).parent.textContent;
    };
    const button = (cls, label, title, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = cls;
      b.textContent = label;
      b.title = title;
      b.addEventListener('mousedown', (e) => {
        e.preventDefault();
        onClick();
      });
      el.append(b);
    };
    if (total) button('rt-time', formatMinutes(total), 'Προσθήκη χρόνου', () => addTime(id));
    button(
      `rt-timer${active ? ' active' : ''}`,
      active ? '■' : '▶',
      active ? 'Διακοπή χρονομέτρου' : 'Έναρξη χρονομέτρου',
      () => toggleTimer(id, text()),
    );
    if (!hasNote) button('rt-note', '☰', 'Προσθήκη σημειώσεων στη γραμμή', () => ui.openNote(id, text()));
    return el;
  };
}

/** Ένδειξη ότι η γραμμή έχει συνημμένες σημειώσεις. Κλικ τις ανοίγει, το ποντίκι δείχνει προεπισκόπηση. */
function noteChip(id) {
  return (view, getPos) => {
    const el = document.createElement('span');
    el.className = 'note-chip';
    el.contentEditable = 'false';
    el.textContent = '☰';
    el.title = 'Η γραμμή έχει σημειώσεις';
    let loaded = false;
    el.addEventListener('mouseenter', async () => {
      if (loaded) return;
      loaded = true;
      try {
        const { content } = await api.note(id);
        const preview = content.split('\n').map((l) => plainText(l)).filter(Boolean).slice(0, 8).join('\n');
        if (preview) el.title = preview;
      } catch {
        loaded = false;
      }
    });
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const pos = getPos();
      ui.openNote(id, pos == null ? '' : view.state.doc.resolve(pos).parent.textContent);
    });
    return el;
  };
}

const TOKENS = [
  [MENTION_RE, (m) => ({ class: 'tok tok-mention', 'data-handle': m[1], title: 'Ctrl+κλικ για την επαφή' })],
  [LABEL_RE, () => ({ class: 'tok tok-label' })],
  [FOLLOWUP_RE, (m) => ({ class: `tok tok-due${m[1] < today() ? ' overdue' : ''}`, title: 'Ημερομηνία follow-up' })],
  [JIRA_RE, () => ({ class: 'tok tok-jira' })],
];

export const rowKey = new PluginKey('rows');

function rowPlugin() {
  return new Plugin({
    key: rowKey,

    // θέση του block που τονίζεται προσωρινά μετά από μετάβαση σε γραμμή
    state: {
      init: () => null,
      apply(tr, value) {
        const meta = tr.getMeta(rowKey);
        if (meta && 'flash' in meta) return meta.flash;
        return value == null ? null : tr.mapping.map(value);
      },
    },

    // Κάθε task παίρνει μοναδικό id. Τα διπλότυπα (π.χ. από copy-paste) διορθώνονται.
    appendTransaction(transactions, _old, state) {
      if (!transactions.some((t) => t.docChanged)) return null;
      const seen = new Set();
      let tr = null;
      state.doc.descendants((node, pos) => {
        if (node.type.name !== 'paragraph') return node.type.name !== 'codeBlock';
        const { status, rowId } = node.attrs;
        let next = rowId;
        if (rowId && seen.has(rowId)) next = status ? genId() : null;
        else if (!rowId && status) next = genId();
        if (next) seen.add(next);
        if (next !== rowId) {
          tr = tr || state.tr;
          tr.setNodeMarkup(pos, null, { ...node.attrs, rowId: next });
        }
        return false;
      });
      return tr ? tr.setMeta('addToHistory', false) : null;
    },

    props: {
      decorations(state) {
        const { time, noteIds } = getState();
        const decos = [];
        const flash = rowKey.getState(state);
        const flashNode = flash == null ? null : state.doc.nodeAt(flash);
        if (flashNode) decos.push(Decoration.node(flash, flash + flashNode.nodeSize, { class: 'flash' }));
        state.doc.descendants((node, pos) => {
          if (node.type.name === 'codeBlock') return false;
          if (!node.isTextblock) return true;
          if (node.type.name === 'paragraph') {
            const a = node.attrs;
            if (a.status || a.priority || a.kind) {
              decos.push(
                Decoration.widget(pos + 1, gutter(a), {
                  side: -1,
                  key: `g|${a.status}|${a.priority}|${a.kind}`,
                  stopEvent: () => true,
                  ignoreSelection: true,
                }),
              );
            }
            if (a.rowId) {
              const total = time.totals[a.rowId] || 0;
              const active = time.active?.id === a.rowId;
              const hasNote = noteIds.has(a.rowId);
              if (hasNote) {
                decos.push(
                  Decoration.widget(pos + node.nodeSize - 1, noteChip(a.rowId), {
                    side: 1,
                    key: `n|${a.rowId}`,
                    stopEvent: () => true,
                    ignoreSelection: true,
                  }),
                );
              }
              decos.push(
                Decoration.widget(pos + node.nodeSize - 1, tools(a.rowId, total, active, hasNote), {
                  side: 2,
                  key: `t|${a.rowId}|${total}|${active}|${hasNote}`,
                  stopEvent: () => true,
                  ignoreSelection: true,
                }),
              );
            }
          }
          node.forEach((child, offset) => {
            if (!child.isText || child.marks.some((m) => m.type.name === 'code')) return;
            const base = pos + 1 + offset;
            for (const [re, attrs] of TOKENS) {
              for (const m of child.text.matchAll(re)) {
                decos.push(Decoration.inline(base + m.index, base + m.index + m[0].length, attrs(m)));
              }
            }
          });
          return false;
        });
        return DecorationSet.create(state.doc, decos);
      },

      handleClick(_view, _pos, event) {
        if (!(event.ctrlKey || event.metaKey)) return false;
        const mention = event.target.closest?.('.tok-mention');
        if (mention) {
          ui.openPerson(mention.dataset.handle);
          return true;
        }
        const link = event.target.closest?.('a[href]');
        if (link) {
          window.open(link.href, '_blank', 'noopener');
          return true;
        }
        return false;
      },

      handlePaste(view, event) {
        const data = event.clipboardData;
        const files = imageFiles(data?.files);
        if (!files.length || data.getData('text/plain')) return false;
        event.preventDefault();
        insertImages(view, files);
        return true;
      },

      handleDrop(view, event) {
        const files = imageFiles(event.dataTransfer?.files);
        if (!files.length) return false;
        event.preventDefault();
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
        const $at = at ? view.state.doc.resolve(at.pos) : null;
        const pos = $at && $at.depth >= 1 ? $at.after(1) : null;
        insertImages(view, files, pos);
        return true;
      },
    },
  });
}

// ---------------------------------------------------------------- @ αυτόματη συμπλήρωση

function mentionPopup() {
  let el = null;
  let items = [];
  let index = 0;
  let pick = () => {};
  const draw = () => {
    el.innerHTML = '';
    items.forEach((item, i) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = i === index ? 'active' : '';
      const main = document.createElement('span');
      main.textContent = item.create ? `Νέα επαφή @${item.handle}` : `@${item.handle}`;
      const sub = document.createElement('small');
      sub.textContent = item.create ? '' : [item.name, item.role].filter(Boolean).join(' · ');
      row.append(main, sub);
      row.addEventListener('mousedown', (e) => {
        e.preventDefault();
        pick(item);
      });
      el.append(row);
    });
    el.style.display = items.length ? '' : 'none';
  };
  const update = (props) => {
    items = props.items;
    index = Math.min(index, Math.max(0, items.length - 1));
    pick = (item) => props.command(item);
    const rect = props.clientRect?.();
    if (rect) {
      el.style.left = `${rect.left}px`;
      el.style.top = `${rect.bottom + 4}px`;
    }
    draw();
  };
  return {
    onStart(props) {
      el = document.createElement('div');
      el.className = 'mention-popup';
      document.body.append(el);
      index = 0;
      update(props);
    },
    onUpdate: update,
    onKeyDown({ event }) {
      if (!items.length) return false;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        index = (index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
        draw();
        return true;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        pick(items[index]);
        return true;
      }
      if (event.key === 'Escape') {
        el.style.display = 'none';
        items = [];
        return true;
      }
      return false;
    },
    onExit() {
      el?.remove();
      el = null;
    },
  };
}

const HANDLE_OK = /^[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)*$/u;

const Rows = Extension.create({
  name: 'rows',
  addProseMirrorPlugins() {
    return [
      rowPlugin(),
      Suggestion({
        editor: this.editor,
        pluginKey: new PluginKey('mention'),
        char: '@',
        items: ({ query }) => {
          const q = fold(query);
          const people = getState().people;
          const found = people
            .filter((p) => fold(`${p.handle} ${p.name} ${p.role} ${p.areas}`).includes(q))
            .slice(0, 8);
          if (query && HANDLE_OK.test(query) && !people.some((p) => p.handle === query.toLowerCase())) {
            found.push({ create: true, handle: query.toLowerCase() });
          }
          return found;
        },
        command: async ({ editor, range, props }) => {
          editor.chain().focus().insertContentAt(range, `@${props.handle} `).run();
          if (props.create) {
            try {
              await api.createPerson({ handle: props.handle, name: props.handle });
              await refresh('people');
              ui.toast(`Δημιουργήθηκε η επαφή @${props.handle}`);
            } catch (err) {
              ui.toast(err.message);
            }
          }
        },
        render: mentionPopup,
      }),
    ];
  },
});

export function buildExtensions() {
  return [
    StarterKit.configure({
      paragraph: false,
      blockquote: false,
      link: { openOnClick: false, autolink: true, HTMLAttributes: { title: 'Ctrl+κλικ για άνοιγμα' } },
    }),
    RowParagraph,
    Image,
    Highlight,
    TextStyle,
    Color,
    Rows,
  ];
}

/** Η θέση στο έγγραφο του block που αντιστοιχεί στη γραμμή αρχείου (0-based). */
export function posForLine(doc, target) {
  let line = 0;
  let found = null;
  doc.descendants((node, pos) => {
    if (found !== null) return false;
    const name = node.type.name;
    if (name === 'bulletList' || name === 'orderedList' || name === 'listItem') return true;
    const size = name === 'codeBlock' ? node.textContent.split('\n').length + 2 : 1;
    if (target < line + size) found = pos;
    line += size;
    return false;
  });
  return found;
}

/** Η θέση της επικεφαλίδας που αρχίζει με το κείμενο, ή null. */
export function posForHeading(doc, prefix) {
  let found = null;
  doc.forEach((node, pos) => {
    if (found === null && node.type.name === 'heading' && node.textContent.startsWith(prefix)) found = pos;
  });
  return found;
}

/** Η θέση της γραμμής με το συγκεκριμένο id, ή null. */
export function posForRow(doc, id) {
  let found = null;
  doc.descendants((node, pos) => {
    if (found === null && node.type.name === 'paragraph' && node.attrs.rowId === id) found = pos;
    return found === null;
  });
  return found;
}
