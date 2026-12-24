// Blocks -> one accessible web page: real headings, lists, table headers, MathML and a labelled box for every answer.
// Nothing remote. One script, allowed by its hash: it keeps the answers while typing and saves a copy with them in it.
import { type Box, type Boxes, boxesOf } from './boxes.ts';
import { NO_DESCRIPTION } from './listen.ts';
import { safeMathml } from './mathml.ts';
import { esc } from './omml.ts';
import { isFrame, isGrid, numberBlanks } from './questions.ts';
import { SCRIPT, SCRIPT_HASH, STYLE, STYLE_HASH } from './student.ts';
import { canShow, flatText } from './text.ts';
import type { Block, Part, TableBlock, TextBlock, Worksheet } from './types.ts';

const LIST_TYPE = new Map([['decimal', '1'], ['lowerLetter', 'a'], ['upperLetter', 'A'], ['lowerRoman', 'i'], ['upperRoman', 'I']]);

/** A box with the word before it, or the word and a sign as in "x =", so a phone can keep them on one line. */
const BOX_AND_LABEL = /(?<![^\s<>])[^\s<>]+(?:\s[^\s<>\p{L}\d]+)?\s?<input [^>]*>[.,;:?!)]*/gu;

const box = ({ name, rows, who }: Box) => {
  const how = ` autocomplete="off" aria-label="${esc(name)}"${who ? ' data-name' : ''}`;
  return rows ? `<textarea rows="${rows}"${how}></textarea>` : `<input type="text"${how}>`;
};

/** Short and stable for the same page, different for any other, so two worksheets never share kept answers. */
function fingerprint(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
  }
  return [a ^ (b >>> 15), b ^ (a >>> 13)].map((n) => (n >>> 0).toString(36)).join('-');
}

/** What the page puts above the first line of the worksheet: the file's name as the title when there is none, and a box for the student's name. */
export function opening({ blocks }: Worksheet, file: string, boxes: Boxes): { title: string; heading: boolean; nameBox: boolean } {
  const own = blocks.find((b): b is TextBlock => b.kind === 'heading' && b.level <= 1);
  const title = own ? flatText(own.parts).replace(/[\s\uFFFC]+/g, ' ').trim() : '';
  return { title: title || file.replace(/\.docx$/i, '').trim() || 'Worksheet', heading: !own, nameBox: !Array.from(boxes.values()).flat().some(({ who }) => who) };
}

