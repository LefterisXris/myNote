// Markdown <-> έγγραφο editor (ProseMirror JSON).
// Κάθε γραμμή του αρχείου αντιστοιχεί σε ένα block: η κενή γραμμή είναι κενή παράγραφος.

import { parseContent, formatContent, indentWidth } from './rows.js';

const PUNCT = /[!-/:-@[-`{-~]/;

// ---------------------------------------------------------------- parse

export function mdToDoc(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  const content = parseBlocks(lines);
  if (!content.length) content.push({ type: 'paragraph' });
  return { type: 'doc', content };
}

function paragraph(src) {
  const { status, priority, kind, id, text } = parseContent(src);
  const node = { type: 'paragraph', attrs: { status, priority, kind, rowId: id } };
  const content = parseInline(text);
  if (content.length) node.content = content;
  return node;
}

function dedent(line, n) {
  let i = 0;
  let w = 0;
  while (i < line.length && w < n) {
    if (line[i] === ' ') w += 1;
    else if (line[i] === '\t') w += 4;
    else break;
    i++;
  }
  return line.slice(i);
}

const BULLET_RE = /^([-*+])(?:\s+(.*))?$/su;
const ORDERED_RE = /^(\d{1,9})\.(?:\s+(.*))?$/su;
const HR_RE = /^(?:-{3,}|_{3,}|\*{3,})$/;
const FENCE_RE = /^(`{3,}|~{3,})\s*([^\s`]*)\s*$/;
const HEADING_RE = /^(#{1,6})\s+(.*)$/su;
const IMAGE_RE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;
const IMG_TAG_RE = /^<img\s+([^>]*?)\/?>$/i;

function listMatch(s) {
  if (HR_RE.test(s)) return null;
  let m = BULLET_RE.exec(s);
  if (m) return { type: 'bulletList', rest: m[2] || '' };
  m = ORDERED_RE.exec(s);
  if (m) return { type: 'orderedList', rest: m[2] || '', start: Number(m[1]) };
  return null;
}

function attr(src, name) {
  const m = new RegExp(`${name}\\s*=\\s*"([^"]*)"`, 'i').exec(src);
  return m ? m[1] : null;
}

function parseBlocks(lines) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const indent = indentWidth(line);
    const s = line.trim();

    if (s === '') {
      out.push({ type: 'paragraph' });
      i++;
      continue;
    }

    let m = FENCE_RE.exec(s);
    if (m) {
      const fence = m[1];
      const body = [];
      let j = i + 1;
      while (j < lines.length && !lines[j].trim().startsWith(fence)) {
        body.push(dedent(lines[j], indent));
        j++;
      }
      const node = { type: 'codeBlock', attrs: { language: m[2] || null } };
      if (body.length && body.join('\n') !== '') node.content = [{ type: 'text', text: body.join('\n') }];
      out.push(node);
      i = j + 1;
      continue;
    }

    if (HR_RE.test(s)) {
      out.push({ type: 'horizontalRule' });
      i++;
      continue;
    }

    m = HEADING_RE.exec(s);
    if (m) {
      const node = { type: 'heading', attrs: { level: m[1].length } };
      const content = parseInline(m[2]);
      if (content.length) node.content = content;
      out.push(node);
      i++;
      continue;
    }

    m = IMAGE_RE.exec(s);
    if (m) {
      out.push({ type: 'image', attrs: { src: m[2], alt: m[1] || null, width: null, x: null } });
      i++;
      continue;
    }
    m = IMG_TAG_RE.exec(s);
    if (m && attr(m[1], 'src')) {
      const width = Number(attr(m[1], 'width')) || null;
      const x = Number(attr(m[1], 'data-x')) || null;
      out.push({ type: 'image', attrs: { src: attr(m[1], 'src'), alt: attr(m[1], 'alt') || null, width, x } });
      i++;
      continue;
    }

    const lm = listMatch(s);
    if (lm) {
      const list = { type: lm.type, content: [] };
      if (lm.type === 'orderedList') list.attrs = { start: lm.start };
      let j = i;
      while (j < lines.length) {
        const cur = lines[j];
        const curIndent = indentWidth(cur);
        const item = cur.trim() === '' ? null : listMatch(cur.trim());
        if (!item || item.type !== lm.type || curIndent !== indent) break;
        // παιδιά: οι επόμενες γραμμές με μεγαλύτερη εσοχή
        const children = [];
        let k = j + 1;
        while (k < lines.length) {
          if (lines[k].trim() === '') {
            let n = k;
            while (n < lines.length && lines[n].trim() === '') n++;
            if (n < lines.length && indentWidth(lines[n]) > indent) {
              children.push(lines[k]);
              k++;
              continue;
            }
            break;
          }
          if (indentWidth(lines[k]) <= indent) break;
          children.push(lines[k]);
          k++;
        }
        const widths = children.filter((c) => c.trim() !== '').map(indentWidth);
        const min = widths.length ? Math.min(...widths) : 0;
        const kids = parseBlocks(children.map((c) => dedent(c, min)));
        list.content.push({ type: 'listItem', content: [paragraph(item.rest), ...kids] });
        j = k;
      }
      out.push(list);
      i = j;
      continue;
    }

    out.push(paragraph(s));
    i++;
  }
  return out;
}

