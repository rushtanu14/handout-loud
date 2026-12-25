// Signs that mean something on paper and that a screen reader passes over in silence, and the words that can stand there instead.
// The meanings are ours. A sign that does no work, such as the brackets of "[3 points]", is left out: nothing is lost with it.

import type { About } from './types.ts';

/** A place with a sign nobody hears. */
export interface Lost {
  from: number;
  to: number;
  /** What to write there instead, the likeliest meaning first. Empty when only a real equation can say it, as with "x^2". */
  words: string[];
  /** A dash that can only be a minus. One press makes it the real sign, which is said. */
  minus?: true;
  /** The colon of a ratio. One press makes it the real sign, which is said too. */
  ratio?: true;
  /** Its first words are the only ones it can have. */
  sure?: 'analogy' | 'division';
  /** It stands in a row of dots with no words beside it. They only matter when the words next to the line say to count. */
  alone?: true;
}

const FIGURE = String.raw`(?:(?:[△∆Δ]|[Tt]riangle|[Rr]ectangle|[Qq]uadrilateral|[Pp]olygon)\s*)?`;
/** Stands for an equation or a picture where a blank has to be told apart from them. */
export const EQUATION = '\uE000';
const CORNERS = String.raw`(?:\p{Lu}['’′]?){3,8}(?!\p{L})`; // "ABC", "A'B'C'"
const LETTER = String.raw`(?<!\p{L})\p{L}(?!\p{L})`;
/** The words in front of a number that is no part of the math after it, as in "Step 2 - x^2" and "Quiz 3 · 20 points". */
export const LABEL =
  /\b(?:activity|assignment|bonus|card|game|group|item|round|row|station|task|team|ex\.|no\.|chapter|day|exam|example|exercise|figure|grade|homework|lab|lesson|level|page|part|period|problem|project|question|quiz|room|section|set|step|table|test|unit|week)\s+$/i;
/** Signs that only math has. A dot, a dash or a comma stands between words too. */
const MATH = /[=+×÷<>≤≥≠√^∈∪∩∞]/;

/** A dash that a voice says itself, as "minus": "-5" and "8 -3", but not "8-3", " - 5" or "–5". */
export const SAID = /(?<![\p{L}\p{N}_])[-−](?=[$£€]?\.?\d)/gu;

/** Numbers, lone letters and signs, with no word between them: "1, 2, 3", "x + 3", "0, 2π". */
const isMath = (text: string) => /[\p{L}\p{N}∞]/u.test(text) && !/\p{L}{3}/u.test(text.replace(/infinity/i, ''));

const NAME: Record<string, string> = {
  '[': 'left bracket',
  ']': 'right bracket',
  '(': 'left parenthesis',
  ')': 'right parenthesis',
  '{': 'left brace',
  '}': 'right brace',
};
/** "2 + 3" and "5-7", but not "2, 5", "-2" or "H+" */
const isSumOnly = (text: string) => /^[^,]*[^\s,]\s*[-−–—+×÷*/·]\s*[^\s,][^,]*$/.test(text);
/**
 * "[2, 5)" and "[H+]", but not "[3]", "[+2]", "[A-D]" or "[p. 5-7]", which are notes beside the question. "[1, 2]" in a line
 * without math points at a source.
 */
function brackets(found: string, before: string, after: string): string[] | undefined {
  const inside = found.slice(1, -1).trim();
  if (
    /^\[[^+*×÷/=<>^·]*,.*\]$/.test(found) &&
    !MATH.test(before + after) &&
    !/\bon\s*$/i.test(before) &&
    !/\b(?:interval|inequality|domain|range|solution)\b/i.test(before + after)
  )
    return;
  if (isMath(inside) && /[\p{L}\d)∞]\s*[-,+−–*×÷/=<>^·]/u.test(inside) && !isSumOnly(inside) && !/^pp?\./.test(inside))
    return [allSaid(`${NAME[found[0]]} ${inside} ${NAME[found.at(-1)!]}`)];
}
/** "{1, 2, 3}" and "{x | x > 3}", but not "{your name}" or "{2 + 3}". */
function braces(found: string): string[] | undefined {
  const [members, rule] = withMinus(found.slice(1, -1))
    .split(/[|:]/)
    .map((text) => text.trim());
  if (isMath(found) && (rule || !isSumOnly(members)))
    return [allSaid(rule ? `the set of ${members} such that ${rule}` : `the set ${members}`)];
}
const withMinus = (math: string) => math.replace(/[-–—]/g, '−');
/** The same with its other lost signs in words, as the star of "{1, 2, ★}" */
const allSaid = (math: string) =>
  inWords(
    withMinus(math),
    lostSigns(withMinus(math)).filter(({ words }) => words.length),
  );

/** Signs with one meaning that a voice passes over. It does say →, ⇒ and ∥. */
const MEANS: Record<string, string> = {
  '⟶': 'right arrow',
  '↦': 'maps to',
  '⟹': 'implies',
  '⇔': 'if and only if',
  '⟺': 'if and only if',
  '⇌': 'is in equilibrium with',
  '⊙': 'circle',
  '▱': 'parallelogram',
  '˚': 'degrees',
  º: 'degrees',
  '℃': 'degrees Celsius',
  '℉': 'degrees Fahrenheit',
};
export const MEANT = Object.keys(MEANS).join('');

