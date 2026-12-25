// MathML -> Word math (OMML), for the equations teachers type. omml.ts goes the other way and has to read the same equation back.
// Rule: an equation is written whole or refused. What has no place in Word math throws.
import { attr, esc, FUNCTION, kids, LINK_WORD } from './omml.ts';

const TOKEN = new Set(['mi', 'mn', 'mo', 'mtext', 'mspace']);
const BRACKETS = new Map(Object.entries({ '(': ')', '[': ']', '{': '}', '⟨': '⟩', '⌊': '⌋', '⌈': '⌉' }));
const CLOSING = new Set(BRACKETS.values());
const LARGE = /^[∏∐∑∫-∳⋀-⋃⨀-⨆]$/u;
const RELATION = /^[=≠<>≤≥≈≡≅∼∝←-⇿∈∉⊂⊆⊃⊇]$/u;
/**
 * Where the words a function is taken of stop: at any sign but the unseen "times" and the ones that belong to a number or an
 * angle.
 */
const ENDS = /^[^\p{L}\p{N}\u2062°∞∠△]/u;
const ACCENT = new Map(
  Object.entries({
    '^': '\u0302',
    '~': '\u0303',
    '¯': '\u0305',
    '˘': '\u0306',
    '˙': '\u0307',
    '¨': '\u0308',
    ˇ: '\u030C',
    '←': '\u20D6',
    '→': '\u20D7',
    '↔': '\u20E1',
  }),
);
const STRIKES = Object.entries({
  horizontalstrike: 'strikeH',
  verticalstrike: 'strikeV',
  updiagonalstrike: 'strikeBLTR',
  downdiagonalstrike: 'strikeTLBR',
});

/** The space that comes closest to this width. Without it, "x = 1  y = 2" would look like 1y. */
const space = (em: number) =>
  em < 0.1 ? '' : em < 0.2 ? '\u2009' : em < 0.4 ? '\u2005' : em < 0.8 ? '\u2002' : '\u2003'.repeat(Math.round(em));