// ---------------------------------------------------------------- inline parse

function runLength(src, i, ch) {
  let n = 0;
  while (src[i + n] === ch) n++;
  return n;
}

function findCodeClose(src, from, n) {
  let j = from;
  while (j < src.length) {
    if (src[j] === '`') {
      const r = runLength(src, j, '`');
      if (r === n) return j;
      j += r;
    } else j++;
  }
  return -1;
}

/** Βρίσκει το κλείσιμο ενός * (n=1) ή ** (n=2) που άνοιξε πριν από το from. */
function findStarClose(src, from, n) {
  let other = false;
  let j = from;
  while (j < src.length) {
    const c = src[j];
    if (c === '\\') {
      j += 2;
      continue;
    }
    if (c === '`') {
      const r = runLength(src, j, '`');
      const close = findCodeClose(src, j + r, r);
      j = close === -1 ? j + r : close + r;
      continue;
    }
    if (c === '*') {
      const r = runLength(src, j, '*');
      if (r === 1 && /\s/.test(src[j - 1] || 'x') && /\s/.test(src[j + 1] || 'x')) {
        j += 1;
        continue;
      }
      if (n === 2) {
        if (r === 1) other = !other;
        else if (r === 3) return other ? j + 1 : j;
        else return j;
      } else {
        if (r === 1) {
          if (!other) return j;
        } else if (r === 2) other = !other;
        else if (r === 3) return other ? j + 2 : j;
        else return j;
      }
      j += r;
      continue;
    }
    j++;
  }
  return -1;
}

function findTagClose(src, from, open, close) {
  let depth = 1;
  let j = from;
  while (j < src.length) {
    if (src.startsWith(close, j)) {
      depth--;
      if (depth === 0) return j;
      j += close.length;
    } else if (src.startsWith(open, j)) {
      depth++;
      j += open.length;
    } else j++;
  }
  return -1;
}

const SPAN_RE = /^<span style="color:\s*([^";]+);?\s*">/;
const BR_RE = /^<br\s*\/?>/i;

export function parseInline(src, marks = []) {
  const out = [];
  let buf = '';
  const flush = () => {
    if (!buf) return;
    const node = { type: 'text', text: buf };
    if (marks.length) node.marks = marks;
    out.push(node);
    buf = '';
  };
  const nested = (inner, mark) => {
    flush();
    out.push(...parseInline(inner, [...marks, mark]));
  };

  let i = 0;
  while (i < src.length) {
    const c = src[i];

    if (c === '\\') {
      if (i + 1 < src.length && PUNCT.test(src[i + 1])) {
        buf += src[i + 1];
        i += 2;
      } else {
        buf += c;
        i++;
      }
      continue;
    }

    if (c === '`') {
      const n = runLength(src, i, '`');
      const close = findCodeClose(src, i + n, n);
      if (close !== -1) {
        let code = src.slice(i + n, close);
        if (n > 1 && code.length > 2 && code.startsWith(' ') && code.endsWith(' ')) code = code.slice(1, -1);
        flush();
        if (code) out.push({ type: 'text', text: code, marks: [{ type: 'code' }] });
        i = close + n;
      } else {
        buf += '`'.repeat(n);
        i += n;
      }
      continue;
    }

    if (c === '*') {
      const n = runLength(src, i, '*');
      const size = n >= 2 ? 2 : 1;
      const after = src[i + size];
      const close = after && !/\s/.test(after) ? findStarClose(src, i + size, size) : -1;
      if (close > i + size) {
        nested(src.slice(i + size, close), { type: size === 2 ? 'bold' : 'italic' });
        i = close + size;
      } else {
        buf += '*'.repeat(size);
        i += size;
      }
      continue;
    }

    if (c === '~' && src[i + 1] === '~') {
      const close = src.indexOf('~~', i + 2);
      if (close > i + 2) {
        nested(src.slice(i + 2, close), { type: 'strike' });
        i = close + 2;
        continue;
      }
    }

    if (c === '[') {
      let depth = 0;
      let j = i;
      let end = -1;
      while (j < src.length) {
        if (src[j] === '\\') {
          j += 2;
          continue;
        }
        if (src[j] === '[') depth++;
        else if (src[j] === ']') {
          depth--;
          if (depth === 0) {
            end = j;
            break;
          }
        }
        j++;
      }
      if (end !== -1 && src[end + 1] === '(') {
        const close = src.indexOf(')', end + 2);
        if (close !== -1) {
          const href = src.slice(end + 2, close).trim();
          if (href && !/\s/.test(href)) {
            nested(src.slice(i + 1, end), { type: 'link', attrs: { href } });
            i = close + 1;
            continue;
          }
        }
      }
    }

    if (c === '<') {
      const rest = src.slice(i);
      const br = BR_RE.exec(rest);
      if (br) {
        flush();
        out.push({ type: 'hardBreak' });
        i += br[0].length;
        continue;
      }
      const simple = [
        ['<mark>', '</mark>', { type: 'highlight' }],
        ['<u>', '</u>', { type: 'underline' }],
      ].find(([open]) => rest.startsWith(open));
      if (simple) {
        const [open, closeTag, mark] = simple;
        const close = findTagClose(src, i + open.length, open, closeTag);
        if (close !== -1) {
          nested(src.slice(i + open.length, close), mark);
          i = close + closeTag.length;
          continue;
        }
      }
      const sm = SPAN_RE.exec(rest);
      if (sm) {
        const close = findTagClose(src, i + sm[0].length, '<span', '</span>');
        if (close !== -1) {
          nested(src.slice(i + sm[0].length, close), { type: 'textStyle', attrs: { color: sm[1].trim() } });
          i = close + '</span>'.length;
          continue;
        }
      }
    }

    buf += c;
    i++;
  }
  flush();
  return out;
}

