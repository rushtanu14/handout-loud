// Turns typed math into an equation without asking, where there is no doubt: its raised and lowered letters are really in the file,
// as in "x² - 5x + 6 = 0". A typed ^ or / and a root leave open what belongs to them, so those stay with the teacher. Only the / of a unit does not: "m/s²".
import { esc } from './omml.ts';
import { LABEL } from './signs.ts';
import { ENGLISH, flatText, type TypedMath } from './text.ts';
import type { Part } from './types.ts';

const TOKEN = /(\s*)(?:(\d+(?:\.\d+)?)|(\p{L}+)|([-−–+=<>≤≥≠±×·⋅÷/])|(\()|(\)))/guy;
const UNIT = /^(?:[cdkmn]m|ft|yd|mi|mol|[km]g|lb|m[LJs]|k[NJW]|k?Pa)$/;
const SHORT = /^(?:[mgshNJWVALKC]|in)$/; // a unit only beside a slash
const isUnit = (text = '') => UNIT.test(text) || SHORT.test(text);
const RAISED = /^[-−–]?(?:\d{1,3}\p{L}?|\p{L})(?:[-−–+](?:\d{1,3}|\p{L}))?$/u; // 2, -3, 2x, n + 1
const LOWERED = /^(?:\d{1,3}|\p{L})$/u;

const write = (sign: string) => (/\d/.test(sign) ? `<mn>${sign}</mn>` : /\p{L}/u.test(sign) ? `<mi>${sign}</mi>` : `<mo>${esc(sign.replace(/[-–]/, '−').replace('·', '⋅'))}</mo>`);
const small = (text: string) => `<mrow>${(text.match(/\d+|\S/g) ?? []).map(write).join('')}</mrow>`;

/** A number, a letter, a sign or a bracket with all that is in it, and what is raised and lowered beside it. */
interface Item { base: string; sort: 'number' | 'letter' | 'sign' | 'bracket'; sup?: string; sub?: string; unit?: boolean }
const element = ({ base, sup, sub }: Item) => (sup && sub ? `<msubsup>${base}${sub}${sup}</msubsup>` : sup ? `<msup>${base}${sup}</msup>` : sub ? `<msub>${base}${sub}</msub>` : base);

/** The equation, or nothing where it could be anything else than what stands on the paper. */
export function raisedMath(parts: Part[], typed: TypedMath): string | undefined {
  const { from: [first, start], to: [last, end] } = typed;
  const rows: Item[][] = [[]]; // the last one is for the bracket that is still open
  let [plain, signs, notes] = ['', false, false];
  for (let k = first; k <= last; k++) {
    const p = parts[k];
    if (p.type !== 'text' || p.struck || p.href || p.colour || p.mark || p.line) return; // its look says something that an equation would lose
    const text = p.text.slice(k === first ? start : 0, k === last ? end : undefined);
    if (p.script) {
      const base = rows.at(-1)!.at(-1);
      const degrees = base?.sort === 'number' && /^[0oO]$/.test(text);
      if (!base || base.sort === 'sign' || base[p.script] || degrees || /\s$/.test(plain) || !(p.script === 'sup' ? RAISED : LOWERED).test(text.replaceAll(' ', ''))) return;
      base[p.script] = small(text);
      notes ||= text === '1';
      continue;
    }
    plain += text;
    let at = 0;
    for (const { 0: all, 2: number, 3: letters, 4: sign, 5: open } of text.matchAll(TOKEN)) {
      at += all.length;
      const row = rows.at(-1)!;
      const before = row.at(-1);
      if (number) {
        if (before && before.sort !== 'sign') return; // "x2" may be a power that nobody raised
        row.push({ base: write(number), sort: 'number' });
      } else if (letters) {
        const raised = at === text.length && parts[k + 1]?.type === 'text' && (parts[k + 1] as { script?: string }).script === 'sup';
        const unit = UNIT.test(letters) || (letters === 'in' && raised);
        if (unit ? before && before.sort !== 'number' && !/[·⋅/]/.test(before.base) : letters.length > 1 && (letters.length > 2 || ENGLISH.test(letters) || /\p{Lu}\p{Ll}/u.test(letters))) return;
        for (const letter of unit ? [letters] : letters) row.push({ base: write(letter), sort: 'letter', unit: isUnit(letters) });
      } else if (sign === '/') {
        if (!before?.unit || !isUnit(/^\s?(\p{L}+)/u.exec(text.slice(at))?.[1])) return;
        row.push({ base: write(sign), sort: 'sign' });
      } else if (sign) {
        if (before?.sort === 'sign' && (!/[-−–±]/.test(sign) || /[-−–]{2}/.test(text) || row.at(-2)?.sort === 'sign')) return; // "= -3", but not "<=" or "--"
        row.push({ base: write(sign), sort: 'sign' });
        signs = true;
      } else if (open) rows.push([]);
      else {
        if (rows.length < 2 || !before || before.sort === 'sign') return;
        rows.pop();
        rows.at(-1)!.push({ base: `<mrow><mo>(</mo>${row.map(element).join('')}<mo>)</mo></mrow>`, sort: 'bracket' });
      }
    }
    if (text.slice(at).trim()) return;
  }
  // With no sign in it, the small number may be a note: to "vitamin C", to a year, or to "page 12".
  if (rows.length > 1 || (!signs && (notes || !/^\d{1,2}$|\p{Ll}/u.test(plain.trim()) || LABEL.test(flatText(parts).slice(0, typed.start))))) return;
  return rows[0].map(element).join('');
}
