// Counts the two numbers in the README against answers other people wrote. Their tests are not in here (texmath is GPL), so get
// them first:
//   git clone https://github.com/NSoiffer/MathCAT ../MathCAT
//   git clone https://github.com/jgm/texmath ../texmath
//   node core/compare.ts ../MathCAT ../texmath
import { readdirSync, readFileSync } from 'node:fs';
import { DOMParser } from '@xmldom/xmldom';
import { sayMath, startSpeech } from './listen.ts';
import { attr, kids, ommlToMathml } from './omml.ts';

const [mathcat, texmath] = process.argv.slice(2);
if (!texmath) throw new Error('Give the folders of MathCAT and texmath: node core/compare.ts ../MathCAT ../texmath');
const files = (dir: string) => readdirSync(dir).map((name) => ({ name, text: readFileSync(`${dir}/${name}`, 'utf8') }));

// ---- MathCAT: are the words the same? "One half" and "1 half" are, and so are two pauses.
const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const words = (said: string) =>
  said
    .toLowerCase()
    .replace(/[-,;:.]/g, ' ')
    .replace(/[a-z]+/g, (word) => `${NUMBERS.indexOf(word) + 1 || word}`)
    .trim()
    .split(/\s+/);
/** How many words two phrases share, in the same order. */
function shared(a: string[], b: string[]): number {
  let row = Array<number>(b.length + 1).fill(0);
  for (const word of a)
    row = b.reduce((next, other, j) => [...next, word === other ? row[j] + 1 : Math.max(row[j + 1], next[j])], [0]);
  return row[b.length];
}

await startSpeech();
const alike: number[] = [];
// Crossed-out terms and boxes (menclose) are left out. Word has them, worksheets hardly do.
for (const { text } of files(`${mathcat}/tests/Languages/en/ClearSpeak`).filter(({ name }) => name !== 'menclose.rs')) {
  for (const test of text.split('#[test]').slice(1)) {
    const mathml = /let expr = r?#?"([^]*?)"#?;/.exec(test)?.[1];
    const want = /[^_]test\(\s*"en",\s*"ClearSpeak",\s*expr,\s*"([^]*?)"\s*,?\s*\)/.exec(test)?.[1];
    if (!mathml || !want) continue; // it tests another setting
    const inside = mathml
      .replaceAll('\\"', '"')
      .replace(/>\s+|\s+</g, (gap) => gap.trim())
      .replace(/^<math[^>]*>|<\/math>$/g, '');
    let got = '';
    try {
      got = sayMath(`<mrow>${inside}</mrow>`);
    } catch {} // counts as nothing in common
    const [a, b] = [words(want), words(got)];
    alike.push((2 * shared(a, b)) / (a.length + b.length));
  }
}
console.log(
  `MathCAT: ${alike.filter((part) => part === 1).length} of ${alike.length} phrases are the same. On average ${Math.round((100 * alike.reduce((sum, part) => sum + part, 0)) / alike.length)}% of the words are.`,
);

// ---- texmath: is the equation built the same way? Both sides become one shorthand, F(a|b) for a fraction, ^(a|b) for a power.
const SAME: Record<string, string> = {
  '-': '−',
  "'": '′',
  '∗': '*',
  '\u0302': '^',
  ˆ: '^',
  '\u0303': '~',
  '˜': '~',
  '\u0304': '¯',
  '\u0305': '¯',
  '‾': '¯',
  '\u0332': '_',
  '\u20D7': '→',
  '∣': '|',
  '∥': '‖',
  '\u0307': '˙',
  '\u0308': '¨',
  '\u030C': 'ˇ',
  '\u0306': '˘',
};
const signs = (text: string) =>
  Array.from(
    text.replace(/[\u{1D400}-\u{1D7FF}\u210E\u2102\u211D\u2115\u2124\u211A\u2112\u2131]/gu, (c) => c.normalize('NFKC')),
    (c) => SAME[c] ?? c,
  )
    .join('')
    .replace(/[\s\u2061-\u2064\u200B&]/g, '');
const made = (kind: string, ...parts: string[]) => `${kind}(${parts.join('|')})`;

function fromMathml(el: Element): string {
  const inside = kids(el);
  const each = () => inside.map(fromMathml);
  switch (el.localName) {
    case 'mi':
    case 'mn':
    case 'mo':
    case 'mtext':
      return signs(el.textContent ?? '');
    case 'mspace':
      return '';
    case 'mfrac':
      return made(attr(el, 'linethickness') === '0' ? 'C' : 'F', ...each());
    case 'msup':
    case 'mover':
      return made('^', ...each());
    case 'msub':
    case 'munder':
      return made('_', ...each());
    case 'msubsup':
    case 'munderover':
      return made('_^', ...each());
    case 'msqrt':
      return made('S', each().join(''));
    case 'mroot':
      return made('R', ...each().reverse());
    case 'mtable':
      return made('T', inside.map((row) => kids(row).map(fromMathml).join('')).join(';'));
    case 'menclose':
      return made(/strike/.test(attr(el, 'notation') ?? '') ? 'X' : 'B', each().join(''));
    case 'mphantom':
      return made('P', each().join(''));
    default:
      return each().join('');
  }
}