// ---------------------------------------------------------------- serialize

export function docToMd(doc) {
  const lines = [];
  for (const node of doc.content || []) lines.push(...blockLines(node));
  return lines.join('\n') + '\n';
}

const BLOCK_START_RE = /^(#{1,6}\s|[-+](\s|$)|```|~~~|(-{3,}|_{3,})$|!\[|<img\s|\[[ xXbw/]\](\s|$))/;

function escapeLineStart(text) {
  if (BLOCK_START_RE.test(text.trimEnd())) return `\\${text}`;
  const m = /^(\d{1,9})\.(\s|$)/.exec(text);
  if (m) return `${m[1]}\\.${text.slice(m[1].length + 1)}`;
  return text;
}

function paragraphLine(node) {
  const a = node.attrs || {};
  let text = inlineToMd(node.content || []);
  text = text.replace(/[ \t]+$/, '');
  if (!a.status && !a.priority && !a.kind) text = escapeLineStart(text);
  return formatContent({ status: a.status, priority: a.priority, kind: a.kind, id: a.rowId, text });
}

function blockLines(node) {
  switch (node.type) {
    case 'paragraph':
      return [paragraphLine(node)];
    case 'heading':
      return [`${'#'.repeat(node.attrs?.level || 1)} ${inlineToMd(node.content || [])}`];
    case 'codeBlock': {
      const text = (node.content || []).map((n) => n.text || '').join('');
      const fence = text.includes('```') ? '~~~' : '```';
      return [`${fence}${node.attrs?.language || ''}`, ...(text ? text.split('\n') : []), fence];
    }
    case 'horizontalRule':
      return ['---'];
    case 'image': {
      const { src = '', alt, width, x } = node.attrs || {};
      if (width || x) {
        const size = width ? ` width="${Math.round(width)}"` : '';
        const offset = x ? ` data-x="${Math.round(x)}"` : '';
        return [`<img src="${src}" alt="${(alt || '').replace(/"/g, '&quot;')}"${size}${offset}>`];
      }
      return [`![${(alt || '').replace(/[[\]]/g, '')}](${src})`];
    }
    case 'bulletList':
      return (node.content || []).flatMap((item) => itemLines(item, '- '));
    case 'orderedList': {
      let n = node.attrs?.start ?? 1;
      return (node.content || []).flatMap((item) => itemLines(item, `${n++}. `));
    }
    case 'blockquote':
      return (node.content || []).flatMap(blockLines);
    default:
      return node.content ? node.content.flatMap(blockLines) : [];
  }
}

function itemLines(item, marker) {
  const [first, ...rest] = item.content || [];
  const pad = ' '.repeat(marker.length);
  const lines = [];
  if (first && first.type === 'paragraph') {
    lines.push((marker + paragraphLine(first)).replace(/\s+$/, '') || marker.trim());
  } else {
    lines.push(marker.trim());
    if (first) rest.unshift(first);
  }
  for (const child of rest) {
    for (const l of blockLines(child)) lines.push(l === '' ? '' : pad + l);
  }
  return lines;
}

const MARK_ORDER = ['link', 'textStyle', 'highlight', 'underline', 'bold', 'italic', 'strike'];
const DELIMITED = new Set(['bold', 'italic', 'strike']);

function markOpen(mark) {
  switch (mark.type) {
    case 'link':
      return '[';
    case 'textStyle':
      return `<span style="color:${mark.attrs.color}">`;
    case 'highlight':
      return '<mark>';
    case 'underline':
      return '<u>';
    case 'bold':
      return '**';
    case 'italic':
      return '*';
    case 'strike':
      return '~~';
    default:
      return '';
  }
}

function markClose(mark) {
  switch (mark.type) {
    case 'link':
      return `](${String(mark.attrs?.href || '').replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29')})`;
    case 'textStyle':
      return '</span>';
    case 'highlight':
      return '</mark>';
    case 'underline':
      return '</u>';
    default:
      return markOpen(mark);
  }
}

function sameMark(a, b) {
  if (a.type !== b.type) return false;
  if (a.type === 'link') return a.attrs?.href === b.attrs?.href;
  if (a.type === 'textStyle') return a.attrs?.color === b.attrs?.color;
  return true;
}

function usableMarks(node) {
  return (node.marks || [])
    .filter((m) => MARK_ORDER.includes(m.type) && (m.type !== 'textStyle' || m.attrs?.color))
    .sort((a, b) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(b.type));
}

export function escapeText(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const rest = text.slice(i);
    if (c === '\\') {
      const next = text[i + 1];
      out += next === undefined || PUNCT.test(next) ? '\\\\' : '\\';
    } else if (c === '*') {
      // ένα * ανάμεσα σε κενά δεν μπορεί να ανοίξει ούτε να κλείσει μορφοποίηση
      const lone = i > 0 && i < text.length - 1 && /\s/.test(text[i - 1]) && /\s/.test(text[i + 1]);
      out += lone ? '*' : '\\*';
    } else if (c === '`') out += '\\`';
    else if (c === '~' && text[i + 1] === '~') out += '\\~';
    else if (c === '[' && /^\[[^\]]*\]\(/.test(rest)) out += '\\[';
    else if (c === '<' && /^<(\/?mark>|\/?u>|\/?span[\s>]|br\s*\/?>)/i.test(rest)) out += '\\<';
    else out += c;
  }
  return out;
}