/** `file` is the name of the Word file. */
export function toPage(worksheet: Worksheet, file: string): string {
  const { blocks, lang } = worksheet;
  const boxes = boxesOf(blocks);
  const boxesFor = (key: object) => boxes.get(key) ?? [];
  let tables = 0;

  function math(part: Extract<Part, { type: 'math' }>, inSentence: boolean): string {
    const equation = numberBlanks(safeMathml(part.mathml));
    const long = inSentence && equation.replace(/<[^>]*>|&[^;]+;/g, '').length > 18; // may be wider than a phone, so it can scroll by itself
    const blanks = boxesFor(part);
    return (long ? `<span class="equation">${equation}</span>` : equation) + blanks.map((b, k) => ` <label>${blanks.length > 1 ? `<span aria-hidden="true">blank ${k + 1} </span>` : ''}${box(b)}</label>`).join('');
  }

  function inline(block: TextBlock): string {
    return block.parts.map((i) => {
      if (i.type === 'math') return math(i, block.kind !== 'equation');
      if (i.type === 'blank') return boxesFor(i).map(box).join('');
      if (i.type === 'image') {
        if (canShow(i)) return `<img src="${esc(i.src!)}" alt="${esc(i.decorative ? '' : i.alt || NO_DESCRIPTION)}"${i.inches?.[0] ? ` width="${Math.round(i.inches[0] * 96)}"` : ''}>`;
        return i.decorative ? '' : `<em>${esc(i.alt ? `Picture: ${i.alt}` : 'Picture not included')}</em>`;
      }
      let html = esc(i.text).replace(/\n/g, '<br>').replace(/\t/g, '\u2003');
      if (i.script) html = `<${i.script}>${html}</${i.script}>`;
      if (i.line && !i.href) html = `<u>${html}</u>`;
      if (i.bold && block.kind !== 'heading') html = `<strong>${html}</strong>`;
      if (i.italic) html = `<em>${html}</em>`;
      if (i.struck) html = `<s>${html}</s>`;
      if (i.colour) html = `<span class="ink ${i.colour}">${html}</span>`;
      if (i.mark) html = `<mark class="${i.mark}">${html}</mark>`;
      return i.href ? `<a href="${esc(i.href)}">${html}</a>` : html;
    }).join('').replace(BOX_AND_LABEL, '<span class="with-box">$&</span>');
  }
  /** The block's own words, then the space for its answer. */
  const answers = (block: TextBlock) => boxesFor(block).map(box).join('');

  function list(items: TextBlock[]): string {
    const { level, format } = items[0].list!;
    let html = '';
    while (items.length) {
      const next = items[0].list!;
      if (next.level < level || (next.level === level && next.format !== format)) break;
      if (next.level > level) {
        html = `${html.replace(/<\/li>$/, '')}${list(items)}</li>`;
        continue;
      }
      const item = items.shift()!;
      const plain = format === 'bullet' || (LIST_TYPE.has(format) && /^[\p{L}\d]+[.)]?$/u.test(next.text));
      html += `<li${next.number !== undefined && format !== 'bullet' ? ` value="${next.number}"` : ''}${plain ? '' : ' class="own"'}>${plain || !next.text ? '' : `${esc(next.text)} `}${inline(item)}${answers(item)}</li>`;
    }
    return format === 'bullet' ? `<ul>${html}</ul>` : `<ol type="${LIST_TYPE.get(format) ?? '1'}">${html}</ol>`;
  }

  function table(t: TableBlock): string {
    const [only] = t.rows[0];
    if (isFrame(t)) return only.length ? `<div class="frame">${render(only)}</div>` : boxesFor(only).map(box).join('');
    const number = ++tables;
    const top = t.names ?? 0;
    const named = t.header && t.rows.length > top + 1 && !isGrid(t);
    const rows = t.rows.map((row, r) => `<tr>${row.map((cell, c) => {
      const [wide, high] = t.spans?.[r][c] ?? [1, 1];
      if (!high) return '';
      const el = named && r === top && cell.length ? 'th' : 'td';
      const content = boxesFor(cell).map(box).join('') || render(cell);
      return `<${el}${el === 'th' ? ' scope="col"' : ''}${wide > 1 ? ` colspan="${wide}"` : ''}${high > 1 ? ` rowspan="${high}"` : ''}>${content}</${el}>`;
    }).join('')}</tr>`);
    const joinedDown = t.spans?.slice(0, top + 1).some((row, r) => row.some(([, high]) => r + high > top + 1)); // a joined cell cannot reach from the head of a table into its body
    const head = named && !joinedDown ? `<thead>${rows.splice(0, top + 1).join('')}</thead>` : '';
    return `<div class="wide-table" role="region" aria-label="Table ${number}" tabindex="0"><table>${head}<tbody>${rows.join('')}</tbody></table></div>`;
  }

  function render(siblings: Block[]): string {
    let html = '';
    for (let i = 0; i < siblings.length; ) {
      const b = siblings[i];
      if (b.kind === 'list item' && b.list) {
        const items: TextBlock[] = [];
        for (let next = siblings[i]; next?.kind === 'list item' && next.list; next = siblings[i]) items.push(next), i++;
        while (items.length) html += list(items);
        continue;
      }
      i++;
      if (b.kind === 'table') html += table(b);
      else if (b.kind === 'heading') {
        const h = `h${Math.min(Math.max(b.level, 1), 6)}`;
        html += `<${h}>${b.list?.text ? `${esc(b.list.text)} ` : ''}${inline(b)}</${h}>${answers(b)}`;
      } else if (b.kind === 'equation') html += `<div class="equation">${inline(b).replaceAll('<math ', '<math display="block" ')}</div>${answers(b)}`;
      else html += `<p>${inline(b)}</p>${answers(b)}`;
    }
    return html;
  }

  const { title, heading, nameBox } = opening(worksheet, file, boxes);
  const content = `${heading ? `<h1>${esc(title)}</h1>\n` : ''}${nameBox ? '<p><label>Name <input type="text" autocomplete="off" data-name></label></p>\n' : ''}${render(blocks)}`;
  return `<!DOCTYPE html>
<html lang="${esc(lang)}" data-sheet="${fingerprint(title + content)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'sha256-${STYLE_HASH}'; script-src 'sha256-${SCRIPT_HASH}'; base-uri 'none'; form-action 'none'">
<title>${esc(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
${content.replace(/^(?:<h1>.*?<\/h1>)?/s, (title) => `${title}\n<p id="note">Answers cannot be saved in this view. Download this file, then open it in a web browser.</p>\n`)}
<section id="hand-in" aria-label="Save your work">
<div id="buttons" hidden><button type="button" id="save">Save my answers</button><button type="button" id="print">Print or save as PDF</button><button type="button" id="clear">Clear my answers</button></div>
<p id="status" role="status"></p>
</section>
</main>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
