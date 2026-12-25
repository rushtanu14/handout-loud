// The two pages that the real NVDA reads, and what this tool says for every line of them: a page of school lines, signs and
// equations, and the finished sample.
// Tables and lines with faults are left out. A browser reads those in its own way, and the preview is about Word.
import { DOMParser } from '@xmldom/xmldom';
import { boxesOf } from '../core/boxes.ts';
import { say, startSpeech, SYMBOL } from '../core/listen.ts';
import { toPage } from '../core/page.ts';
import { readDocx } from '../core/read-docx.ts';
import { M, makeDocx, p, run } from '../core/sample.ts';
import type { Worksheet } from '../core/types.ts';
import { prepare } from '../web/lib/sample.ts';

globalThis.DOMParser ??= DOMParser as never;
await startSpeech();

const LINES = [
  'In △ABC, m∠A = 40° and AB ⊥ BC.',
  'Is AB ∥ CD? Explain how you know.',
  'Triangle ABC ~ triangle DEF',
  'If ~p is true, then p is false.',
  'Write [2, 5) as an inequality.',
  'Is {2} a subset of {1, 2, 3}?',
  'π ≈ 3.14, so C ≈ ____ cm.',
  'x = 3 ± 2',
  'x ≤ 7',
  '5 > 3 and 2 < 9',
  'f(x) = 2x + 1',
  '-5 + 8 = ____',
  '5 - 3 = ____',
  '4 · 3 = ____',
  '3.5 + .5',
  '1/2 + 1/4 = ____',
  '50% of 80',
  '$4.50 + $2.25 = ____',
  'Add 1¼ cups and ¾ cup.',
  'Find the area in cm² and the volume in cm³.',
  'Write 5 × 10⁴ as a whole number.',
  'H₂O is made of H₂ and O₂.',
  '2H₂ + O₂ → 2H₂O',
  'The tree is 6′ 2″ tall.',
  '✓ I checked my work',
  'Count these: ⬤ ◯ ★ ☆ ▲ ▼ ▽ ◇ ◊ ♡',
  'In ∆ABC, m∠A = 90˚.',
  '8 - 3 = ____',
  '2 × (4 + 3) = ____',
  '5! = ____',
  'If AB || CD, find x.',
  'Red: |||| ||',
  'Draw ⊙O in ▱ABCD.',
  'N₂ + 3H₂ ⇌ 2NH₃',
  'A ⟶ B',
  'x ↦ 2x',
  'p ⟹ q and p ⇔ q',
  'Water boils at 100 ℃ or 212 ℉.',
  'The capital of France is ____.',
  'The capital of Spain is ____ .',
  'Read pages 12–18.',
  '“Who is it?” she asked.',
  "It's Ana's turn (again).",
  'Name | Date | Period',
  'Stop! Read this first: it is important.',
];
const { r, frac, sup, sub, sqrt, paren, func, plain } = M;
const EQUATIONS = [
  sup(r('x'), r('2')) + r('-5x+6=0'),
  r('x=') + frac(r('-b±') + sqrt(sup(r('b'), r('2')) + r('-4ac')), r('2a')),
  frac(r('3'), r('4')) + r('+') + frac(r('1'), r('8')),
  r('v=') + frac(r('d'), r('t')),
  sqrt(r('50')) + r('=5') + sqrt(r('2')),
  paren('|', '|', r('x-3')) + r('=7'),
  r('y=') + sup(r('2'), r('x+1')),
  r('A=π') + sup(r('r'), r('2')),
  sub(r('a'), r('n')) + r('=') + sub(r('a'), r('1')) + r('+(n-1)d'),
  func(plain('sin'), r('θ')) + r('=') + frac(r('1'), r('2')),
];
// Each line has a number, so that "a b" for one silent sign is not taken for another.
const body = [
  ...LINES.map((line) => run(line)),
  ...Object.keys(SYMBOL).map((sign) => run(`a ${sign} b`)),
  ...EQUATIONS.map((equation) => M.math(equation)),
].map((content, i) => p(run(`Line ${i + 1}. `) + content));

function page(name: string, sheet: Worksheet) {
  const boxes = boxesOf(sheet.blocks);
  const lines = sheet.blocks.filter(({ kind }) => kind !== 'table').map((block) => say(block, { boxes }));
  return { name, html: toPage(sheet, `${name}.docx`), lines: lines.filter((line) => /[\p{L}\d]/u.test(line)) };
}
export const pages = [
  page('Lines, signs and equations', readDocx(makeDocx(body.join('')))),
  page('Finished sample', prepare(makeDocx()).after),
];