function codeSpan(text) {
  if (!text.includes('`')) return `\`${text}\``;
  return `\`\` ${text} \`\``;
}

function inlineToMd(nodes) {
  // Το κενό στις άκρες ενός bold/italic/strike βγαίνει εκτός των συμβόλων.
  const parts = [];
  for (const node of nodes) {
    if (node.type !== 'text') {
      parts.push(node);
      continue;
    }
    const marks = usableMarks(node);
    const isCode = (node.marks || []).some((m) => m.type === 'code');
    if (isCode || !marks.some((m) => DELIMITED.has(m.type))) {
      parts.push({ type: 'text', text: node.text, marks, isCode });
      continue;
    }
    const m = /^(\s*)(.*?)(\s*)$/su.exec(node.text);
    const plain = marks.filter((x) => !DELIMITED.has(x.type));
    if (m[1]) parts.push({ type: 'text', text: m[1], marks: plain });
    if (m[2]) parts.push({ type: 'text', text: m[2], marks });
    if (m[3]) parts.push({ type: 'text', text: m[3], marks: plain });
  }

  let out = '';
  const stack = [];
  const closeTo = (k) => {
    while (stack.length > k) out += markClose(stack.pop());
  };
  for (const part of parts) {
    if (part.type === 'hardBreak') {
      closeTo(0);
      out += '<br>';
      continue;
    }
    if (part.type !== 'text') continue;
    if (part.isCode) {
      closeTo(0);
      out += codeSpan(part.text);
      continue;
    }
    let k = 0;
    while (k < stack.length && k < part.marks.length && sameMark(stack[k], part.marks[k])) k++;
    closeTo(k);
    for (const mark of part.marks.slice(k)) {
      out += markOpen(mark);
      stack.push(mark);
    }
    out += escapeText(part.text.replace(/\u00A0/g, ' '));
  }
  closeTo(0);
  return out;
}

/** Η γραμμή αρχείου (0-based) στην οποία αντιστοιχεί κάθε block κειμένου, με τη σειρά του εγγράφου. */
export function lineCount(node) {
  return blockLines(node).length;
}
