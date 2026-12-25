// Word math (OMML) -> MathML. Uses plain DOM calls, so it runs on the browser's DOMParser or on xmldom.
// Rule: never guess and never drop. Anything not understood is reported in `problems`.

import { MATH_BLANK } from './questions.ts';

type MaybeNode = Element | null | undefined;
export const kids = (n: MaybeNode): Element[] =>
  n ? (Array.from(n.childNodes).filter((c) => c.nodeType === 1) as Element[]) : [];
export const tag = (n: Element) => (/\/math$/.test(n.namespaceURI ?? '') ? 'm:' : '') + n.localName;
export const kid = (n: MaybeNode, name: string) => kids(n).find((c) => tag(c) === name);
export const attr = (n: MaybeNode, name: string): string | undefined =>
  Array.from(n?.attributes ?? []).find((a) => a.localName === name)?.value;
export const on = (n: MaybeNode) => !!n && !['0', 'false', 'off'].includes(attr(n, 'val') ?? '');
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Wrappers whose content counts, and things a reader never hears (deleted text, bookmarks, fallback copies).
const WRAP = new Set([
  'ins',
  'moveTo',
  'sdt',
  'sdtContent',
  'smartTag',
  'customXml',
  'hyperlink',
  'fldSimple',
  'AlternateContent',
  'Choice',
]);
export const HIDDEN = new Set(['del', 'moveFrom', 'Fallback']);
const NOISE = /^(bookmark|comment|perm|proofErr|moveFromRange|moveToRange|customXml(Ins|Del|Move))|Pr$/;
export const flat = (n: MaybeNode): Element[] =>
  kids(n).flatMap((c) => {
    const t = tag(c);
    if (t === 'fldSimple' && !kids(c).length) return [c]; // what it shows is worked out from its code
    return WRAP.has(t) ? flat(c) : HIDDEN.has(t) || NOISE.test(t) ? [] : [c];
  });