const text = (n?: Element) =>
  !n || !TOKEN.has(n.localName)
    ? ''
    : n.localName === 'mspace'
      ? space(parseFloat(attr(n, 'width') ?? '0'))
      : (n.textContent ?? '').trim().replace(/^-$/, '−').replace(/^'$/, '′');
/** |x| is one thing only when it is a group of its own. In a longer row nothing says which bar opens and which one closes. */
const bars = (c: Element) => {
  const [first, ...rest] = kids(c).map(text);
  return /^[|‖∥]$/.test(first ?? '') && rest.length > 1 && rest.indexOf(first) === rest.length - 1;
};
/** The things in a row, without the groups that only hold them together and the signs that nobody sees or hears. */
const open = (c: Element): Element[] =>
  /^(?:math|mrow|mstyle)$/.test(c.localName) && !bars(c)
    ? kids(c).flatMap(open)
    : TOKEN.has(c.localName) && /^[\u2061\u2064]?$/.test(text(c))
      ? []
      : [c];

/**
 * The inside of an m:oMath. `look` is the w:rPr every sign gets: Word math has a font of its own, and the size and the color come
 * from the words around it.
 */
export function toOmml(math: Element, look: string): string {
  const control = `<m:ctrlPr>${look}</m:ctrlPr>`;
  const make = (name: string, pr: string, ...slots: [name: string, content: string][]) => {
    if (slots.some(([, content]) => !content)) throw new RangeError('An equation cannot have an empty box.');
    return `<m:${name}><m:${name}Pr>${pr}${control}</m:${name}Pr>${slots.map(([slot, content]) => `<m:${slot}>${content}</m:${slot}>`).join('')}</m:${name}>`;
  };
  const says = (name: string, val: string) => `<m:${name} m:val="${esc(val)}"/>`;
  const fence = (from: string, to: string, inside: string) =>
    `<m:d><m:dPr>${says('begChr', from)}${says('endChr', to)}${control}</m:dPr><m:e>${inside}</m:e></m:d>`;

  function style(n: Element): string {
    const words = text(n);
    if (n.localName === 'mtext' || LINK_WORD.test(words)) return '<m:nor/>';
    const [, bold, script] = /^(bold)?-?(.*)$/.exec((attr(n, 'mathvariant') ?? '').replace(/-?italic$/, ''))!;
    const upright = script || /^\p{L}{2,}$/u.test(words);
    return `${script && script !== 'normal' ? says('scr', script) : ''}${bold ? says('sty', 'b') : upright ? says('sty', 'p') : ''}`;
  }
  /**
   * Words, numbers and signs that look the same share a run. An unseen space keeps apart what would be read as one word or one
   * number.
   */
  function run(tokens: Element[]): string {
    const pr = style(tokens[0]);
    const all = tokens
      .map((n) => (pr === '<m:nor/>' ? (n.textContent ?? '') : text(n)))
      .reduce((before, next) => {
        const joins =
          (/[\p{L}\p{M}]$/u.test(before) && /^[\p{L}\p{M}]/u.test(next)) ||
          (/\d\.?$/.test(before) && /^\d/.test(next)) ||
          (/\d,$/.test(before) && /^\d{3}/.test(next));
        return `${before}${joins ? '\u200B' : ''}${next}`;
      });
    return `<m:r>${pr && `<m:rPr>${pr}</m:rPr>`}${look}<m:t xml:space="preserve">${esc(all)}</m:t></m:r>`;
  }

  /** One past the last thing that belongs to what stands before `at`. Whole brackets are passed over. */
  function reach(list: Element[], at: number, stop: (n: Element) => boolean): number {
    while (at < list.length && !stop(list[at])) at = (closing(list, at) ?? at) + 1;
    return at;
  }
  function closing(list: Element[], at: number): number | undefined {
    if (!BRACKETS.has(text(list[at]))) return;
    for (let i = at, deep = 0; i < list.length; i++) {
      if (BRACKETS.has(text(list[i]))) deep++;
      else if (CLOSING.has(text(list[i])) && !--deep) return i;
    }
  }
  const base = (c: Element) =>
    text(TOKEN.has(c.localName) ? c : /^m(?:sub|sup|subsup|under|over|underover)$/.test(c.localName) ? kids(c)[0] : undefined);

  function row(list: Element[]): string {
    let out = '';
    for (let i = 0; i < list.length;) {
      const c = list[i];
      const close = closing(list, i);
      if (close) {
        out += fence(text(c), text(list[close]), row(list.slice(i + 1, close)));
        i = close + 1;
        continue;
      }
      if (text(c) === '{' && list[i + 1]?.localName === 'mtable') {
        // one bracket in front of several lines
        out += fence('{', '', table(list[i + 1], true));
        i += 2;
        continue;
      }
      const name = base(c);
      if (LARGE.test(name)) {
        const end = reach(list, i + 1, (n) => RELATION.test(text(n)));
        if (end > i + 1) {
          out += large(c, row(list.slice(i + 1, end)));
          i = end;
          continue;
        }
      }
      if (FUNCTION.test(name) && name !== 'mod') {
        const from = i + 1;
        const end =
          closing(list, from) ??
          reach(
            list,
            /^[−+±]$/.test(text(list[from])) ? from + 1 : from,
            (n) => (ENDS.test(text(n)) && !BRACKETS.has(text(n))) || FUNCTION.test(base(n)),
          ) - 1;
        if (end >= from) {
          out += make('func', '', ['fName', one(c)], ['e', row(list.slice(from, end + 1))]);
          i = end + 1;
          continue;
        }
      }
      let end = i + 1;
      if (TOKEN.has(c.localName))
        while (
          end < list.length &&
          TOKEN.has(list[end].localName) &&
          style(list[end]) === style(c) &&
          !closing(list, end) &&
          !LARGE.test(text(list[end])) &&
          !FUNCTION.test(text(list[end]))
        )
          end++;
      out += TOKEN.has(c.localName) ? run(list.slice(i, end)) : one(c);
      i = end;
    }
    return out;
  }

  /** A sum or an integral, with what it is taken of. */
  function large(c: Element, of: string): string {
    const [sign, ...limits] = TOKEN.has(c.localName) ? [c] : kids(c);
    const [low, high] = /sub|under/.test(c.localName) ? limits : [undefined, ...limits];
    const slot = (n?: Element) => (n ? row(open(n)) : '');
    return `<m:nary><m:naryPr>${says('chr', text(sign))}${says('limLoc', /under|over/.test(c.localName) ? 'undOvr' : 'subSup')}${low ? '' : says('subHide', '1')}${high ? '' : says('supHide', '1')}${control}</m:naryPr><m:sub>${slot(low)}</m:sub><m:sup>${slot(high)}</m:sup><m:e>${of}</m:e></m:nary>`;
  }
  function table(n: Element, lines = false): string {
    const rows = kids(n).map((r) => kids(r).map((c) => row(c.localName === 'mtd' ? kids(c).flatMap(open) : open(c))));
    if (lines && rows.length > 1 && rows.every((cells) => cells.length === 1))
      return `<m:eqArr><m:eqArrPr>${control}</m:eqArrPr>${rows.map(([cell]) => `<m:e>${cell}</m:e>`).join('')}</m:eqArr>`;
    const wide = Math.max(...rows.map((cells) => cells.length));
    return `<m:m><m:mPr><m:mcs><m:mc><m:mcPr>${says('count', String(wide))}${says('mcJc', 'center')}</m:mcPr></m:mc></m:mcs>${control}</m:mPr>${rows.map((cells) => `<m:mr>${cells.map((cell) => `<m:e>${cell}</m:e>`).join('')}</m:mr>`).join('')}</m:m>`;
  }

  function one(c: Element): string {
    const slots = kids(c).filter((n) => !/^[\u2061\u2064]$/.test(text(n))); // the unseen signs are written next to what they belong to, also in a fraction
    /** The parts of this thing in their order, each in the box Word has for it. */
    const pair = (name: string, pr: string, ...names: string[]) => {
      if (slots.length !== names.length) throw new RangeError(`A part is missing in ${c.localName}.`);
      return make(name, pr, ...names.map((slot, i): [string, string] => [slot, row(open(slots[i]))]));
    };
    const inside = () => row(slots.flatMap(open));
    switch (c.localName) {
      case 'mi':
      case 'mn':
      case 'mo':
      case 'mtext':
      case 'mspace':
        return run([c]);
      case 'mrow':
        return fence(text(slots[0]), text(slots[0]), row(slots.slice(1, -1).flatMap(open))); // only |x| is still a group here
      case 'mfrac':
        return pair('f', attr(c, 'linethickness') === '0' ? says('type', 'noBar') : '', 'num', 'den');
      case 'msup':
        return pair('sSup', '', 'e', 'sup');
      case 'msub':
        return pair('sSub', '', 'e', 'sub');
      case 'msubsup':
        return pair('sSubSup', '', 'e', 'sub', 'sup');
      case 'munder':
        return pair('limLow', '', 'e', 'lim');
      case 'mover': {
        if (attr(c, 'accent') !== 'true') return pair('limUpp', '', 'e', 'lim');
        const sign = text(slots[1]);
        if (Array.from(sign).length !== 1) throw new RangeError('An accent is one sign.');
        return make('acc', says('chr', ACCENT.get(sign) ?? sign), ['e', row(open(slots[0]))]);
      }
      case 'msqrt':
        return `<m:rad><m:radPr>${says('degHide', '1')}${control}</m:radPr><m:deg/><m:e>${inside()}</m:e></m:rad>`;
      case 'mroot':
        return make('rad', '', ['deg', row(open(slots[1]))], ['e', row(open(slots[0]))]);
      case 'mtable':
        return table(c);
      case 'mphantom':
        return make('phant', says('show', '0'), ['e', inside()]);
      case 'menclose': {
        const strikes = STRIKES.filter(([notation]) => attr(c, 'notation')?.split(' ').includes(notation)).map(([, strike]) =>
          says(strike, '1'),
        );
        return make(
          'borderBox',
          strikes.length
            ? ['hideTop', 'hideBot', 'hideLeft', 'hideRight'].map((edge) => says(edge, '1')).join('') + strikes.join('')
            : '',
          ['e', inside()],
        );
      }
      case 'mmultiscripts':
        if (slots.length === 4 && slots[1].localName === 'mprescripts')
          return make('sPre', '', ['sub', row(open(slots[2]))], ['sup', row(open(slots[3]))], ['e', row(open(slots[0]))]);
    }
    throw new RangeError(`Word math has no ${c.localName} like this.`);
  }

  return row(open(math));
}