/**
 * texmath prints an equation the way Haskell writes it: EFraction NormalFrac (EIdentifier "x") (ENumber "2"). This reads just
 * enough of that.
 */
type Native = string | Native[] | { name: string; parts: Native[] };
function readNative(source: string): Native {
  let at = 0;
  const skip = () => {
    while (/\s/.test(source[at] ?? '')) at++;
  };
  const text = () => {
    const [all] = /"(?:[^"\\]|\\[^])*"/.exec(source.slice(at))!;
    at += all.length;
    return all
      .slice(1, -1)
      .replace(/\\(?:(\d+)|(&)|([^]))/g, (_, code, nothing, sign) =>
        code ? String.fromCodePoint(Number(code)) : nothing ? '' : ({ n: '\n', t: '\t' }[sign as string] ?? sign),
      );
  };
  const list = (end: string) => {
    const out: Native[] = [];
    for (at++, skip(); source[at] !== end; skip()) source[at] === ',' || source[at] === '%' ? at++ : out.push(whole());
    at++;
    return out;
  };
  const single = (): Native => {
    skip();
    if (source[at] === '"') return text();
    if (source[at] === '[') return list(']');
    if (source[at] === '(') return list(')')[0];
    const [name] = /^[\w.-]+/.exec(source.slice(at))!;
    at += name.length;
    return { name, parts: [] };
  };
  const whole = (): Native => {
    const first = single();
    if (typeof first === 'object' && 'name' in first && /^[A-Z]/.test(first.name))
      for (skip(); at < source.length && !',])%'.includes(source[at]); skip()) first.parts.push(single());
    return first;
  };
  return whole();
}
function fromNative(native: Native): string {
  if (typeof native === 'string') return signs(native);
  if (Array.isArray(native)) return native.map(fromNative).join('');
  const { name, parts } = native;
  const [a, b, c, d] = parts;
  const all = (kind: string, ...some: Native[]) => made(kind, ...some.map(fromNative));
  switch (name) {
    case 'ENumber':
    case 'EIdentifier':
    case 'EMathOperator':
    case 'EGrouped':
    case 'Left':
    case 'Right':
      return fromNative(a);
    case 'ESymbol':
    case 'EText':
    case 'EStyled':
    case 'EScaled':
      return fromNative(b);
    case 'ESpace':
      return '';
    case 'EDelimited':
      return fromNative(a) + fromNative(c) + fromNative(b);
    case 'EFraction':
      return all((a as { name: string }).name === 'NoLineFrac' ? 'C' : 'F', b, c);
    case 'ESuper':
      return all('^', a, b);
    case 'ESub':
      return all('_', a, b);
    case 'EOver':
      return all('^', b, c);
    case 'EUnder':
      return all('_', b, c);
    case 'ESubsup':
      return all('_^', a, b, c);
    case 'EUnderover':
      return all('_^', b, c, d);
    case 'ESqrt':
      return all('S', a);
    case 'ERoot':
      return all('R', a, b);
    case 'EArray':
      return made('T', (b as Native[]).map(fromNative).join(';'));
    case 'EPhantom':
      return all('P', a);
    case 'EBoxed':
      return all('B', a);
    case 'ECancel':
      return all('X', b);
    default:
      throw new Error(`texmath has a new kind of part: ${name}`);
  }
}
// The same thing written in two ways: two lines in a stack, and 1/2 on one line.
const plain = (shape: string) =>
  shape.replace(/C\(([^()|]+)\|([^()|]+)\)/g, 'T($1;$2)').replace(/([a-z0-9]+)\/([a-z0-9]+)/g, 'F($1|$2)');

const NAMES =
  'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const parse = (xml: string) =>
  new DOMParser({ onError() {} }).parseFromString(xml, 'text/xml').documentElement as unknown as Element;
const tests = files(`${texmath}/test/reader/omml`).filter(({ text }) => text.includes('>>> native'));
const wrong = tests.flatMap(({ name, text }) => {
  const [omml, native] = text.split('<<< omml\n')[1].split('>>> native\n');
  const { mathml, problems } = ommlToMathml(
    parse(
      omml
        .trim()
        .replace(/^<\?xml[^>]*\?>\s*/, '')
        .replace(/^<m:oMath(Para)?[^>]*>/, (_, para = '') => `<m:oMath${para} ${NAMES}>`),
    ),
    new Set(),
  )!;
  return plain(fromMathml(parse(mathml))) === plain(fromNative(readNative(native.trim())))
    ? []
    : [`${name} (${problems.length ? 'flagged as unsure' : 'not flagged'})`];
});
console.log(
  `texmath: ${tests.length - wrong.length} of ${tests.length} equations are read the same way. Not the same: ${wrong.join(', ')}.`,
);
