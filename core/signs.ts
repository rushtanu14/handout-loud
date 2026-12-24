// Signs that mean something on paper and that a screen reader passes over in silence, and the words that can stand there instead.
// The meanings are ours. A sign that does no work, such as the brackets of "[3 points]", is left out: nothing is lost with it.

/** A place with a sign nobody hears. */
export interface Lost {
  from: number;
  to: number;
  /** What to write there instead, the likeliest meaning first. Empty when only a real equation can say it, as with "x^2". */
  words: string[];
}

const FIGURE = String.raw`(?:(?:[△∆Δ]|[Tt]riangle|[Rr]ectangle|[Qq]uadrilateral|[Pp]olygon)\s*)?`;
const CORNERS = String.raw`(?:\p{Lu}['’′]?){3,8}(?!\p{L})`; // "ABC", "A'B'C'"
const LETTER = String.raw`(?<!\p{L})\p{L}(?!\p{L})`;
/** The words in front of a number that is no part of the math after it, as in "Step 2 - x^2" and "Quiz 3 · 20 points". */
export const LABEL = /\b(?:chapter|day|example|exercise|grade|lesson|level|page|part|period|problem|question|quiz|room|section|set|step|test|unit|week)\s+$/i;

/** Numbers, lone letters and signs, with no word between them: "1, 2, 3", "x + 3", "0, 2π". */
const isMath = (text: string) => /[\p{L}\d∞]/u.test(text) && !/\p{L}{3}/u.test(text.replace(/infinity/i, ''));

const NAME: Record<string, string> = { '[': 'left bracket', ']': 'right bracket', '(': 'left parenthesis', ')': 'right parenthesis' };
/** "[2, 5)" and "2[x + 3]", but not "[3]", "[+2]", "[A-D]" or "[p. 5-7]", which are notes beside the question. */
function brackets(found: string): string[] | undefined {
  const inside = found.slice(1, -1).trim();
  if (isMath(inside) && /[\p{L}\d)∞]\s*[-,+−–*×÷/=<>^·]/u.test(inside) && !/^pp?\.|^(?:\d+|\p{Lu})\s*[-–]\s*(?:\d+|\p{Lu})$/u.test(inside)) return [`${NAME[found[0]]} ${inside} ${NAME[found.at(-1)!]}`];
}
/** "{1, 2, 3}" and "{x | x > 3}", but not "{your name}". */
function braces(found: string): string[] | undefined {
  const [members, rule] = found.slice(1, -1).split(/[|:]/).map((text) => text.trim());
  if (isMath(found)) return [rule ? `the set of ${members} such that ${rule}` : `the set ${members}`];
}

// \uFFFC stands for a blank or an equation. Where two rules fit, the first one counts.
const RULES: [sign: RegExp, words: (found: string, before: string) => string[] | undefined][] = [
  [/(?<=[\p{L}\d)\]])\^/gu, () => []], // x^2
  [/(?<![|\p{L}])\|(?=[-−(\d]|\p{L}{1,2}\b)[^|]{0,30}[\p{L}\d)]\|(?![|\p{L}\d])/gu, () => []], // |x - 3|, but not "Name | Date | Period"
  [/(?<![^\s(=,:;∪∩])\{[^{}\uFFFC]+\}/gu, braces],
  [/\[[^[\]\uFFFC]+\]|\[[^[\](),\uFFFC]+,[^[\](),\uFFFC]+\)|\([^[\](),\uFFFC]+,[^[\](),\uFFFC]+\]/gu, brackets],
  [/(?<=\bP\([^()|]{1,20})\|(?=[^()|]{1,20}\))/gu, () => ['given']], // P(A|B)
  [new RegExp(`(?<=${CORNERS}\\s*)~(?=\\s*${FIGURE}(?:${CORNERS}|\\uFFFC))`, 'gu'), () => ['is similar to', 'not']], // ABC ~ DEF
  [/(?<![\p{L}\d)])~(?=\(|\p{L}(?!\p{L}))/gu, () => ['not', 'is similar to']], // ~p
  [new RegExp(`(?<=${LETTER}\\s*)~(?=\\s*${LETTER})`, 'gu'), () => ['is similar to', 'not']], // a ~ b
  [/(?<!\d\s*)~(?=\s*[$£€]?\.?\d)(?![^~]{0,9}~)/gu, () => ['about']], // ~5 km, but not "~ 3 ~"
  [new RegExp(`(?<=(?:[\\d)\\]\\uFFFC]|${LETTER})\\s*)(?<!:\\d\\d\\s*)·(?=\\s*[-−]?[\\d(√\\uFFFC])`, 'gu'), (_, before) => (LABEL.test(before.replace(/[\d.]+\s*$/, '')) ? undefined : ['times'])], // 4 · 3. "3 · x" is heard as 3x, which it is.
];

/** Every sign in a line that is lost on somebody who listens, from left to right. */
export function lostSigns(text: string): Lost[] {
  const out: Lost[] = [];
  if (!/[\^|{}[\]~·]/.test(text)) return out; // most lines have none of them
  for (const [sign, meaning] of RULES) {
    for (const { 0: found, index: from } of text.matchAll(sign)) {
      const [to, words] = [from + found.length, meaning(found, text.slice(0, from))];
      if (words && out.every((other) => to <= other.from || from >= other.to)) out.push({ from, to, words });
    }
  }
  return out.sort((a, b) => a.from - b.from);
}

/** The same line with those signs in words. `meaning` picks one where a sign has several. */
export function inWords(text: string, lost: Lost[], meaning = 0): string {
  const gap = (before: string, after: string) => (/[^\s([{"“'‘]$/.test(before) && /^[^\s.,;:?!)\]}"”'’]/.test(after) ? ' ' : '');
  let [out, at] = ['', 0];
  for (const { from, to, words } of lost) {
    const said = words[meaning] ?? words[0];
    out += text.slice(at, from);
    out += `${gap(out, said)}${said}${gap(said, text.slice(to))}`;
    at = to;
  }
  return out + text.slice(at);
}