const QUOTES = [/(?<!\p{L})['‘’]|['’](?!\p{L})/gu, /["“”]/g]; // the one in "don't" is no quote mark
/** The marks that only close a quote, as after "Room 5". A mark right behind a letter or a number opens none. */
const closing = (text: string) =>
  QUOTES.flatMap((marks) => {
    let open = false;
    return Array.from(text.matchAll(marks)).flatMap(({ 0: mark, index }) => {
      const closes = open;
      open = !open && !/[’”]/.test(mark) && !/[\p{L}\p{N}]/u.test(text[index - 1] ?? '');
      return closes ? [index] : [];
    });
  });
const ENDS = [/(?<!\d)5['’]/, /(?<!\d)3['’]/];
/** What the marks after a number stand for. After degrees they are parts of a degree: 35°20'15". */
const measure = (before: string, [one, many, small]: string[]) =>
  /°\s?[\d.]+(?:['’]\s?[\d.]+)?$/.test(before) ? [small, many] : [/(?<![\d.])1$/.test(before) ? one : many, small];

/**
 * One side of a formula in words: "income ", "distance ÷ (time 2 " or "0.5 × base ". Only words may go together without a sign
 * between them, because "1 foot = 12 inches – learn it" is none.
 */
const ONLY_WORDS = /^(?:\(?\p{L}{2,}\)?\s(?:\d+\s)?(?:[-−–—]\s)?){1,5}$/u;
const WITH_SIGNS =
  /^(?=.*(?:[×÷*·/+([|]|\sx\s))(?:(?:[([|]*(?:\p{L}{2,}|[$£€]?[\d.]+%?|[½¼¾⅓⅔])[)\]|]*|[-−–—+×÷*·/x]|[([|]+|[)\]|]+)\s){1,14}$/u;
const isSide = (side = '') => ONLY_WORDS.test(side) || WITH_SIGNS.test(side);
/** What a teacher tells the students after a formula: "Force = mass × acceleration – learn it" */
const TOLD_NEXT =
  /^\s(?:learn|memori[sz]e|know|remember|use|write|see|copy|study|practice|show|round|check|ask|find|give|include|label|answer|explain|solve|measured?|do|don['’]t|always|never|please|units?|it|this|that|where|then|for|in|is|and|or|not)\b/i;
/** Whether a dash stands in brackets that are times or divided by something: "(new – old) × 100" */
const inBrackets = (before: string, after: string) => {
  const [, times, one = ''] = /(?:([×÷*·]|\sx)\s)?[([]([^()[\]]*)$/.exec(before) ?? [];
  const [, other = '', more] = /^\s([^()[\]]*)[)\]](\s?[×÷*·]|\sx\s)?/.exec(after) ?? [];
  return !!(times || more) && [one, `${other} `].every((side) => ONLY_WORDS.test(side) || WITH_SIGNS.test(side));
};
/** What stands before the "!" of "(n + 1)!" and "(2n - 1)!", but not of "Do problems (5-7)!" */
const OF_SUM = /\((?:\d{0,2}\s?[a-z]\s?[-−–+]\s?\d{1,2}|\d{0,2}\s?[a-z]\s?[-−–+]\s?[a-z]|\d{1,2}\s?\+\s?\d{1,2}|\d{1,2}[a-z])\)$/;

// \uFFFC stands for a blank or an equation. Where two rules fit, the first one counts.
const RULES: [sign: RegExp, words: (found: string, before: string, after: string, closes: boolean) => string[] | undefined][] = [
  [/(?<=[\p{L}\d)\]])\^(?=\s?[^\s.,;:!?])/gu, () => []], // x^2, but not "Room 5^"
  [/(?<![|\p{L}])\|{1,2}(?=[-−(\d]|\p{L}{1,2}\b)[^|]{0,30}[\p{L}\d)]\|{1,2}(?![|\p{L}\d])/gu, () => []], // |x - 3| and ||v||, but not "Name | Date | Period"
  [/(?<![^\s(=,:;∪∩])\{[^{}\uFFFC]+\}/gu, braces],
  [/\[[^[\]\uFFFC]+\]|\[[^[\](),\uFFFC]+,[^[\](),\uFFFC]+\)|\([^[\](),\uFFFC]+,[^[\](),\uFFFC]+\]/gu, brackets],
  [/(?<=\bP\([^()|]{1,20})\|(?=[^()|]{1,20}\))/gu, () => ['given']], // P(A|B)
  [
    /(?<=\b(?:[Dd]oes|[Ii]f|since|that|then|and)\s+(?:\d{1,4}|\d*[a-z])\s?)\|(?=\s?(?:\d{1,4}|\d*[a-z])(?![\p{L}\d]))/gu,
    () => ['divides'],
  ], // "Does 3 | 12?", but not "How many? 3 | 4 | 5"
  // What people type when a sign is not on their keyboard: "AB || CD", but not "Ana || May 3", then "x != 0", "3 +/- 2", "A -> B"
  // and "A <-> B", but not "-> Start here"
  [
    /(?<=(?<!\p{L})(?:\p{Lu}{2}|\p{L}\d?)\s*)\|\|(?=\s*(?:(?:line|segment|side|ray)\s+)?(?:\p{Lu}{2}|\p{L}\d?)(?![\p{L}\d]))/gu,
    () => ['parallel to'],
  ],
  // A formula in words: "Profit = income – cost", "Speed = distance ÷ (time 2 – time 1)" and "(new – old) × 100", but not "S =
  // subject – V = verb" or "1 foot = 12 inches – learn it"
  [
    /(?<=(?:\p{L}{3}|[)\]])[)\]|]?(?:\s\d+)?\s)[-–—](?=\s\(?\p{L}{3})/gu,
    (_, before, after) =>
      !TOLD_NEXT.test(after) &&
      (isSide(/=\s([^=]*)$/.exec(before)?.[1]) !== isSide(/^\s([^=]*)=(?:\s|$)/.exec(after)?.[1]) || inBrackets(before, after))
        ? ['minus']
        : undefined,
  ],
  // "|measured – actual| ÷ actual", but not "Name | Date – Period | Room"
  [
    /(?<=(?:[=×÷*·/+−(]|\sx)\s?)\|(?=\p{L}{2}[^|=:\uFFFC]{0,40}\s[-−–—]\s[^|=:\uFFFC]{2,40}\|)|(?<![|\p{L}\p{N}])\|(?=\p{L}{2}[^|=:\uFFFC]{0,40}\s[-−–—]\s[^|=:\uFFFC]{2,40}\|\s?[×÷*·/])/gu,
    () => ['start absolute value'],
  ],
  [
    /(?<=(?:[=×÷*·/+−(]|\sx)\s?\|\p{L}{2}[^|=:\uFFFC]{0,40}\s[-−–—]\s[^|=:\uFFFC]{2,40})\||(?<=(?<![|\p{L}\p{N}])\|\p{L}{2}[^|=:\uFFFC]{0,40}\s[-−–—]\s[^|=:\uFFFC]{2,40})\|(?=\s?[×÷*·/])/gu,
    () => ['end absolute value'],
  ],
  [/(?<![\p{L}\d)])!=/gu, () => ['not equal to']],
  [/~=/g, () => ['congruent to', 'about equal to']],
  [/\+\s?\/\s?[-–—](?!\d)/g, () => ['plus or minus']],
  [
    /(?<![-–—])<?[-–—]+>|<[-–—]+(?=\s)/g,
    (found, before) =>
      !before.trim()
        ? undefined
        : !found.endsWith('>')
          ? ['left arrow', 'less than minus']
          : [found.startsWith('<') ? 'left right arrow' : 'right arrow'],
  ],
  [new RegExp(`(?<=${CORNERS}\\s*)~(?=\\s*${FIGURE}(?:${CORNERS}|\\uFFFC))`, 'gu'), () => ['is similar to', 'not']], // ABC ~ DEF
  [
    /(?<![\p{L}\d)])~(?=\(|\p{L}(?!\p{L}))/gu,
    (_, before, after) => (/\p{L}[,.!]\s*$/u.test(before) && /^\p{Lu}\W*$/u.test(after) ? undefined : ['not', 'is similar to']),
  ], // ~p, but not "Love, ~K"
  [new RegExp(`(?<=${LETTER}\\s*)~(?=\\s*${LETTER})`, 'gu'), () => ['is similar to', 'not']], // a ~ b
  [/(?<!\d\s*)~(?=\s*[$£€]?\.?\d)(?![^~]{0,9}~)/gu, () => ['about']], // ~5 km, but not "~ 3 ~"
  // 4 · 3, but not "Quiz 3 · 20 points", "Mr. K · 2026" or "0 °C · 32 °F". "3 · x" is heard as 3x, which it is.
  [
    new RegExp(
      `(?<=(?:[\\d)\\]\\uFFFC]|\\d[⁰¹²³⁴-⁹]+|(?<!\\S)\\?|${LETTER})\\s*)(?<!:\\d\\d\\s*)·(?=\\s*(?:[-−]?[\\d(√\\uFFFC]|\\?(?![\\p{L}\\d])))`,
      'gu',
    ),
    (_, before, after) =>
      LABEL.test(before.replace(/[\d.]+\s*$/, '')) || (/\p{Lu}\s*$/u.test(before) && !MATH.test(before + after))
        ? undefined
        : ['times'],
  ],
  // "5! =", "6!/4!", "Find 5!", "Write 5! as a product" and "(n + 1)!", but not "I am 5!" or "2 + 3 = 5!"
  [
    /(?<=\d|\)|(?<!\p{L})[a-z])!/gu,
    (_, before, after) =>
      OF_SUM.test(before) ||
      /^\s*(?:[=+×÷*/⋅·\uFFFC]|[-−–]\s*\d)/.test(after) ||
      (/^ \p{Ll}/u.test(after) && !before.endsWith(')')) ||
      /[\da-z)]!\s*[-−–=+×÷*/⋅·]/.test(before) ||
      (!after.trim() && /^\s*(?:\(?\w{1,3}[.)]\s*)?\d*$/.test(before)) ||
      /\b(?:find|evaluate|simplify|calculate|compute|what is|value of)\s+(?:[\d(][^\p{L}]*|[a-z])$/iu.test(before)
        ? ['factorial']
        : undefined,
  ],
  // "f'(2)", "y'' = 2", "the point A'" and "A'B'C'", but not "Straight A's", "'A'" or "rock 'n' roll"
  [
    /(?<=(?<![\p{L}'‘’])\p{L})['’]{1,2}(?!['’]|\p{L}(?!['’]))|(?<=\p{Lu}['’]\p{Lu})['’]/gu,
    (found, _, __, closes) => (closes ? undefined : [found[1] ? 'double prime' : 'prime']),
  ],
  // "6' tall", but not "the 1990's" or "'Room 5'". The two ends of DNA are 5' and 3'.
  [
    /(?<=\p{N})['’](?![\p{L}'’])/gu,
    (_, before, after, closes) =>
      closes
        ? undefined
        : ENDS.every((end) => end.test(`${before}'${after}`))
          ? ['prime', 'feet']
          : measure(before, ['foot', 'feet', 'minutes']),
  ],
  [
    /(?<=\p{N})(?:["”]|''|’’)/gu,
    (_, before, __, closes) => (closes ? undefined : measure(before, ['inch', 'inches', 'seconds'])),
  ], // 2", but not "Room 5"
  [/∆(?=\s?\p{L})/gu, (_, __, after) => (/^\s?\p{Lu}{3}/u.test(after) ? ['triangle', 'change in'] : ['change in', 'triangle'])], // ∆ABC, ∆x. The Greek letter Δ is said.
  [/✕/g, (_, before, after) => [/[\d)\]\p{L}]\s*$/u.test(before) && /^\s*[-−$£€]?[\d(√]/.test(after) ? 'times' : 'cross']],
  // "0.333... as a fraction", "1 + 2 + ... + 100" and "1, 2, 3, ..., 10", but not "What comes next? 2, 4, 6, ..." or "Wait...
  // what?"
  [
    /(?<=\d\.\d+\s?)(?:\.{3}(?!\.)|…)|(?<=(?:[+−–×·\uFFFC-]|[\p{L}\d\uFFFC]\s?,)\s?)(?:\.{3}|…)(?=\s?(?:[+−–×·-]|,\s?(?:[$£€]?\d|\p{L}(?!\p{L})|\uFFFC)))|(?<=[+−–×·]\s?)(?:\.{3}|…)(?=\s?\uFFFC)/gu,
    (_, before) => (/\d\.\d+\s?$/.test(before) || /[+−–×·,-].*[+−–×·,-]/.test(before) ? ['and so on'] : undefined),
  ], // "5 + ... + 2 = 12" may be a gap
  // "puppy : dog :: kitten : ____"
  [/(?<=[:∶][^:∶]{1,40})(?:::|∷)|(?:::|∷)(?=[^:∶]{1,40}[:∶])/gu, () => ['as']],
  [/(?<!:)[:∶](?=[^:∶]{1,40}(?:::|∷))|(?<=(?:::|∷)[^:∶]{1,40})[:∶](?!:)/gu, () => ['is to']],
  [new RegExp(`[${MEANT}]`, 'g'), (found) => [MEANS[found]]], // 90˚ with a small ring too. The real degree sign is said.
  [/(?<=(?<![\p{L}:\\])\p{Lu}\s?)\\(?=\s?\p{Lu}(?!\p{L}))/gu, () => ['without']], // A \ B
];

/**
 * What stands in brackets before a raised sign: "(2x)²", "(-3)²", "(x + 3)²" and "(xy)²", but not a note as in "(1914–1918)²" or
 * "(in 1998)³"
 */
const RAISED = /^(?!\s*\d{2,4}\s?[-–]\s?\d{2,4}\s*$)(?:.*(?:[-−–+×÷*·⋅/⁰¹²³⁴-⁹]|\d\p{L})|[a-dxyz]{2}$)/u;
/** What asks for a product: "What is 3(4)?" and "1. 2(5)(3)", but not "1(2) What is iron?" or "Exodus 20(3)" */
const TOLD =
  /(?:^\s*\(?(?:\d{1,3}|[a-z])[.)]|\b(?:is|example|find|evaluate|simplify|multiply|calculate|expand):?)\s+[\d.()⁰¹²³⁴-⁹]*$/i;

/** "4 + 3", "3! - 2", "40° + 25°", "$5 + $3" and "★ + 5" */
const THING = String.raw`\p{L}\p{N}\uFFFC■-◿★☆⬤♡\p{Extended_Pictographic}`;
const ADDS = new RegExp(String.raw`[${THING})!%°˚º℃℉¢'’′″”"]\s*[-−–—+]\s*[${THING}(.√$£€]`, 'u');
/** A bracket, or the words that took its place. */
const BRACKET = new RegExp(`[()[\\]{}]|\\b(?:${Object.values(NAME).join('|')})\\b`, 'g');
const kindOf = (half: string) => (NAME[half] ?? half).split(' ')[1];
/**
 * Brackets without which the words say another sum: "2 × (4 + 3)" is heard as "2 times 4 plus 3". The same goes for "3(x + 2)",
 * "24 ÷ (4 × 2)", "5(3) =", "f(-3)", "(9/5)C",
 * "2 × [3 + (4 - 1)]" and "2 × (length + width)", but not for "(4 + 3) = 7", "(5 × 2) + 1", "f(x)", "v(m/s)", "A+ (97-100)",
 * "(page 4)" or "snacks (chips + dip) / drinks".
 */
function groupings(text: string): Lost[] {
  const flat = text.split(''); // with nothing in the pairs that are done, so that only the signs around them count
  const open: { left: string; from: number; start: number }[] = [];
  const all = Array.from(text.matchAll(BRACKET)).flatMap(({ 0: right, index: end }): Lost[] => {
    const to = end + right.length;
    if (/^(?:[([{]|left)/.test(right)) return (open.push({ left: right, from: end, start: to }), []);
    const { left = '', from = 0, start = 0 } = open.pop() ?? {};
    const inWords = !isMath(text.slice(start, end)); // no equation is needed then
    if (
      kindOf(left) !== kindOf(right) ||
      end - start > 60 ||
      (inWords && !/^[^,:;?!|"“”=<>\uFFFC]+$/.test(text.slice(start, end)))
    )
      return [];
    const inside = flat.slice(start, end).join('');
    const [before, after] = [text.slice(Math.max(0, from - 30), from), text.slice(to, to + 30)];
    (flat.fill(' ', from, to).splice(from, 1, '('), flat.splice(to - 1, 1, ')'));
    const each = [
      ...(NAME[left] ? [{ from, to: start, words: [NAME[left]] }] : []),
      ...(NAME[right] ? [{ from: end, to, words: [NAME[right]] }] : []),
    ];
    if (inWords) {
      const [isFormula, adds] = [text.includes('='), /\S\s[-−–—+]\s\S/.test(inside)];
      const times =
        /(?:[×÷*·⋅]|\sx)\s*$/.test(before) ||
        /^\s*(?:[×÷*·⋅]|x\s)/.test(after) ||
        (isFormula && (/(?:\s[-−–—]\s|\/\s?|\d)$/.test(before) || /^\s?\//.test(after)));
      const under = (/÷\s?$/.test(before) || (isFormula && /\/\s?$/.test(before))) && /\S\s[×÷*·⋅/x]\s\S/.test(inside); // "force ÷ (length × width)"
      return (adds && times) || under ? each : [];
    }
    const round = kindOf(left) === 'parenthesis';
    if (!round && /[|:;]|,(?!\d{3})/.test(inside)) return []; // "{x - 1, x + 1}"
    const factor =
      /(?:[\d)\]}²³]|(?<!\p{L})(?:\p{L}|sin|cos|tan|log|ln))$/u.test(before) && !LABEL.test(before.replace(/\d+$/, '')); // it touches what it is times
    const [low, high] = /^\s*(\d+)\s*[-–]\s*(\d+)\s*$/.exec(inside)?.slice(1).map(Number) ?? [];
    let matters =
      (/^[⁰¹²³⁴-⁹⁻ⁿ]/.test(after) && RAISED.test(inside)) ||
      (after[0] === '!' && (OF_SUM.test(text.slice(from, to)) || low > high));
    if (/^\s*[-−–]?\s?\d+(?:\.\d+)?[⁰¹²³⁴-⁹]*\s*$/.test(inside))
      // "5(3) =", "f(-3)", but not "2 [3]"
      matters ||=
        round &&
        !(/^\W?\p{L}?\d{1,3}$/u.test(text.slice(0, from).trim()) && /^\s+[\p{L}\d]/u.test(after)) && // the "2(1)" of "2(1) Find 5 + 7."
        (factor || after[0] === '(') &&
        (/[-−–]/.test(inside) ||
          ((/[\d)\]}⁰¹²³⁴-⁹]$|^$/.test(before.slice(-1)) || after[0] === '(') &&
            (/[=+×÷<>≤≥\uFFFC−]|\d\)?\s[-–]\s\(?\d/.test(text) ||
              (TOLD.test(before) && /^[⁰¹²³⁴-⁹]*(?:\([^()]*\))*[⁰¹²³⁴-⁹]*\s*(?:[?.,;]|$)/.test(after))))); // \uFFFC may be the equation that had the "+"
    else if (ADDS.test(inside))
      // "2 × (4 + 3)", "10 - (4 + 3)", "(x + 2)(x - 1)", "(3! + 2) × 4"
      matters ||=
        /^%/.test(after) ||
        /[×÷*·⋅/]\s*$|[\d)\]}]\s+x\s+$|[\d)\]}\uFFFC]\s?[-−–—+]\s*$/.test(before) ||
        factor ||
        /^\s*[×÷*·⋅]/.test(after) ||
        (!(low < high && !text.includes('=')) &&
          (/(?<!\p{Lu})[-−–—+]\s*$/u.test(before) ||
            /^(?:\s*[×÷*·⋅/]|\s+x\s+[\d([{]|[\p{L}\d([{])/u.test(after) ||
            (/\d\s$/.test(before) && /=/.test(after)) ||
            /\b(?:is|evaluate|simplify|find|calculate)\s\d+\s$/i.test(before)));
    else if (/[\d)]\s*[×÷*·⋅/]|[×÷*·⋅/]\s*[\d(]/.test(inside))
      // "24 ÷ (4 × 2)"
      matters ||=
        factor ||
        /[÷/]\s*$/.test(before) ||
        (/[×*·⋅]\s*$/.test(before) && !/[÷/]/.test(inside)) ||
        (/^\s*\d+\s?\/\s?\d+\s*$/.test(inside) && /^(?:\p{L}(?!\p{L}{2})|\s(?![aI]\b)\p{L}(?!\p{L})|\s?\()/u.test(after)); // "(9/5)C", "(1/2)bh"
    if (!matters) return [];
    return NAME[left] && NAME[right] && !NO_EQUATION.test(text.slice(start, end)) ? [{ from, to, words: [] }] : each;
  });
  return all.sort((a, b) => a.from - b.from || b.to - a.to); // the outer ones first
}

/** Shapes that a voice passes over, and what to call them. It does say □, ■, △, • and 🍎. */
const SHAPE: Record<string, string> = {
  '●': 'dot',
  '⬤': 'dot',
  '○': 'circle',
  '◯': 'circle',
  '★': 'star',
  '☆': 'white star',
  '▲': 'black triangle',
  '▼': 'black upside-down triangle',
  '▽': 'upside-down triangle',
  '◇': 'diamond',
  '◊': 'diamond',
  '♡': 'heart',
  '|': 'tally mark',
};
export const SHAPES = Object.keys(SHAPE).join('');
const ANY = new RegExp(
  `[\\^{}[\\]~·(!'’"”∆<>✕\\\\${MEANT}${SHAPES}∷⟌…]|::|\\.{3}|\\d\\s?\\)\\s?[$£€]?\\d|\\w[-–](?!\\w)|/\\s?[-–—]`,
); // most lines have none of them
const DRAWN = `[■-◿${SHAPES}]`; // also the shapes that are said, as in "▲ △ ▲ △"
/** Three of them side by side. */
export const ROW = new RegExp(`${DRAWN}(?:\\s?${DRAWN}){2}`);
/** "● How many cells?" and "● ____", but not "● ●● ●●●" */
const BULLET = new RegExp(`^\\s*[${SHAPES}]\\s*(?!${DRAWN})\\S`);
/** Shapes at the end of a line with nothing but room to write beside them */
const LAST = `[\\s\uFFFC]*[${SHAPES}][\\s${SHAPES}\uFFFC]*$`;
const [ONLY_SHAPES, AFTER_WORDS] = [new RegExp(`^${LAST}`), new RegExp(`[?:]${LAST}`)];
/** "●●●" and "● ● ●", but "●●● ●●" are two, and "● ●● ●●●" three. */
const SAME = new RegExp(`([${SHAPES}])(?:\\1+|(?: \\1(?![${SHAPES}]))+)?`, 'gu');
const DOTS = SHAPES.replace('|', '');
/** What is read in one go: "● ●● ●●●" and "|||| ||", but "●● | ●●●" are two rows with a line between them. */
const SIDE_BY_SIDE = new RegExp(`\\|(?:\\s*\\|)*|[${DOTS}](?:\\s*[${DOTS}])*`, 'gu');
const IN_SUM = new RegExp(`[${SHAPES}]\\s?[-−–—+=×÷<>]|[-−–—+=×÷<>]\\s?[${SHAPES}]`, 'u');
/** The words of a line that make the row of dots beside it something to count. Tally marks are nothing else. */
export const COUNTS =
  /\b(?:how many|count|counting|tally|numbers?|more|fewer|less|bigger|larger|greater|smaller|compare|equal|add|total|altogether|in all|fraction|pattern|next)\b|[<>]|\|{3}/i;

/** The words of a line without its number and the names of shapes: nothing of "3. ●● ____ dots". */
export const besideShapes = (text: string) =>
  text.replace(
    /^\s*\(?(?:\d{1,3}|\p{L})[.)]\s|\b(?:dots?|circles?|stars?|triangles?|diamonds?|hearts?|shapes|tally marks?)\b/giu,
    '',
  );

/** Such a row in words, as the teacher gets it: "3 dots" and "dot dot dot". The one next to it still has to be said. */
const SAID_ROW =
  /\b(?:\d+ (?:white |black )?(?:upside-down )?(?:dot|circle|star|triangle|diamond|heart|tally mark)s?|(dot|circle|star|triangle|diamond|heart|tally mark) (?:white |black )?(?:upside-down )?\1)\b/;

/**
 * Shapes to count or to work with: "How many? ● ● ● ● ●", "●●● + ●● =" and "★ + 5 = 12", but not "★★★ Bonus ★★★", "○ 6 ○ 8" or "●
 * How many cells?"
 */
function shapes(text: string): Lost[] {
  const [rest, isRow] = [besideShapes(text), ROW.test(text)];
  const hasRow = isRow || SAID_ROW.test(text);
  const inSum = IN_SUM.test(text) && MATH.test(text);
  const alone = hasRow ? !/\p{L}{2}/u.test(rest) : ONLY_SHAPES.test(rest);
  const beside = alone && hasRow && text.includes('\uFFFC'); // a row next to a place to write is there to work with, whatever the words above it say
  const asked = COUNTS.test(text) && (hasRow || AFTER_WORDS.test(text));
  if (!inSum && !alone && !asked) return [];
  const tally = text.includes('||') || /^[\s|\uFFFC]*$/.test(rest); // "x = 2 | x = 5" has none
  const all = Array.from(text.matchAll(SIDE_BY_SIDE), ({ 0: found, index: from }) => ({
    from,
    to: from + found.length,
    rows: Array.from(found.matchAll(SAME), ({ 0: row, 1: shape }) => ({
      name: SHAPE[shape],
      count: row.replaceAll(' ', '').length,
    })),
  }));
  if (!inSum && BULLET.test(text)) all.shift();
  const several = all.some(({ rows }) => rows.some(({ count }) => count > 1));
  return all.flatMap(({ from, to, rows }) => {
    if (text[from] === '|' && (!tally || /[\p{L}\d]/u.test(text.slice(from - 1, from) + text.slice(to, to + 1)))) return []; // "||x| - 5|" has none either
    if (to === from + 1 && !inSum && !isRow && /[○◯☆♡◇◊▽]/.test(text[from])) return []; // a circle to tick
    const names = rows.map(({ name, count }) => Array(count).fill(name).join(' '));
    const words = several
      ? [rows.map(({ name, count }) => `${count} ${name}${count > 1 ? 's' : ''}`).join(', '), names.join(', ')]
      : [names.join(' ')];
    return [{ from, to, words, ...(alone && !inSum && !beside && { alone }) }];
  });
}

/**
 * What no equation reaches over or has a sign for: a blank, a shape, degrees Celsius, feet and inches. The brackets around it are
 * put in words.
 */
const NO_EQUATION = new RegExp(`[\\uFFFC${DOTS}${MEANT}]|\\p{N}\\s?['’"”′″]`, 'u');

/**
 * "4)128", the way long division is typed: under "Divide.", behind the number of its question, or several in a row. "7 ) 84" is
 * never anything else. Not "4) 128 is even", "4)128 + 5 =" or "1)45   2)60".
 */
function divisions(text: string, asked: boolean): Lost[] {
  const all = Array.from(
    text.matchAll(
      /(?<![\p{L}\p{N}.,)(])(\d{1,3}(?:\.\d+)?)(?:(\s?)\)\2|\s?⟌\s?)([$£€]?\d[\d,]*(?:\.\d+)?)(?![\p{L}\d%°²³]|[.,:/)]\d|\s?[-−–—+×÷=*·<>/^]|\s+(?!\p{L}[.)])\p{L})/gu,
    ),
  );
  const inOrder = all.every(({ 1: by }, i) => !i || +by === +all[i - 1][1] + 1); // the numbers of questions
  return all.flatMap(({ 0: found, 1: by, 2: space, 3: what, index: from }) =>
    asked ||
    space ||
    found.includes('⟌') ||
    /(?:^|\s)\(?(?:\d{1,3}|\p{L})[.)]\s*$/u.test(text.slice(Math.max(0, from - 9), from)) ||
    (all.length > 1 && !inOrder)
      ? [{ from, to: from + found.length, words: [`${what} ÷ ${by}`], sure: 'division' as const }]
      : [],
  );
}

/** "What is the charge of Na+ and Cl-?", but not "an A+ and a B-" */
const ION =
  /(?<![\p{L}\d])(?![A-F]\+)(?:\p{Lu}\p{Ll}?\d*){1,6}(?:\s\d)?\+(?=[\s.,;:)?]|$)|\b(?:ions?|anions?|cations?|charges?|electrons?|ionic)\b/u;
const ION_MINUS = /(?<=(?<![\p{L}\d])(?:(?:\p{Lu}\p{Ll}?\d*){1,6}(?:\s\d)?|e))[-–](?=[\s.,;:)?\uFFFC]|$)/gu;

/** Every sign in a line that is lost on somebody who listens, from left to right. The dashes come on top, from `lostDashes`. */
export function lostSigns(text: string, about?: About): Lost[] {
  const out: Lost[] = [];
  if (!ANY.test(text) && !(text.includes('=') && /\s[-–—]\s/.test(text))) return out;
  const quotes = new Set(closing(text));
  const taken = new Uint8Array(text.length);
  const add = (one: Lost) => {
    if (!taken.subarray(one.from, one.to).includes(1)) (taken.fill(1, one.from, one.to), out.push(one));
  };
  const groups = groupings(text);
  for (const one of groups) if (text[one.from] !== '(' || !one.words.length) add(one); // "3 × [4 + 6]" is no interval, "{2 + 3} × 4" no set, and the equation of "(3! + 2) × 4" has the "!" too
  divisions(text, about === 'division').forEach(add);
  if (ION.test(text))
    for (const { index: from } of text.matchAll(ION_MINUS)) add({ from, to: from + 1, words: ['minus'], minus: true });
  const sure = ANALOGY.test(text) && { sure: 'analogy' as const };
  for (const [sign, meaning] of RULES) {
    for (const { 0: found, index: from } of text.matchAll(sign)) {
      const to = from + found.length;
      const words = meaning(found, text.slice(Math.max(0, from - 200), from), text.slice(to, to + 200), quotes.has(from));
      if (words) add({ from, to, words, ...(/^(?:as|is to)$/.test(words[0]) && sure) });
    }
  }
  for (const one of [...groups, ...shapes(text)]) add(one);
  return out.sort((a, b) => a.from - b.from);
}

/** What an analogy compares: "puppy", "ice cream", "T-shirt", "2.5", "?" or a blank. */
const TERM = String.raw`(?:(?:[\p{L}\p{N}'’]|[ -](?=[\p{L}\p{N}])|[.,](?=\d)){1,40}|\?|\uFFFC)`;
/** Nothing but an analogy, maybe with a number: "1. puppy : dog :: kitten : ____", but not "Due: Monday :: Period: 3" */
const ANALOGY = new RegExp(
  String.raw`^\s*(?:\(?\w{1,2}[.)]\s*)?${TERM}(\s?)[:∶]\1(?!\s)${TERM}\s?(?:::|∷)\s?${TERM}(?:\1[:∶]\1|\s?[:∶]\s?(?=\uFFFC|\?|$))${TERM}?[.\s]*$`,
  'u',
);

/** Words that tell what a colon between two numbers means. */
export const RATIO = /\b(?:ratios?|proportion(?:s|al)?|scales?|odds|simplify|simplest form|lowest terms)\b/i;
export const DIVIDE = /\b(?:divi(?:de|ding|sions?|sors?|dends?)|quotients?)\b/i;
export const CLOCK = /\b(?:time|(?:the|these|each|start|end|bus|train) times|clocks?|o['’]clock)\b/i;
const SCORE = /\b(?:scores?|scored|won|wins?|lost|beat|tied?|led|games?)\b/i;
/** "Flour : sugar = 3 : 1" and "3:4 = x:12", but not "Given: x = 5  Find: y" */
const EQUAL = /^[^:∶=]{1,40}?(\s?)[:∶]\1(?!\s)[^:∶=]{1,40}=[^:∶=]{1,40}?(\s?)[:∶](?:\2(?!\s)[^:∶=]|\s*(?:\uFFFC|$))/u;
/** "a) boys : girls" and nothing else. */
const ONLY_TWO = new RegExp(String.raw`^\s*(?:\(?\w{1,2}[.)]\s*)?${TERM}(\s?):\1(?!\s)${TERM}[.\s\uFFFC]*$`, 'u');
/**
 * What stands on the sides of a ratio: "12", "$2.50", "1/2", "3x^2", "5 cm", "2 cups", "AB", "∠A", "H2O", "?", a blank or an
 * equation.
 */
const SIDE = String.raw`(?:[$£€√]?(?:\d+(?:[.,]\d+)*|\.\d+)(?:/\d+)?%?(?:[\p{Ll}\d^²³]{1,12}\.?|\s\p{Ll}{2,12}\.?|["”″'’′])?|[∠△∆]?(?:\p{Lu}\p{Ll}?\d*){1,6}|\p{L}[\d^²³]{0,4}|\?|\uFFFC|${EQUATION}+)`;
const CHAIN = new RegExp(
  String.raw`(?:(?<![\p{L}\p{N}.,/:∶])${SIDE}|[)\]])(?:\s?[:∶](?!:)\s?(?:${SIDE}(?![\p{L}\p{N}])|[([]))+`,
  'gu',
);
/** How a question starts, as in "Is 3:4 the same as 6:8?". Another name in front of "3:4" is a book. */
const OPENING =
  /(?:^|[.?!)]\s)\s*(?:Are|Change|Compare|Convert|Divide|Do|Does|Draw|Express|Find|Give|Graph|If|Is|Let|Make|Mix|Reduce|Share|Show|Solve|Split|The|Use|What|Which|Write)\s$/;
/**
 * The colons of ratios. In "the ratio 12:16", "3:4 = x:12" and "3 : 4" they can be nothing else. "Mix the paint 2:1", "3 cats : 4
 * dogs" and "the ratio of boys : girls" are for the teacher.
 * Not "at 8:15", "1 : 5 + 3 =", "John 3:16", "x[1:3]", "Final score 3 : 2" or "1:1 with a partner". `about`: what the words above
 * are about.
 */
export function lostColons(text: string, about?: About): Lost[] {
  if (!text.includes(':')) return [];
  const [equal, told] = [EQUAL.test(text), RATIO.test(text)];
  const quiet = about === 'clocks' || CLOCK.test(text) || SCORE.test(text);
  const numbers = Array.from(text.matchAll(CHAIN)).flatMap(({ 0: found, index }) => {
    const chain = /\d\s\p{Ll}[^:∶]*[:∶]/u.test(found) ? found : found.replace(/(?<=\d)\s\p{Ll}+\.?$/u, ''); // "1 cm : 5 km", but only "2:3" of "2:3 or 5:8"
    const [before, after] = [
      text.slice(Math.max(0, index - 80), index),
      text.slice(index + chain.length, index + chain.length + 80),
    ];
    const [sides, gaps] = [chain.split(/\s?[:∶]\s?/), Array.from(chain.matchAll(/(\s?)[:∶](\s?)/g))];
    const only = (side: RegExp) => sides.every((one) => side.test(one));
    const [even, spaced] = [gaps.every(([, left, right]) => !left === !right), gaps.every(([, left, right]) => left && right)];
    const time = sides.length < 4 && +sides[0] < 25 && sides.slice(1).every((side) => /^[0-5]\d(?:\s?[ap]\.?m\.?)?$/.test(side));
    if (
      /\[$/.test(before) ||
      (time &&
        (/\b(?:at|by|until|till|from|before|after|time)\s*$/i.test(before) ||
          /m\.?$/.test(sides.at(-1)!) ||
          /^\s?[ap]\.?m\b/i.test(after)))
    )
      return [];
    const label =
      LABEL.test(before) ||
      (!equal &&
        spaced &&
        sides.length === 2 &&
        /^\s*\(?$/.test(before) &&
        new RegExp(`\\p{L}|[-−–—+×÷*${EQUATION}]`, 'u').test(after));
    const verse = /^[-–]\d/.test(after) || (/\p{Lu}\p{L}+\.?\s$/u.test(before) && !OPENING.test(before));
    const areNumbers = only(/^(?:[$£€√]?[\d.,/]+%?|\?|\uFFFC)$/) && /\d/.test(chain);
    const sure =
      !label &&
      even &&
      (told || equal || (about === 'ratios' && (!time || !/\p{L}{2}/u.test(text))) || (spaced && areNumbers && !quiet));
    const maybe =
      !label && !quiet && (told || spaced ? only(/^\W?\d/) : areNumbers && !time && even && chain !== '1:1' && !verse);
    return sure || maybe
      ? gaps
          .filter(([gap]) => gap.includes(':'))
          .map((gap): Lost => {
            const from = index + gap.index + gap[0].indexOf(':');
            return { from, to: from + 1, words: ['to'], ...(sure && { ratio: true }) };
          })
      : [];
  });
  if (!told && !equal && !(about === 'ratios' && ONLY_TWO.test(text))) return numbers;
  const words = Array.from(
    text.matchAll(
      equal ? /(?<=(\p{L}{2,})(\s?)):(?!:)(?=\2(?:\p{L}{2}|\uFFFC))/gu : /(?<=(\p{L}{2,})(\s?)):(?!:)(?=\2\p{L}{2})/gu,
    ),
  );
  return [
    ...numbers,
    ...words.flatMap(({ index, 1: word }) =>
      RATIO.test(word) || numbers.some(({ from }) => from === index) ? [] : [{ from: index, to: index + 1, words: ['to'] }],
    ),
  ];
}

/** What a number is worth: "1,200", "3/4", "1½". */
const number = (text = '') =>
  text
    .replaceAll(',', '')
    .replace(/[¼-¾⅐-⅞]/, (part) => ` ${part.normalize('NFKD')}`)
    .trim()
    .split(' ')
    .reduce(
      (sum, part) =>
        sum +
        part
          .split(/[/⁄]/)
          .map(Number)
          .reduce((top, under) => top / under),
      0,
    );
const AMOUNT = String.raw`[$£€]?((?:\d|\.(?=\d))[\d.,]*(?:/\d+|[¼-¾⅐-⅞])?|[¼-¾⅐-⅞])[⁰¹²³⁴-⁹⁻₀-₉¢]*`; // also 3², x₁, .5 and 50¢
/**
 * Two numbers with a dash between them, maybe with one more thing and a "=": "12 – 5", "A = 90 - 100", "8 tens - 5 tens = ____"
 */
const PAIR = new RegExp(
  String.raw`^(?:([^=]+?)\s?=\s?)?${AMOUNT}\s?(?:%|\p{L}{2,})?\s?[-–—]\s?${AMOUNT}\s?(?:%|\p{L}{2,})?(?:\s?=\s?(.*))?$`,
  'u',
);
const VERB = /\b(?:find|solve|subtract|calculate|compute|evaluate|simplify|factor|expand):?\s*$/i;
/** What stands in front of something to work out: nothing, "3.", "What is" */
const TASK = /(?:^|[.)?!]|\b(?:is|example):?)\s*$/i;

/** What comes in runs: "pages 3-5", "Sets: 3-4" */
const COUNTED =
  /\b(?:ages|chapters|days|exercises?|grades|hours|lessons|lines|pages?|pp?\.|periods|problems|questions|reps:?|rows|sets:?|steps|verses|weeks|years)\s*$/i;
/**
 * Whether the dashes in a piece of math can only be a minus, because it has a "=" or another sign of a sum, or because it is
 * asked for.
 */
function isSum(math: string, before: string, after: string, asked: boolean): boolean {
  const [, name = '', low, high, result = ''] = PAIR.exec(math) ?? [];
  // "A = 90 - 100" and "90 - 100 = A" are grades. "3 - 5 = 2 points" and "Ages 3 - 5 = ____" are ranges, but "3 - 5 = ____" is
  // none.
  if (/^\p{Lu}[-–+]?$|\d(?:\s\p{L}+|\p{L}{2,})$/u.test(name) || /^\p{Lu}/u.test(result)) return false;
  if (
    number(low) < number(high) &&
    ((!asked && !name) || /^\d/.test(name) || /^[^-−–\uFFFC]/.test(result) || /^\s*\p{L}{3}/u.test(after))
  )
    return false;
  // "pages 3-5 + 7-9", "Sets: 3-4 × 8-10", "10-15 min + 5 min", "A (90-100) = 4" and "1914-1918 =" go from the smaller number to
  // the larger one
  const [, open, from, to, unit] = /(?:^\s*|(\())(\d+)\s?[-–—]\s?(\d+)(?![\d.,/])(\s?\p{L}{2}|%?\)\s?=\s?\d)?/u.exec(math) ?? [];
  if (+from < +to && (unit || (!open && COUNTED.test(before)) || /^(?:1\d|20)\d\d (?:1\d|20)\d\d$/.test(`${from} ${to}`)))
    return false;
  if (/[×÷⋅<>≤≥≠≈±√]|[+*=]\s?[-−–—$£€]*\s?[\p{L}\p{N}(|.√∞?■-◿★☆⬤♡\p{Extended_Pictographic}\uFFFC]/u.test(math)) return true;
  if (/=$/.test(math)) return !/^\s*\p{L}(?![.)])/u.test(after); // not "0 - 2 = low", but "b)" is the next question
  // "9 - 4 ____", "What is 9 - 4?", "Subtract: 9 - 4" and "b) 7y - y", but not "pages 5 - 7 ____", "5a - 5c" or a lone "21 - 14",
  // which may be a score
  const [, sum = '', end] = /^([^\uFFFC]*[\p{L}\p{N})])\s*(\?|(?::|is|equals)?\s*\uFFFC|[.,;]?\s*$)/u.exec(math + after) ?? [];
  const [, , a, b] = PAIR.exec(sum) ?? [];
  if (!asked || !/[-–—]/.test(sum)) return false;
  return a
    ? number(a) > number(b) && (/[?\uFFFC]/.test(end) || VERB.test(before))
    : VERB.test(before) ||
        (/\d\p{Ll}(?!\p{L})|\)\s?[-–—]|[-–—]\s?\(/u.test(sum) && !/\p{L}{3}|^(\d+)[a-h]\s?[-–—]\s?\1[a-h]$/u.test(sum));
}

/** What a listener understands without the dash: years, times, a telephone number, and "3-d". */
const HARMLESS: [left: RegExp, right: RegExp][] = [
  [/:\d\d\s?$|\d\s?[ap]\.?m\.?\s?$/i, /^/],
  [/(?<!\d)\d{3}$/, /^\d{4}(?!\d)/],
  [/\(\d{3}\)\s?\d{3}\s?$/, /^/],
  [/(?<!\d)[23]$/, /^d(?!\p{L})/u],
];
/** "1914 - 1918" and "1861–65", but not "2000 - 1250" or "1. 1500 - 75" */
function isYears(left: string, right: string, before: string): boolean {
  const [, from, gap] = /(?<!\d)((?:1\d|20)\d\d)s?(\s?)$/.exec(left) ?? [];
  const [, to] = /^\s?((?:1\d|20)\d\d|\d\d)(?!\d)/.exec(right) ?? [];
  return !!from && !!to && (to.length > 2 ? to > from : !gap || (to > from.slice(2) && !TASK.test(before)));
}
/**
 * Where a dash beside a sum is only a pause between two pieces of the line: "3 + 4 = 7 – T or F?", "3 × 4 = ____ – 5 pts", "F =
 * ma – a law of motion", but not "5 - a if a = 3" or "12 - a apples".
 */
const ASIDE: [left: RegExp, right: RegExp][] = [
  [/(?<!\p{L})T(?:\s?(?:or|\/)\s?|\s+)F\s?$/u, /^/],
  [/[\uFFFC=?]\s?$/, /^\s?\d+\s?(?:points?|pts?\.?|marks?)\s*$/],
  [
    /^/,
    /^\s?(?:T\s?(?:or|\/)\s?F\b|a\s(?!(?:if|and|or|when|for|where|then|from|with|plus|minus|times|divided|over|equal|cm|mm|km|ft|kg)\b)\p{L}{2,}(?<![^sui]s)(?!\p{L})|I\s\p{L}{2}|(?:an|is|it|so|we|he|in|no)\s\p{L})/u,
  ],
];
const UNIT = String.raw`(?:\s?%|\s?°\s?[CF]?|(?:\s\p{L}{1,2}|\p{L}{2})(?:[²³]|\.)?)?`;
const [LOW, HIGH] = [
  new RegExp(String.raw`(?<![\p{L}\d:/.,]|[\p{L}\d][-–—])${AMOUNT}${UNIT}\s?$`, 'u'),
  new RegExp(String.raw`^\s?[-−–—]?${AMOUNT}(?!\d*(?:st|nd|rd|th)\b)${UNIT}(?![\p{L}\d:/])`, 'u'),
];

/**
 * What a dash may mean between two things where no other sign tells, the likeliest first: "12 – 5 apples", "pages 5 - 7", "Factor
 * x - 3." Nothing where nobody misses it.
 */
function between(left: string, sign: string, right: string, before: string): string[] | undefined {
  if (sign === '-' && /\d$/.test(left) && /^\s?\d/.test(right)) return; // a voice says "5 dash 7"
  if (isYears(left, right, before) || HARMLESS.some(([before, after]) => before.test(left) && after.test(right))) return;
  const asks = /\b(?:what(?:['’]s| is)|find|evaluate|simplify):?\s*$/i.test(before);
  if (!asks && /(?<!\d)\d$/.test(left) && /^[a-e](?!\p{L})/u.test(right)) return; // "Do 1-a and 2-b", but not "If c = 3, what is 9-c?"
  const [low, high] = [LOW.exec(left)?.[1], HIGH.exec(right)?.[1]];
  if (low && high)
    return number(low) < number(high) && !VERB.test(before) && !/(?:^|\s)[-−–—]\S+\s?$/.test(left) && !/^\s?[-−–—]/.test(right)
      ? ['to', 'minus']
      : ['minus', 'to'];
  const [one, other] = [/(?<![\p{L}\d])\p{L}(?=\s?$)/u.exec(left)?.[0], /^\s?\p{L}(?!\p{L})/u.exec(right)?.[0]];
  // "parts a-d", "Questions A-D", "A - D" and "x - y", but not "the A-B honor roll" or "the x–y plane"
  if (one && other)
    return /a\s?$|A\s$/.test(left) || (one === 'A' && /s\s$/.test(before))
      ? ['to', 'minus']
      : /\p{Ll}\s$/u.test(left)
        ? ['minus', 'to']
        : undefined;
  const isTerm = [
    low || /(?<![\p{L}\d])[\d.]*\p{Ll}[⁰¹²³⁴-⁹₀-₉]*\s?$|[\])]\s?$/u.test(left),
    high || /^\s?(?:[\d.]*\p{Ll}[⁰¹²³⁴-⁹₀-₉]*(?!\p{L})|[([])/u.test(right),
  ];
  if (!isTerm.every(Boolean))
    return asks &&
      (low || /^(?!it\b)[\d.]*\p{L}{1,2}\s$/u.test(left)) &&
      (high || /^\s[\d.]*\p{L}{1,2}(?=\s?(?:[?.,=\uFFFC]|if\b|when\b|$))/u.test(right))
      ? ['minus', 'to']
      : undefined; // "What is F - 32?", but not "What is it - a bird?"
  return /(?<![\p{L}\d])\d+\p{Ll}\s?$/u.test(left) && /^\s?\d/.test(right) ? ['minus', 'to'] : ['minus']; // "Do 5a - 5c.", "2x - 3x a week"
}

/**
 * The dashes in a piece of math that a voice passes over. They can only be a minus in "8 - 3 = 5", "7 - ____ = 3" and "–5 + 3 =".
 * Where they may be something else,
 * the teacher is asked. "Lesson 4–1", "1 – 2 – 3 – 4", "Part A – 5 points" and "- 2 -" lose nothing.
 */
export function lostDashes(line: string, start: number, end: number): Lost[] {
  const math = line.slice(start, end);
  if (math.length < 2) return []; // a dash on its own, as in "- - - -"
  const before = line.slice(Math.max(0, start - 40), start);
  const asked = TASK.test(before) || VERB.test(before);
  const sure = isSum(math, before, line.slice(end, end + 12), asked);
  const numbers = math
    .replace(/[-–—\s]+$/, '')
    .split(/\s?[-–—]\s?/)
    .map(number);
  const [told, after] = [/\b(?:is|example):?\s*$/i.test(before) || VERB.test(before), line.slice(end)];
  // "20 - 18 - 16 - ____" and "3 – 2 – 1 Exit Ticket" count down, and "c – a – t" spells a word.
  const isPattern =
    !told &&
    (math.includes('\uFFFC') || /^\s*\p{L}{2}/u.test(after)) &&
    numbers.filter((n) => !isNaN(n)).length > 2 &&
    numbers.every((n, k) => isNaN(n) || n === numbers[0] + k * (numbers[1] - numbers[0]));
  const isSpelt = !told && /^\p{L}(?:\s?[-–—]\s?\p{L}){2,}$/u.test(math);
  // A later number is larger than the first one, as in a date or "2 - 4 - 6", so nothing is taken away. But "What is 3 - 4 - 5?"
  // is a sum.
  const goesUp =
    numbers.length > 2 &&
    !!numbers[0] &&
    numbers.some((n) => n > numbers[0]) &&
    !(
      asked &&
      before.trim() &&
      !/(?<!\d)(?:1\d|20)\d\d$/.test(math) &&
      /\d\s[-–—]\s[-−–—]?\d/.test(math) &&
      (numbers.some((n, k) => n !== k + 1) || /\bis:?\s*$/i.test(before))
    );
  if (/^[-–—]\s.*[-–—]$/.test(math) || (!sure && (LABEL.test(before) || isPattern || isSpelt || goesUp))) return [];
  // Nothing stands before it but the number of the question or the sums beside it, also after a line break.
  const isRow =
    (start < 40 || before.includes('\n')) &&
    /(?:^|\n)[^\S\n]*(?:\(?(?:\p{L}|\d{1,3})[.):]\)?\s*)?(?:[-–—+]\s?[$£€]?[\d.,]+(?:\t|[^\S\n]{2})\s*)*$/u.test(before);
  return Array.from(math.matchAll(/[-–—]/g)).flatMap(({ 0: sign, index }): Lost[] => {
    const at = start + index;
    if (
      ASIDE.some(([one, other]) => one.test(line.slice(Math.max(0, at - 20), at)) && other.test(line.slice(at + 1, at + 40))) ||
      (LABEL.test(before) && /^(?:\d{1,3}|\p{L})\s?$/u.test(math.slice(0, index)) && /[+×÷*·⋅/√–—-]/.test(math.slice(index + 1)))
    )
      return [];
    const [left, right] = [line.slice(Math.max(start, at - 20), at), line.slice(at + 1, Math.min(end, at + 21))];
    if (!/^\s?[-−–—+$£€√∠(|[]*\s?[\p{L}\p{N}.∞?■-◿★☆⬤♡\p{Extended_Pictographic}\uFFFC]/u.test(right)) return [];
    const lost = (words: string[] | undefined, minus = false): Lost[] =>
      words ? [{ from: at, to: at + 1, words, ...(minus && { minus }) }] : [];
    if (/(?:^|[-−–—+=×÷*·⋅/<>≤≥≠±([{|√,])\s?$/.test(left)) {
      if (!index && /^\s/.test(right))
        return isRow &&
          (MATH.test(math) || /^\s[$£€]?[\d.,]+(?:\s+[-–—+]\s?[$£€]?[\d.,]+)*[^\S\n]*(?:\n|$)/.test(line.slice(at + 1)))
          ? lost(['minus'])
          : []; // "- 5 + 3 =", "- 19" and "- 17  - 28  - 36" may be lines with a bullet, and "- 5 apples" is one
      return sure ||
        /[-–—]/.test(math.slice(index + 1)) ||
        /^[$£€]?[.\d]/.test(right) ||
        ((asked || /^[bckmpqxz]/.test(line.slice(at + 1))) && /^(?!a\s|[sd])\p{Ll}(?!\p{L})/u.test(line.slice(at + 1, at + 3)))
        ? lost(['minus'], sure)
        : []; // "–5 degrees" and "What is -x?", but not "add -s" or "-a pencil"
    }
    if (!sure) return lost(between(left, sign, right, before));
    return lost(['minus'], !/(?<!\p{L})\p{Lu}\p{Ll}?-\d|\p{L}{2}-\p{L}/u.test(`${left.slice(-3)}${sign}${right[0]}`)); // "C-14 = ____" may be carbon, and "co-op" is a word
  });
}

/** The same line with those signs in words. `meaning` picks one where a sign has several. */
export function inWords(text: string, lost: Lost[], meaning = 0): string {
  const gap = (before: string, after: string) => (/[^\s([{"“'‘]$/.test(before) && /^[^\s.,;:?!)\]}"”'’]/.test(after) ? ' ' : '');
  const out: string[] = []; // looking at the end of a growing string copies all of it
  let [last, at] = ['', 0];
  for (const { from, to, words } of lost) {
    const said = words[meaning] ?? words[0];
    const space = gap(said, text.slice(to));
    out.push(text.slice(at, from), gap(at < from ? text[from - 1] : last, said), said, space);
    [last, at] = [space || said, to];
  }
  return out.join('') + text.slice(at);
}