export const FUNCTION = /^(?:(?:arc)?(?:sin|cos|tan|cot|sec|csc)h?|log|ln|lim|max|min|exp|det|gcd|lcm|mod)$/;
const SHORT_WORD = /^(?:opp|adj|hyp|run|avg|sum|net)$/;
export const LINK_WORD = /^(?:or|and|if|for|then)$/;
const OPERATOR: Record<string, string> = { '-': '−', "'": '′' };
const ACCENT = new Map(
  Object.entries({
    '\u0302': '^',
    '\u0303': '~',
    '\u0304': '¯',
    '\u0305': '¯',
    '\u0306': '˘',
    '\u0307': '˙',
    '\u0308': '¨',
    '\u030C': 'ˇ',
    '\u20D6': '←',
    '\u20D7': '→',
    '\u20E1': '↔',
  }),
);
const SUPER: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
  ⁿ: 'n',
};
// blank | number (commas only as thousands separators, so the point (3,4) stays two numbers) | letters | space | anything else
const TOKEN = /(_{2,}|[□⬚])|(\d{1,3}(?:,\d{3})+(?!\d)(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)|([\p{L}\p{M}]+)|(\s+)|([\s\S])/gu;

export const CHOOSE = ['<mrow><mo>(</mo><mfrac linethickness="0">', '<!--choose-->', '</mfrac><mo>)</mo></mrow><!--/choose-->'];
const wrap = (parts: string[]) => (parts.length === 1 ? parts[0] : `<mrow>${parts.join('')}</mrow>`);
const accent = (base: string, mark: string) => `<mover accent="true">${base}<mo>${esc(ACCENT.get(mark) ?? mark)}</mo></mover>`;

interface MathRun {
  text: string;
  variant: string;
  plain: boolean;
}
function tokens(run: MathRun, skip: string) {
  const out: string[] = [];
  const v = run.variant ? ` mathvariant="${esc(run.variant)}"` : '';
  // Word can store an italic x as U+1D465; speech wants the plain letter. Bold and script letters keep their meaning.
  const text = run.text.replace(/[\u{1D434}-\u{1D467}\u{210E}\u{1D6E2}-\u{1D71B}]/gu, (c) => c.normalize('NFKC'));
  for (const [all, blank, number, letters, space] of text.matchAll(TOKEN)) {
    if (space || skip.includes(all)) continue;
    if (blank) out.push(MATH_BLANK);
    else if (number) out.push(`<mn${v}>${number}</mn>`);
    else if (letters && LINK_WORD.test(letters)) out.push(`<mtext> ${letters} </mtext>`);
    // shortcut: 4+ letters in a row are read as a word (rate), 2-3 as a product (lwh); add a per-equation toggle if teachers
    // disagree
    else if (
      letters &&
      !/\p{M}/u.test(letters) &&
      (run.plain || FUNCTION.test(letters) || SHORT_WORD.test(letters) || letters.length > 3)
    )
      out.push(`<mi${v}>${letters}</mi>`);
    else if (letters)
      for (const [, base, mark] of letters.matchAll(/(\p{L}|^\p{M})(\p{M}?)/gu))
        out.push(mark ? accent(`<mi${v}>${base}</mi>`, mark) : `<mi${v}>${base}</mi>`);
    else if (SUPER[all] && out.length) out.push(`<msup>${out.pop()}<mn>${SUPER[all]}</mn></msup>`);
    else if (!/[\u200B\u2060\uFEFF]/.test(all)) out.push(`<mo>${esc(OPERATOR[all] ?? all)}</mo>`);
  }
  return out;
}

/**
 * `seen` collects every text node that was used, so the caller can prove none was lost. `keepOut` says which runs Word
 * hides. Gives nothing for an equation that is hidden as a whole.
 */
export function ommlToMathml(
  root: Element,
  seen: Set<Node>,
  keepOut: (run: Element) => boolean = () => false,
): { mathml: string; problems: string[] } | undefined {
  const problems: string[] = [];
  let [kept, hidden] = [false, false];
  const val = (pr: MaybeNode, name: string, missing = '') => (kid(pr, name) ? (attr(kid(pr, name), 'val') ?? '') : missing);

  function row(n: MaybeNode, skip = ''): string[] {
    const out: string[] = [];
    let runs: MathRun[] = [];
    const flush = () => {
      for (const r of runs) out.push(...tokens(r, skip));
      runs = [];
    };
    for (const c of flat(n)) {
      if (tag(c) !== 'm:r') {
        flush();
        out.push((Object.hasOwn(BUILD, tag(c)) ? BUILD[tag(c)] : unknown)(c));
        continue;
      }
      if (keepOut(c)) {
        hidden = true;
        continue;
      }
      kept = true;
      let text = '';
      for (const t of flat(c)) {
        if (tag(t) === 'm:t') (seen.add(t), (text += t.textContent));
        else if (!['br', 'tab', 'lastRenderedPageBreak'].includes(tag(t))) (flush(), out.push(unknown(t)));
      }
      const pr = kid(c, 'm:rPr');
      if (on(kid(pr, 'm:nor'))) {
        flush();
        for (const piece of text.split(/(_{2,})/))
          if (piece.trim()) out.push(/^_{2,}$/.test(piece) ? MATH_BLANK : `<mtext>${esc(piece)}</mtext>`);
        continue;
      }
      const sty = val(pr, 'm:sty', 'i');
      const scr = val(pr, 'm:scr', 'roman');
      const bold = sty === 'b' || sty === 'bi';
      const variant = scr === 'roman' ? (bold ? 'bold' : '') : (bold && /script|fraktur|sans/.test(scr) ? 'bold-' : '') + scr;
      const run: MathRun = { text, variant, plain: sty === 'p' || sty === 'b' };
      const last = runs.at(-1);
      if (last && last.variant === run.variant && last.plain === run.plain) last.text += text;
      else {
        // Word splits "12.5" into runs "12" and ".5"; keep one number so it is not read as two.
        const lead = (last && /\d$/.test(last.text) && /^[.,]?\d[\d.,]*/.exec(text)?.[0]) || '';
        if (last && lead) last.text += lead;
        runs.push({ ...run, text: text.slice(lead.length) });
      }
    }
    flush();
    return out;
  }

  const unknown = (_: Element) => {
    problems.push('a part that cannot be read');
    return '<mtext>unreadable part</mtext>';
  };
  const arg = (n: Element, name: string) => {
    const parts = kid(n, name) ? row(kid(n, name)) : [];
    if (!parts.length) problems.push('an empty box');
    return wrap(parts);
  };
  // An optional slot. Word can hide a limit that still has text; say so instead of dropping it quietly.
  const optional = (n: Element, name: string, hide: MaybeNode) => {
    const parts = kid(n, name) ? row(kid(n, name)) : [];
    if (parts.length && on(hide)) problems.push('a hidden part that has text in it');
    return parts.length && !on(hide) ? wrap(parts) : '';
  };
  const pair =
    (el: string, ...names: string[]) =>
    (n: Element) =>
      `<${el}>${names.map((x) => arg(n, x)).join('')}</${el}>`;
  const noBar = (n: Element) => val(kid(n, 'm:fPr'), 'm:type') === 'noBar';
  const mo = (c: string) => (c ? `<mo>${esc(c)}</mo>` : '');
  const table = (rows: string[][][]) =>
    `<mtable>${rows.map((cells) => `<mtr>${cells.map((c) => `<mtd>${c.join('')}</mtd>`).join('')}</mtr>`).join('')}</mtable>`;

  const BUILD: Record<string, (n: Element) => string> = {
    'm:oMath': (n) => wrap(row(n)),
    'm:f': (n) =>
      noBar(n) ? table([[[arg(n, 'm:num')]], [[arg(n, 'm:den')]]]) : `<mfrac>${arg(n, 'm:num')}${arg(n, 'm:den')}</mfrac>`,
    'm:sSup': pair('msup', 'm:e', 'm:sup'),
    'm:sSub': pair('msub', 'm:e', 'm:sub'),
    'm:sSubSup': pair('msubsup', 'm:e', 'm:sub', 'm:sup'),
    'm:sPre': (n) => `<mmultiscripts>${arg(n, 'm:e')}<mprescripts/>${arg(n, 'm:sub')}${arg(n, 'm:sup')}</mmultiscripts>`,
    'm:limLow': pair('munder', 'm:e', 'm:lim'),
    'm:limUpp': pair('mover', 'm:e', 'm:lim'),
    'm:func': (n) => `<mrow>${arg(n, 'm:fName')}<mo>\u2061</mo>${arg(n, 'm:e')}</mrow>`,
    'm:box': (n) => arg(n, 'm:e'),
    'm:rad': (n) => {
      const degree = optional(n, 'm:deg', kid(kid(n, 'm:radPr'), 'm:degHide'));
      return degree ? `<mroot>${arg(n, 'm:e')}${degree}</mroot>` : `<msqrt>${arg(n, 'm:e')}</msqrt>`;
    },
    'm:nary': (n) => {
      const pr = kid(n, 'm:naryPr');
      const lo = optional(n, 'm:sub', kid(pr, 'm:subHide'));
      const hi = optional(n, 'm:sup', kid(pr, 'm:supHide'));
      const [a, b, both] = val(pr, 'm:limLoc') === 'undOvr' ? ['munder', 'mover', 'munderover'] : ['msub', 'msup', 'msubsup'];
      const el = lo && hi ? both : lo ? a : hi ? b : 'mrow';
      const op = mo(val(pr, 'm:chr', '∫')); // the file format says a missing sign means an integral
      return `<mrow><${el}>${op}${lo}${hi}</${el}>${arg(n, 'm:e')}</mrow>`;
    },
    'm:d': (n) => {
      const pr = kid(n, 'm:dPr');
      const slots = kids(n).filter((c) => tag(c) === 'm:e');
      const inner = slots.length === 1 ? flat(slots[0]) : [];
      // A fraction with no bar, alone in round brackets, is "n choose k". The comments let speech tell it from a column vector.
      if (
        inner.length === 1 &&
        tag(inner[0]) === 'm:f' &&
        noBar(inner[0]) &&
        val(pr, 'm:begChr', '(') === '(' &&
        val(pr, 'm:endChr', ')') === ')'
      )
        return `${CHOOSE[0]}${arg(inner[0], 'm:num')}${CHOOSE[1]}${arg(inner[0], 'm:den')}${CHOOSE[2]}`;
      const parts = slots.map((e) => wrap(row(e)));
      return `<mrow>${mo(val(pr, 'm:begChr', '('))}${parts.join(mo(val(pr, 'm:sepChr', '|')))}${mo(val(pr, 'm:endChr', ')'))}</mrow>`;
    },
    'm:acc': (n) => accent(arg(n, 'm:e'), val(kid(n, 'm:accPr'), 'm:chr', '\u0302')),
    'm:bar': (n) =>
      val(kid(n, 'm:barPr'), 'm:pos') === 'top'
        ? `<mover>${arg(n, 'm:e')}<mo>¯</mo></mover>`
        : `<munder>${arg(n, 'm:e')}<mo>_</mo></munder>`,
    'm:groupChr': (n) => {
      const pr = kid(n, 'm:groupChrPr');
      const top = val(pr, 'm:pos') === 'top';
      const chr = val(pr, 'm:chr', top ? '⏞' : '⏟');
      // A word over an arrow (yields) is stored as the word with an arrow grouped below it.
      if (/[←→↔⇒⇌]/.test(chr))
        return top ? `<munder>${mo(chr)}${arg(n, 'm:e')}</munder>` : `<mover>${mo(chr)}${arg(n, 'm:e')}</mover>`;
      return top ? `<mover>${arg(n, 'm:e')}${mo(chr)}</mover>` : `<munder>${arg(n, 'm:e')}${mo(chr)}</munder>`;
    },
    'm:borderBox': (n) => {
      const pr = kid(n, 'm:borderBoxPr');
      const strikes = [
        ['strikeBLTR', 'updiagonalstrike'],
        ['strikeTLBR', 'downdiagonalstrike'],
        ['strikeH', 'horizontalstrike'],
        ['strikeV', 'verticalstrike'],
      ];
      const used = strikes.filter(([k]) => on(kid(pr, `m:${k}`))).map(([, notation]) => notation);
      return `<menclose notation="${used.join(' ') || 'box'}">${arg(n, 'm:e')}</menclose>`;
    },
    'm:phant': (n) =>
      kid(kid(n, 'm:phantPr'), 'm:show') && !on(kid(kid(n, 'm:phantPr'), 'm:show'))
        ? `<mphantom>${arg(n, 'm:e')}</mphantom>`
        : arg(n, 'm:e'),
    'm:m': (n) =>
      table(
        kids(n)
          .filter((c) => tag(c) === 'm:mr')
          .map((r) =>
            kids(r)
              .filter((c) => tag(c) === 'm:e')
              .map((e) => row(e)),
          ),
      ),
    'm:eqArr': (n) => {
      // "&" marks alignment; "#" separates an equation number when maxDist is on. Neither is content.
      const skip = on(kid(kid(n, 'm:eqArrPr'), 'm:maxDist')) ? '&#' : '&';
      const rows = kids(n)
        .filter((c) => tag(c) === 'm:e')
        .map((e) => [row(e, skip)]);
      return rows.length === 1 ? wrap(rows[0][0]) : table(rows);
    },
  };

  const mathml = `<math xmlns="http://www.w3.org/1998/Math/MathML">${row(root).join('')}</math>`;
  if (hidden) problems.unshift('a part that Word hides');
  return hidden && !kept ? undefined : { mathml, problems };
}
