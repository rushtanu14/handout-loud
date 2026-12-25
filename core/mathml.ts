// The one gate every equation passes before it becomes part of a page: a short list of MathML tags and attributes, nothing else.
import { NotReadable } from './text.ts';

const TOKEN = new Set(['mi', 'mn', 'mo', 'mtext']);
const TAGS = new Set([
  ...TOKEN,
  'math',
  'mrow',
  'mspace',
  'mfrac',
  'msqrt',
  'mroot',
  'msup',
  'msub',
  'msubsup',
  'munder',
  'mover',
  'munderover',
  'mmultiscripts',
  'mprescripts',
  'mtable',
  'mtr',
  'mtd',
  'menclose',
  'mphantom',
  'mstyle',
]);
const TRUE_FALSE = /^(?:true|false)$/;
const ATTRIBUTES = new Map([
  ['accent', TRUE_FALSE],
  ['stretchy', TRUE_FALSE],
  ['displaystyle', TRUE_FALSE],
  ['linethickness', /^0$/],
  [
    'mathvariant',
    /^(?:normal|bold|italic|bold-italic|double-struck|script|bold-script|fraktur|bold-fraktur|sans-serif|bold-sans-serif|monospace)$/,
  ],
  ['notation', /^(?:(?:box|updiagonalstrike|downdiagonalstrike|horizontalstrike|verticalstrike) ?)+$/],
  ['width', /^-?\d*\.?\d+em$/],
]);
const PIECE = /<!--[^]*?-->|<(\/?)([a-z]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<>]*"|'[^'<>]*'))*)\s*(\/?)>|([^<]+)/gy;
const OPEN = '<math xmlns="http://www.w3.org/1998/Math/MathML">';

export function safeMathml(source: string): string {
  const refuse = (): never => {
    throw new NotReadable('This equation has a part that cannot go on the page. Type it again with the formula editor.');
  };
  const stack: string[] = [];
  let out = '';
  let end = 0;
  for (const m of source.matchAll(PIECE)) {
    end = m.index + m[0].length;
    const [, close, name, attributes = '', empty, text] = m;
    const inside = stack.at(-1) ?? '';
    if (text !== undefined) {
      if (TOKEN.has(inside)) {
        if (/&(?!(?:lt|gt|amp|quot|apos);)[a-z][\da-z]*;/i.test(text)) refuse(); // a sign by a name the page does not know, so it would be read letter by letter
        out += text.replace(/&(?!(?:#\d{1,7}|#x[\da-f]{1,6}|[a-z]+);)/gi, '&amp;').replaceAll('>', '&gt;');
      } else if (text.trim()) throw new NotReadable('This equation has an empty box. Fill it in or delete it.'); // the formula editor writes a bare "?" there
    } else if (close) {
      if (stack.pop() !== name) refuse();
      out += `</${name}>`;
    } else if (name) {
      if (!TAGS.has(name) || TOKEN.has(inside) || (name === 'math' && out)) refuse();
      const kept = Array.from(attributes.matchAll(/([\w:.-]+)\s*=\s*["']([^"']*)["']/g)).filter(([, key, value]) =>
        ATTRIBUTES.get(key)?.test(value),
      );
      out += name === 'math' ? OPEN : `<${name}${kept.map(([, key, value]) => ` ${key}="${value}"`).join('')}>`;
      if (empty) out += `</${name}>`;
      else stack.push(name);
    }
  }
  if (end !== source.length || stack.length) refuse();
  if (!out.replace(/<[^>]*>/g, '').trim()) throw new NotReadable('This equation is empty. Type it in first.');
  return out.startsWith(OPEN) ? out : `${OPEN}${out}</math>`;
}
