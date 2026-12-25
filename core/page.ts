// Blocks -> one accessible web page: real headings, lists, table headers, MathML and a labelled box for every answer.
// Nothing remote. One script, allowed by its hash: it keeps what is typed and gets the answers ready to hand in.
import { type Box, type Boxes, boxesOf } from './boxes.ts';
import { NO_DESCRIPTION } from './listen.ts';
import { fingerprint, marksOf } from './marks.ts';
import { safeMathml } from './mathml.ts';
import { esc } from './omml.ts';
import { isFrame, label, namesColumns, numberBlanks, typedLabel } from './questions.ts';
import { SCRIPT, SCRIPT_HASH, STYLE, STYLE_HASH } from './student.ts';
import { canShow, flatText } from './text.ts';
import type { Block, Part, TableBlock, TextBlock, Worksheet } from './types.ts';

const LIST_TYPE = new Map([
  ['decimal', '1'],
  ['lowerLetter', 'a'],
  ['upperLetter', 'A'],
  ['lowerRoman', 'i'],
  ['upperRoman', 'I'],
]);

/** A box with the word before it, or the word and a sign as in "x =", so the page can keep them on one line. */
const BOX_AND_LABEL = /(?<![^\s<>])([^\s<>]{1,24}(?:\s[^\s<>\p{L}\d]{1,3})?)\s*(<input [^>]*>[.,;:?!)]*)/gu;

/**
 * What the boxes are called in the list of answers: "Question 2" for "Answer to 2. Find the speed.", or the whole name where two
 * would be the same.
 */
export function shortNames(names: string[]): string[] {
  const short = names.map((name) => {
    const asked = /^Answer to (.+)$/s.exec(name)?.[1];
    if (!asked)
      return name
        .replace(/^(Question [^\s,]+(?:, (?:equation )?blank \d+(?: of \d+)?)?|Equation blank(?: \d+)?), .*$/s, '$1')
        .replace(/, table \d+, row \d+$/, '');
    const number = typedLabel(asked)?.[1];
    return number ? `Question ${number}` : asked[0].toUpperCase() + asked.slice(1);
  });
  const same = Map.groupBy(short, (name) => name.toLowerCase());
  return short.map((name, i) => (same.get(name.toLowerCase())!.length > 1 ? names[i] : name));
}

/**
 * What the page puts above the first line of the worksheet: the file's name as the title when there is none, and a box for the
 * student's name.
 */
export function opening(
  { blocks }: Worksheet,
  file: string,
  boxes: Boxes,
): { title: string; heading: boolean; nameBox: boolean } {
  const own = blocks.find((b): b is TextBlock => b.kind === 'heading' && b.level <= 1);
  const title = own
    ? flatText(own.parts)
        .replace(/[\s\uFFFC]+/g, ' ')
        .trim()
    : '';
  return {
    title: title || file.replace(/\.docx$/i, '').trim() || 'Worksheet',
    heading: !own,
    nameBox: !Array.from(boxes.values())
      .flat()
      .some(({ who }) => who),
  };
}

/**
 * `file` is the name of the Word file. `id` stays the same when the teacher corrects the worksheet, so that the page can offer
 * the answers that were typed into the earlier version.
 */
