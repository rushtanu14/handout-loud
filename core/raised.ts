// Turns typed math into an equation without asking, where there is no doubt: its raised and lowered letters are really in the
// file,
// as in "x² - 5x + 6 = 0", or it is nothing but numbers, signs and brackets, as in "2 × (4 + 3) =". A typed ^ or / and a root
// leave open what belongs to them,
// so those stay with the teacher. Only the / of a unit does not: "m/s²".
import { esc } from './omml.ts';
import { LABEL } from './signs.ts';
import { ENGLISH, flatText, NAMES, type TypedMath } from './text.ts';
import type { Part } from './types.ts';

const TOKEN = /(\s*)(?:(\d+(?:,\d{3})*(?:\.\d+)?)|(\p{L}+)|([-−–—+=<>≤≥≠±×·⋅÷/]|\*(?=\s?[\d([{]))|([([{])|([)\]}]))/guy;
const CLOSES: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
const UNIT = /^(?:[cdkmn]m|ft|yd|mi|mol|[km]g|lb|m[LJs]|k[NJW]|k?Pa|units?)$/;
const SHORT = /^(?:[mgshNJWVALKC]|in)$/; // a unit only beside a slash
const isUnit = (text = '') => UNIT.test(text) || SHORT.test(text);
const NAME = new RegExp(`^(?:${NAMES})$`);
const RAISED = /^[-−–]?(?:\d{1,3}\p{L}?|\p{L})(?:[-−–+](?:\d{1,3}|\p{L}))?$/u; // 2, -3, 2x, n + 1
const LOWERED = /^(?:\d{1,3}|\p{L})$/u;

const write = (sign: string) =>
  /\d/.test(sign)
    ? `<mn>${sign}</mn>`
    : /\p{L}/u.test(sign)
      ? `<mi>${sign}</mi>`
      : `<mo>${esc(sign.replace(/[-–—]/, '−').replace('·', '⋅'))}</mo>`;
const small = (text: string) => `<mrow>${(text.match(/\d+|\S/g) ?? []).map(write).join('')}</mrow>`;

/** A number, a letter, a sign or a bracket with all that is in it, and what is raised and lowered beside it. */
interface Item {
  base: string;
  sort: 'number' | 'letter' | 'name' | 'sign' | 'bracket';
  sup?: string;
  sub?: string;
  unit?: boolean;
}
const element = ({ base, sup, sub }: Item) =>
  sup && sub
    ? `<msubsup>${base}${sub}${sup}</msubsup>`
    : sup
      ? `<msup>${base}${sup}</msup>`
      : sub
        ? `<msub>${base}${sub}</msub>`
        : base;

/** The equation, or nothing where it could be anything else than what stands on the paper. */
export function raisedMath(parts: Part[], typed: TypedMath): string | undefined {
  const {
    from: [first, start],
    to: [last, end],
  } = typed;
  const rows: Item[][] = [[]]; // the last one is for the bracket that is still open
  const opened: string[] = [];
  let [plain, signs, scripts, raised, notes] = ['', false, false, false, false];
  for (let k = first; k <= last; k++) {
    const p = parts[k];
    if (p.type !== 'text' || p.struck || p.href || p.colour || p.mark || p.line) return; // its look says something that an equation would lose
    const text = p.text.slice(k === first ? start : 0, k === last ? end : undefined);
    if (p.script) {
      const base = rows.at(-1)!.at(-1);
      const up = p.script === 'sup';
      if (
        !base ||
        base.sort === 'sign' ||
        base[p.script] ||
        (up && /^[0oO]$/.test(text)) ||
        /\s$/.test(plain) ||
        !(up ? RAISED : LOWERED).test(text.replaceAll(' ', ''))
      )
        return; // a raised 0 may be degrees
      base[p.script] = small(text);
      scripts = true;
      raised ||= up;
      notes ||= up && text === '1';
      continue;
    }
    plain += text;
    let at = 0;
    for (const { 0: all, 2: number, 3: letters, 4: sign, 5: open, 6: close } of text.matchAll(TOKEN)) {
      at += all.length;
      const row = rows.at(-1)!;
      const before = row.at(-1);
      if (number) {
        if (before && before.sort !== 'sign' && before.sort !== 'name') return; // "x2" may be a power that nobody raised
        row.push({ base: write(number), sort: 'number' });
      } else if (NAME.test(letters ?? '')) row.push({ base: write(letters), sort: 'name' });
      else if (letters) {
        const raised =
          at === text.length && parts[k + 1]?.type === 'text' && (parts[k + 1] as { script?: string }).script === 'sup';
        const unit = UNIT.test(letters) || (letters === 'in' && raised);
        if (
          unit
            ? before && before.sort !== 'number' && !/[·⋅/]/.test(before.base)
            : letters.length > 1 && (letters.length > 2 || ENGLISH.test(letters) || /\p{Lu}\p{Ll}/u.test(letters))
        )
          return;
        for (const letter of unit ? [letters] : letters) row.push({ base: write(letter), sort: 'letter', unit: isUnit(letters) });
      } else if (sign === '/') {
        if (!before?.unit || !isUnit(/^\s?(\p{L}+)/u.exec(text.slice(at))?.[1])) return;
        row.push({ base: write(sign), sort: 'sign' });
      } else if (sign) {
        if (before?.sort === 'sign' && (!/[-−–—±]/.test(sign) || /[-−–—]{2}/.test(text) || row.at(-2)?.sort === 'sign')) return; // "= -3", but not "<=" or "--"
        row.push({ base: write(sign), sort: 'sign' });
        signs = true;
      } else if (open) (rows.push([]), opened.push(open));
      else {
        const left = opened.pop() ?? '';
        if (CLOSES[left] !== close || !before || before.sort === 'sign') return;
        rows.pop();
        rows
          .at(-1)!
          .push({ base: `<mrow><mo>${left}</mo>${row.map(element).join('')}<mo>${close}</mo></mrow>`, sort: 'bracket' });
      }
    }
    if (text.slice(at).trim()) return;
  }
  const [items] = rows;
  if (rows.length > 1) return;
  if (!scripts && /\p{L}|\d\s+[([{]/u.test(plain)) return; // a letter leaves other meanings open, and the 12 of "12 (3 + 4) =" may be the number of the question
  // With no sign in it, the raised number may be a note: to "vitamin C", to a year, to "page 12", and beside one lone number or
  // letter to anything, unless the line has other math.
  const line = flatText(parts);
  if (/^<mo>[−+±]/.test(items[0].base) && /\uFFFC\s*$/.test(line.slice(0, typed.start))) return; // after a blank, "+ x² = 5" would be heard as "positive x squared"
  const math =
    /[=+×÷√<>≤≥≠±·⋅*^]/.test(line) ||
    parts.some((p) => p.type === 'math') ||
    (items[0].sort === 'letter' && parts.filter((p) => p.type === 'text' && p.script === 'sup').length > 1);
  if (
    raised &&
    !signs &&
    (notes ||
      !/^\d{1,2}$|\p{Ll}/u.test(plain.trim()) ||
      LABEL.test(line.slice(0, typed.start)) ||
      (items.length === 1 && !items[0].unit && !math))
  )
    return;
  return items.map(element).join('');
}