export function toPage(worksheet: Worksheet, file: string, id = ''): string {
  const { blocks, lang } = worksheet;
  const boxes = boxesOf(blocks);
  const boxesFor = (key: object) => boxes.get(key) ?? [];
  const marks = marksOf(blocks, boxes);
  const all = Array.from(boxes.values()).flat();
  const names = shortNames(all.map(({ name }) => name));
  let tables = 0;

  const box = (b: Box) => {
    const name = names[all.indexOf(b)];
    const { mark, asks } = marks.get(b)!;
    const how = ` id="${mark}" data-q="${esc(name)}"${asks && name.startsWith('Question') ? ` data-asks="${esc(asks)}"` : ''} autocomplete="off" aria-label="${esc(b.name)}"`;
    return b.rows ? `<textarea rows="${b.rows}"${how}></textarea>` : `<input type="text"${how}>`;
  };

  function math(part: Extract<Part, { type: 'math' }>, inSentence: boolean): string {
    const equation = numberBlanks(safeMathml(part.mathml));
    const long = inSentence && equation.replace(/<[^>]*>|&[^;]+;/g, '').length > 18; // may be wider than a phone, so it can scroll by itself
    const blanks = boxesFor(part);
    return (
      (long ? `<span class="equation">${equation}</span>` : equation) +
      blanks
        .map((b, k) => ` <label>${blanks.length > 1 ? `<span aria-hidden="true">blank ${k + 1} </span>` : ''}${box(b)}</label>`)
        .join('')
    );
  }

  function inline(block: TextBlock): string {
    const html = block.parts.map((i) => {
      if (i.type === 'math') return math(i, block.kind !== 'equation');
      if (i.type === 'blank') return ` ${boxesFor(i).map(box).join('')}`; // a box does not touch the equation before it, and the words around a blank that is no place to answer stay apart
      if (i.type === 'image') {
        const alt = i.decorative ? (i.href ?? '') : i.alt || NO_DESCRIPTION; // a link on a decoration is called by its address
        const shown = canShow(i)
          ? `<img src="${esc(i.src!)}" alt="${esc(alt)}"${i.inches?.[0] ? ` width="${Math.round(i.inches[0] * 96)}"` : ''}>`
          : i.decorative
            ? esc(alt)
            : `<em>${esc(i.alt ? `Picture: ${i.alt}` : 'Picture not included')}</em>`;
        return i.href ? `<a href="${esc(i.href)}">${shown}</a>` : shown;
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
    });
    // "1. 5 + 3 = ____   2. 6 + 2 = ____": a row may end between two problems, but not inside one.
    let number = Number(label(block));
    const starts = block.parts.flatMap((part, k) => {
      const next = part.type === 'text' && block.parts[k - 1]?.type === 'blank' && /^\s*\(?(\d{1,3})[.)]\s/.exec(part.text)?.[1];
      return next && Number(next) === number + 1 ? ((number += 1), [k]) : [];
    });
    const problems = [0, ...starts].map((from, n) =>
      html.slice(from, starts[n]).join('').replace(BOX_AND_LABEL, '<span class="with-box">$1 $2</span>'),
    );
    return starts.length ? problems.map((one) => `<span class="problem">${one.trimStart()}</span>`).join(' ') : problems[0];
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
    const named = namesColumns(t);
    const rows = t.rows.map(
      (row, r) =>
        `<tr>${row
          .map((cell, c) => {
            const [wide, high] = t.spans?.[r][c] ?? [1, 1];
            if (!high) return '';
            const el = named && r === top && cell.length ? 'th' : 'td';
            const content = boxesFor(cell).map(box).join('') || render(cell);
            return `<${el}${el === 'th' ? ' scope="col"' : ''}${wide > 1 ? ` colspan="${wide}"` : ''}${high > 1 ? ` rowspan="${high}"` : ''}>${content}</${el}>`;
          })
          .join('')}</tr>`,
    );
    const joinedDown = t.spans?.slice(0, top + 1).some((row, r) => row.some(([, high]) => r + high > top + 1)); // a joined cell cannot reach from the head of a table into its body
    const head = named && !joinedDown ? `<thead>${rows.splice(0, top + 1).join('')}</thead>` : '';
    return `<div class="wide-table" role="region" aria-label="Table ${number}"><table>${head}<tbody>${rows.join('')}</tbody></table></div>`;
  }

  function render(siblings: Block[]): string {
    let html = '';
    for (let i = 0; i < siblings.length;) {
      const b = siblings[i];
      if (b.kind === 'list item' && b.list) {
        const items: TextBlock[] = [];
        for (let next = siblings[i]; next?.kind === 'list item' && next.list; next = siblings[i]) (items.push(next), i++);
        while (items.length) html += list(items);
        continue;
      }
      i++;
      if (b.kind === 'table') html += table(b);
      else if (b.kind === 'heading') {
        const h = `h${Math.min(Math.max(b.level, 1), 6)}`;
        html += `<${h}>${b.list?.text ? `${b.list.format === 'bullet' ? '•' : esc(b.list.text)} ` : ''}${inline(b)}</${h}>${answers(b)}`;
      } else if (b.kind === 'equation')
        html += `<div class="equation">${inline(b).replaceAll('<math ', '<math display="block" ')}</div>${answers(b)}`;
      else html += `<p>${inline(b)}</p>${answers(b)}`;
    }
    return html;
  }

  const { title, heading, nameBox } = opening(worksheet, file, boxes);
  // The title comes first, also when it is the worksheet's own. Then what the page adds.
  const [, first = '', rest] = /^(<h1>.*?<\/h1>)?(.*)$/s.exec(render(blocks))!;
  const top = heading ? `<h1>${esc(title)}</h1>` : first;
  const sheet = [id, top + rest].filter(Boolean).map(fingerprint).join('/'); // which worksheet, and which version of it
  const english = /^en\b/i.test(lang) ? '' : ' lang="en"'; // for the page's own words
  return `<!DOCTYPE html>
<html lang="${esc(lang)}" data-sheet="${sheet}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'sha256-${STYLE_HASH}'; script-src 'sha256-${SCRIPT_HASH}'; base-uri 'none'; form-action 'none'">
<title>${esc(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
${top}
<p id="above"${english}><span id="note" role="status">This view cannot keep your answers. Download this file, then open it in a web browser. If this is already a web browser, type your answers and print the page or save it as a PDF before you close it.</span> <button type="button" id="fresh" aria-describedby="note" hidden>Clear them</button><button type="button" id="bring" aria-describedby="note" hidden>Bring them in</button></p>
${nameBox ? '<p><label class="with-box">Name <input type="text" id="name" data-q="Name" autocomplete="off"></label></p>\n' : ''}${rest}
<section id="earlier" aria-label="Earlier answers"${english} hidden>
<h2>From an earlier version of this worksheet</h2>
<p>These questions have changed or are gone. What you wrote is still here, so you can copy it.</p>
</section>
<section id="hand-in" aria-label="Hand in"${english} hidden>
<h2>Hand in</h2>
<p id="count"></p>
<button type="button" id="get">Get my answers ready</button>
<div id="ready" hidden>
<label for="answers">Your answers as text</label>
<textarea id="answers" rows="8" readonly aria-describedby="how"></textarea>
<p id="how"></p>
<button type="button" id="copy">Copy</button>
<p id="copied" role="status"></p>
</div>
<div><button type="button" id="save">Save as a file</button><button type="button" id="print">Print or save as PDF</button><button type="button" id="clear">Clear my answers</button></div>
<p id="status" role="status"></p>
<p id="kept">This browser keeps what you type, so you can close the page and come back. A private window forgets it when you close it. On a computer you share, press Clear my answers before you leave.</p>
</section>
</main>
<dialog id="sure" aria-labelledby="ask"${english}>
<p id="ask">Clear every answer on this page?</p>
<button type="button" id="no">Keep them</button><button type="button" id="yes">Yes, clear them</button>
</dialog>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
