// Which lines are open questions with no space to answer, so the student page can add a box.
// These are rules of thumb: the teacher can change every one with the 'answer-space' fix.
import { CLOCK, DIVIDE, RATIO } from './signs.ts';
import { flatText, ONLY_TICKS, textBlocks, TICKS } from './text.ts';
import { columnsAt } from './spaced.ts';
import type { Block, Letters, Part, Picture, Problem, TableBlock, TextBlock } from './types.ts';

const ORDERS =
  'explain|describe|define|list|name|state|give|calculate|compute|find|solve|evaluate|simplify|expand|factor(?:i[sz]e)?|prove|show|compare|contrast|discuss|predict|justify|identify|write|type(?!\\s+\\d)|translate|summari[sz]e|suggest|outline|estimate|convert|work out|balance|conjugate|determine|draw|sketch|graph|plot|label|differentiate|integrate|round|answer|correct|choose|circle|select|underline|match|rewrite|analy[sz]e|say|tell|put(?=\\b.{0,80}\\bin\\b.{0,20}\\border\\b)';
/** At the start, also after a number such as "2)", or of a later sentence. */
const starts = (verbs: string) =>
  new RegExp(
    `(?:^(?:\\(?\\w{1,4}\\)\\s+)?|[.?!:;]\\s+|,\\s+(?:briefly\\s+)?)(?:(?:please|now|then|next|briefly)\\s+)?(?:${verbs})(?:\\s+(?!of\\b)\\S|:|[.!]?$)`,
    'i',
  );
const ORDER = starts(ORDERS);
const STARTS = starts(`${ORDERS}|what|why|how|which|who|whose|when|where`);
const LATER = new RegExp(`\\b(?:and|to|then)\\s+(?:${ORDERS})\\b`, 'i');
const TELL = 'write|explain|describe|draw|list';
const THEN_WRITE = new RegExp(`\\b(?:and|then)\\s+(?:${TELL})\\b`, 'i');
/** "Explain why it floods." or "Draw a cell.", but not "Match." or "Conjugate the verb." */
const TELLS = starts(TELL);
/**
 * "Summarize the text.", "Compare cats and dogs." and "Name three rivers." want an answer of their own, but "Compare the
 * fractions." and "Give an example." are for a list.
 */
const OWN = starts(
  'summari[sz]e|retell|paraphrase|discuss|predict|analy[sz]e|create|design|outline|tell (?:what|how|why|about)|(?:compare|contrast)\\b(?!.*\\b(?:numbers|fractions|decimals)\\b).{2,60}\\b(?:and|with|to)|(?:name|give|state|identify|provide|think of) (?:an?|one|two|three|four|five|\\d)(?! (?:\\w+ )?(?:examples?|reasons?)\\W*$)|(?:write|draw) an? (?:\\w+ ){0,2}(?:paragraph|letter|story|summary(?: of)?|poem|report|essay|picture of)',
);
const HINT =
  /\?\s+(?:use|refer|look|think|remember|hint|be|see|check|support|include|cite|pick|try|make sure|do not|don['’]t)\b[^?]*$/i; // "What do you notice? Use the graph."
/** The "?" of "5 + ? = 12", "3 km = ? m" and "2, ?, 6": a number to find. Not the one of "Why? - because". */
const UNKNOWN = /(?<![^\s=+×÷*·⋅/(−–—-])\?(?=\s*[=+×÷*·⋅/)−–—-]\s*(?:[\d(\uFFFC]|\p{L}(?!\p{L})))|=\s*\?\s*\S|\d\s*,\s*\?\s*,/u;
const LONG =
  /\b(?:explain|describe|why|discuss|justify|compare|contrast|(?:an?|one|two|three|\d)(?: [\w-]+){0,2} paragraphs?|(?:an?|your)(?: [\w-]+){0,2} (?:letter (?:to|from)|story|poem|essay|speech|e-?mail|report|article|entry|postcard)|paragraph form|(?<!\b(?:the|these|each|following) )sentences|reasons|in your own words)\b|\bshow (?:all )?(?:your|all) (?:work|working|steps|reasoning)\b/i;
// Steps to carry out, not questions to answer in writing.
export const DO =
  /^(?:copy|read|put(?!\b.{0,80}\bin\b.{0,20}\border\b)|place|add|turn|open|close|cut|light|measure|fill|pour|wait|use|look|listen|watch|take|make|place|remove|stir|heat|repeat|record|complete|colou?r|glue|stick|fold|connect|check|bring|remember|do not|don['’]t|never|always|wear|wash|collect|set up|study|refer|work with|go|start|press|click)\b/i;
/** "Show your work." and "Write your answer in the space below." ask nothing, but the room under them is for writing. */
const SHOWS_WORK = /^(?:show|write|type|put) (?:all )?your (?:work|working|steps|answers?)\b/i;
export const HOUSEKEEPING =
  /^(?:name\b\W*(?:date|class|period|$)|(?:write|type|put|print) (?:your (?:full )?(?:name|initials|class|date|answers?|work|working)|in|on|neatly)\b|show (?:all )?(?:your|all) (?:work|working|steps)\W*$|find a (?:partner|quiet)|list of\b|(?:learning|lesson) (?:goal|objective|target|intention)|objectives?\b|success criteria|(?:i|we) (?:can|will)\b)/i;
// A line for the teacher or the student to fill in, which answers none of the questions above it.
export const FORM_LINE =
  /^(?:(?:total|final|your|students?(?:['’]s)?)\s+)?(?:score|total|marks?|grade|points?|signed|signature|parents?|teacher|name(?!\s+\p{L})|date|class)\b/iu;
/** Nothing but the words of such a line: "Name: ____  Date: ____" or "Total points". "Grade 5 Math Review" says more. */
export const FORM_WORDS =
  /^(?:\W*\b(?:first|last|full|final|total|your|students?|parents?|teachers?|names?|dates?|class|period|per|pd|hour|block|scores?|grades?|marks?|points?|signed|signatures?|and|out|of|\d+)\b(?:['’]s\b)?)+\W*$/i;
/**
 * What else stands beside the name: "Name: ____ Room: ____". These are not in the list above, because "Section 2" on its own is a
 * heading.
 */
const BESIDE_NAME = /\b(?:room|homeroom|section|subject|table|group|members?|partners?|id|due|school)\b/gi;
/** "Name: ____  Date: ____" or "Total points", but not "Grade 5 Math Review" or "5 + 7 = ____" */
const isForm = (b: TextBlock) => FORM_LINE.test(words(b)) && FORM_WORDS.test(words(b).replace(BESIDE_NAME, ''));
/** Bold so that nobody skips it: "Directions: Read every question" or "Show all your work". */
export const ADVICE =
  /^(?:directions?|instructions?|note|remember|reminder|hint|tip|important|warning|word (?:bank|box|list))\s*[:–-]\s*\S|^(?:please )?show (?:all )?(?:your|all) (?:work|working|steps)\W*$/i;
/** "Part 2" or "Section B", but not "Part 1 of 3" */
const PART = '(?:part|section|activity|exercise|task|station)\\s+(?:\\d+|[ivx]+|[a-z])(?!\\s+of\\b)';
export const HAS_PART = new RegExp(`^${PART}\\b`, 'i');
/**
 * Starts something new, also when it is not bold: "Part B", "Complete the table.", "Use the word bank to fill in the blanks." or
 * "Exit ticket".
 */
export const NEW = new RegExp(
  `^(?:directions?|instructions?|complete|fill|match|(?:use|read|look at|choose|write)\\b.*\\b(?:complete|fill|missing|word (?:bank|box)|blanks?)|${PART}|word (?:bank|box)|vocabulary|spelling|bonus|extra credit|challenge|exit (?:ticket|slip)|warm[- ]?up|do now|reflect(?:ion)?|closing|unscramble|decode)\\b`,
  'i',
);
const TRUE_FALSE =
  /\btrue\b\W+(?:or\W+)?false\b|\bT\s*(?:\/|or)\s*F\b|\bT\b[^.?!]{1,30}\btrue\b[^.?!]{1,20}\bF\b|\byes\s*(?:\/|or)\s*no\b/i;

// "T   F", "Yes / No" or "○ True ○ False" to circle, before or after the words it is about. A letter on its own only counts as a
// capital.
const pair = (between: string) =>
  `(?:${['T|[Tt]rue|TRUE_F|[Ff]alse|FALSE', 'Y|[Yy]es|YES_N|[Nn]o|NO', '[Aa]gree_[Dd]isagree', '[Ff]act_[Oo]pinion', '[Cc]orrect_[Ii]ncorrect', '[Rr]ight_[Ww]rong'].map((two) => `(?:${two.replace('_', `)${between}(?:`)})`).join('|')})(?![\\p{L}\\d])`;
const GAP = '[\\s/|()[\\]○◯–-]';
const [EITHER, OR, COMMA] = [pair(`${GAP}+`), pair('\\s+or\\s+'), pair(', ?')]; // at the start, "Yes, no one was there." goes on
const MAYBE = `(?:(?:${GAP}+|, ?)(?:[Nn]ot (?:[Ss]ure|[Gg]iven)|NOT GIVEN|NG|[Mm]aybe|[Ss]ometimes))?`;
const PAIR = `[\\s()[\\]○◯]*(?:${EITHER}${MAYBE}[\\s)\\].:?-]*|${OR}(?:\\s*[)\\].:?]+\\s*|\\s{2,}|\\t|\\s*(?=\\(?\\d)))`; // "True or false questions" goes on
const PAIR_FIRST = new RegExp(`^${PAIR}`, 'u');
// After the end of a sentence, or after a gap that is more than one space. It starts where the gap starts, so a long gap stays
// quick.
const PAIR_LAST = new RegExp(
  `(?<!${GAP})(?:(?<=[.?!:;,”"’\\uFFFC])${GAP}*|(?=${GAP}*(?:[\\t()[\\]○◯]| [–-] ))${GAP}+)(?:${EITHER}|${OR}|${COMMA})${MAYBE}[\\s)\\].?]*(?:\\(\\d+ ?(?:marks?|points?|pts?\\.?)\\) ?)?$`,
  'u',
);
const ONLY_PAIR = new RegExp(`^${GAP}*(?:${EITHER}|${OR}|${COMMA})${MAYBE}[\\s)\\].:?]*$`, 'u');
/** One tab for every wide gap. */
export const even = (text: string) => text.replace(/\s+/g, (gap) => (gap === ' ' ? gap : '\t'));
/** A line without the "T   F" or "Yes / No" at its start or end. */
export const withoutPair = (text: string) => even(text.trim()).replace(PAIR_FIRST, '').replace(PAIR_LAST, '').trim();
const NO_STATEMENT =
  /^(?:\(?\w{1,4}[.):]\W*|(?:part|section|exercise|activity)\b.{0,6}|(?:questions?|statements?|sentences?|facts?|claims?|items?)\W*)$/i;
/**
 * "T   F   The sun is hot.", but not "True or false? Circle T or F.", "Part B: True or False" or "True/False Questions": those
 * stand over the statements.
 */
const hasPair = (text: string) => {
  const own = even(withoutPoints(text).trim());
  const rest = withoutPair(own);
  return (
    /\p{L}/u.test(rest) &&
    rest !== own &&
    !NO_STATEMENT.test(rest) &&
    !(ORDER.test(rest) && (TRUE_FALSE.test(rest) || /\banswers?\b/i.test(rest)))
  );
};
const isStated = (b: TextBlock) => hasPair(words(b)) || hasPair(bare(b));
export const isPair = (b: Block) => b.kind !== 'table' && ONLY_PAIR.test(words(b));

const TYPED_LABEL = new RegExp(
  `^\\s*(?:${PAIR}|[\\s\\uFFFC*★☆]*(?=\\d))?(?:(?:question|exercise|problem|ex|q)\\.?\\s*)?\\(?(\\d{1,3}[a-z]?|[a-z]|[ivx]{1,4})(?:[.:]?\\)|[.:]-?)\\s*(?=\\s|$|\\uFFFC)`,
  'iu',
); // also "1.)" and "1.-"
const TAB_LABEL = /^(\d{1,3})\t\s*(?=\p{L}[^\t]*\s[^\t]*\s)/u; // "1", a tab and a sentence, but not a row of short words with tabs between them
const DASH_LABEL = /^\s*(\d{1,3}(?=\s?[–-]\s)|\d{1,2}(?:\.\d{1,2}){1,2})(?:\s?[–-]|\.)?\s+(?=\p{Lu}\p{L})/u; // "1 - What" and "1.1 What", but not "10 - 4" or "2.5 miles"
/** "#1 What", "Q1 What", "No. 1 What", "Question 1 What" and "[1] What", but not "Question 1 of 5" or "Problem 2 is hard". */
const SIGN_LABEL =
  /^\s*(?:(?:question|exercise|problem|ex|q|no)(?!\p{L})\.?\s*#?\s*|#\s?|\[(?=\d+\]\s))(\d{1,3}[a-z]?)(?![\p{L}\d]|[.,]\d|\s+(?:of|is|are|was|has|asks?|and|or|to|through)\b|\s?[–-]\s?\d)[\].):–-]*\s*(?:[–-]\s+)?/iu;

/** "• Name a gas." typed by hand. Word's own bullets are not in the text. Not the minus of "- x + 3". */
export const BULLET = /^[•●▪■◦‣∙·❖➢➤►✓✔\uF000-\uF0FF*–—-]\s+(?=\p{L}{2}|[AI]\s)/u;
const words = (b: TextBlock) => flatText(b.parts).trim().replace(BULLET, '');
export const typedLabel = (text: string) =>
  TYPED_LABEL.exec(text) ?? TAB_LABEL.exec(text) ?? DASH_LABEL.exec(text) ?? SIGN_LABEL.exec(text);
/** "Directions: Answer in full sentences." says the same as "Answer in full sentences." */
const undirected = (text: string) => text.replace(/^\P{L}*(?:directions?|instructions?)\s*[:–—-]\s*/iu, '');
const bare = (b: TextBlock) =>
  undirected(
    words(b)
      .slice(typedLabel(words(b))?.[0].length ?? 0)
      .trim(),
  );
export const label = (b: TextBlock) =>
  b.list
    ? b.list.format === 'bullet'
      ? ''
      : b.list.text.replace(/^\(|(?<![^\p{L}\d])[^\p{L}\d]+$/gu, '')
    : b.kind === 'paragraph'
      ? (typedLabel(words(b))?.[1] ?? '')
      : '';
export const lettered = (b: TextBlock) => !!b.sub || (b.list ? /Letter$/.test(b.list.format) : /^[a-z]$/i.test(label(b)));
const numbered = (b: Block | undefined) => !!b && b.kind !== 'table' && b.kind !== 'heading' && !!label(b);
/** "5 + 7 =" */
export const isSum = (b: Block | undefined) => !!b && b.kind !== 'table' && b.kind !== 'heading' && /=\s*$/.test(words(b));
/** A line, part by part, with \uFFFC for a place to write and "=" for an equation of Word that ends in it. */
const lettersOf = (parts: Part[]) =>
  parts.map((p) =>
    p.type === 'text'
      ? p.text
      : p.type === 'blank'
        ? '\uFFFC'
        : p.type === 'math' && /=<\/mo>(?:<\/\w+>)+$/.test(p.mathml)
          ? '='
          : ' ',
  );
/** The gap after "7 × 8 =", but not the one before the 15 of "7 + 8 =   15     9 + 4 =   13". */
const SUM_GAP = /(?<==)([ \u00a0]*\t\s*|[ \u00a0]{3,})(?!\s|[\d.,/]*\d(?:\t|\s{2}|\s*$))/;
/** Two sums or more on one line have a place each: "7 × 8 =        6 × 9 =". One alone gets a box below it. */
export function cutSums(parts: Part[]): Part[] {
  const line = lettersOf(parts);
  if ((line.join('').match(/=(?=\s*(?:[\uFFFC\t]|$)|\s{3})/g) ?? []).length < 2) return parts;
  return parts.flatMap((part, k) => {
    if (part.type !== 'text') return part;
    const before = line[k - 1]?.endsWith('=') ? '=' : '';
    const cut = (before + part.text)
      .split(SUM_GAP)
      .map((text, i): Part =>
        i % 2 ? { type: 'blank', raw: text, n: 0 } : { ...part, text: i ? text : text.slice(before.length) },
      );
    return cut.filter((p) => p.type === 'blank' || (p as typeof part).text);
  });
}
/** The last place of a line is often only the rest of the paper: "7 × 8 = ____  6 × 9 =" or "Name: ____  Date: ____  Period:". */
export function lacksLast(b: Block, next?: Block): boolean {
  if (b.kind === 'table' || (next && isLine(next) && !numbered(next))) return false;
  const line = lettersOf(b.parts).join('');
  return (/=\s*$/.test(line) && /=\s*\uFFFC/.test(line)) || /:\s*\uFFFC\s*[\p{L}' ]{1,20}:\s*$/u.test(line);
}
/** What may stand after a question: "(2 pts)", "[3]", "/4", "*" or "(Hint: look at the graph)". */
const ASIDE = /(?<!\s)\s*(?:[([][^()[\]]*[)\]]|\/\s?\d+|\*+)\s*$/;
/** Three of them at most, and only the end of a long line is read. */
function endsAsking(text: string, asides = 3): boolean {
  const end = text.slice(-200);
  return /\?["”’)\]]*$/.test(end) || (asides > 0 && ASIDE.test(end) && endsAsking(end.replace(ASIDE, ''), asides - 1));
}
/** It asks for an answer, or has a place for one. */
export const asksFor = (b: Block) =>
  hasBlank(b) ||
  (b.kind !== 'table' && (QUESTION_MARK.test(words(b)) || ORDER.test(words(b)) || isSum(b) || isStated(b) || isPair(b)));
/** "1." in a cell of its own only numbers what stands next to it. */
export const isSign = (cell: Block[]) => cell.length === 1 && numbered(cell[0]) && !bare(cell[0] as TextBlock);
const QUESTION_MARK = /\?(?:["”’)\]]|\s|$)/;
export const asks = (text: string) => QUESTION_MARK.test(text) || STARTS.test(text) || LATER.test(text);
export const hasBlank = (b: Block): boolean =>
  b.answer === null
    ? false
    : b.kind === 'table'
      ? b.rows.some((row, r) => row.some((cell, c) => isEmptyCell(b, r, c) || isRoomyCell(b, r, c) || cell.some(hasBlank)))
      : b.parts.some((p) => p.type === 'blank' || (p.type === 'math' && p.mathml.includes(MATH_BLANK)));
const NUMBERS = /(?<![\p{L}\p{N}])\(?(?:\d{0,3}\p{L}|\d{1,3}(?:\.\d{1,2})*|[ivx]{1,4})[.):](?![\d.])/giu; // "1." and "1.2)", but not "0.333..."
/** Nothing but room to write in, maybe with a number, its points or "Answer: ____ cm" to it. */
export const isRoom = (b: Block) =>
  b.kind !== 'table' &&
  !b.parts.some(({ type }) => type === 'math') &&
  /^[^\p{L}\p{N}]*(?:(?:your )?answers?\b[^\p{L}\p{N}]*(?:[\p{L}\p{N}]\S*)?)?$/iu.test(
    words(b).replace(POINTS, '').replace(NUMBERS, ''),
  );
/** "Answer:" only says what goes next to it. */
export const ANSWER = /^(?:your )?answers?\W*$/i;
export const isLine = (b: Block) => hasBlank(b) && isRoom(b);
/** Two empty lines or more under it: somebody writes there. One only sets it apart. */
const isRoomy = (b: Block | undefined) => !!b && b.kind !== 'table' && (b.space ?? 0) > 1;
const isPlace = (b: Block) => isLine(b) || (b.kind !== 'table' && ANSWER.test(words(b)));
/** A table that only sets out places to write: "1. ____ | 2. ____" */
export const isLines = (b: Block) => b.kind === 'table' && !b.shaded && b.rows.flat(2).every(isLine);
export const sectionTitle = (b: Block) =>
  b.kind === 'heading' ||
  (b.kind === 'paragraph' && b.parts.every((p) => p.type === 'text' && (p.bold || !p.text.trim())) && !label(b));

const hasPart = (b: Block) => b.kind !== 'table' && HAS_PART.test(words(b));
export const startsNew = (b: Block) => sectionTitle(b) || (b.kind === 'paragraph' && !label(b) && NEW.test(words(b)));

/** "Solve each equation." or "Label these." speaks of what stands below. "Why does it flood every year?" does not. */
const EACH = /\b(?:(?:each|every)(?! (?:second|minute|hour|day|night|week|month|year|time)\b)|following|these|below)\b/i;
const PROBLEMS = /\b(?:do|try|complete|finish|solve|answer|work)\b.{0,60}\b(?:problems?|questions?|exercises?)\b/i;
const ALL_OF_THEM = /\b(?:do|try|complete|finish|solve|answer|work)\b[^.]{0,60}\b(?:problems|questions|exercises)\b/i;
/** "Directions: Answer all questions." asks nothing itself, "Solve these problems: 2x = 10" does. */
const isDirections = (text: string) => ALL_OF_THEM.test(text.split(/[:=]/).at(-1)!);
const FIGURE =
  /\b(?:pictures?|graphs?|figures?|diagrams?|maps?|charts?|images?|photos?|drawings?|cartoons?|posters?|tables?|formulas?)\b/i;
/**
 * An equation or a picture on a line of its own, under "Solve each equation." or "Do these problems." It is a question itself.
 */
function isTask(blocks: Block[], i: number): boolean {
  const kind = blocks[i]?.kind;
  if (kind !== 'equation' && kind !== 'picture') return false;
  const above = blocks.slice(0, i).findLast((b) => b.kind !== kind && !isLine(b));
  if (!above || above.kind === 'table') return false;
  const order = words(above);
  const forEach = EACH.test(order) && ORDER.test(order);
  if (kind === 'equation') return forEach;
  // A picture may also go with the question under it, or be what the line above speaks of.
  return (
    (!numbered(blocks[i + 1]) || isLine(blocks[i + 1])) &&
    (forEach || PROBLEMS.test(order)) &&
    (/\b(?:each|every)\b/i.test(order) || !FIGURE.test(order))
  );
}

/** "x + 5 = 12", "12 + 7" or an equation of Word, alone on its line. */
const isEquation = (b: Block | undefined) =>
  b?.kind === 'equation' ||
  (b?.kind === 'paragraph' &&
    !numbered(b) &&
    !/\p{L}{3}/u.test(words(b)) &&
    /=|[\p{L}\d)]\s*[+×÷]\s*[\d(\p{L}]|\d\s*[−–-]\s+\d/u.test(words(b)));
/**
 * Under each other below "Subtract." they are one question each. Below "Solve for x." they may be one system, so there the
 * teacher decides.
 */
function isOneOfSeveral(blocks: Block[], i: number): boolean {
  if (!isEquation(blocks[i]) || ![blocks[i - 1], blocks[i + 1]].some(isEquation)) return false;
  const above = blocks.slice(0, i).findLast((b) => !isEquation(b));
  return (
    !!above &&
    above.kind !== 'table' &&
    !numbered(above) &&
    ORDER.test(words(above)) &&
    !endsAsking(words(above)) &&
    !/=|\b(?:systems?|formulas?|steps?)\b/i.test(words(above))
  );
}

/** How a blank inside an equation is written in MathML. */
export const MATH_BLANK = '<mtext>blank</mtext>';
/** On the student page each blank of an equation gets a number, when there is more than one. */
export function numberBlanks(mathml: string): string {
  const pieces = mathml.split(MATH_BLANK);
  return pieces.length < 3 ? mathml : pieces.reduce((out, piece, k) => `${out}<mtext>blank ${k}</mtext>${piece}`);
}

/** A table with one cell only draws a line around something. */
export const isFrame = ({ rows }: TableBlock) => rows.length === 1 && rows[0].length === 1;

const isProblem = ([first]: Block[]) => numbered(first) || isSum(first);
/**
 * The cells of a row where a question starts: "1. …", "a) …" or "5 + 7 =", but not the words next to a "1." alone. Questions
 * without a number may be names of columns.
 */
function startsIn(row: Block[][]): number[] {
  if (!startsOf.has(row)) {
    const unnumbered = onlyAsks(row);
    startsOf.set(
      row,
      [...row.keys()].filter(
        (c) => numbered(row[c][0]) || (isSum(row[c][0]) && !isSign(row[c - 1] ?? [])) || (unnumbered && isAsking(row[c])),
      ),
    );
  }
  return startsOf.get(row)!;
}
const startsOf = new WeakMap<Block[][], number[]>(); // every empty cell of the row asks again
/** "T   F" or "□ True □ False" with nothing asked before it. */
const isToChoose = (b: Block) => isPair(b) || (b.kind !== 'table' && TICKS.test(words(b)) && ONLY_TICKS.test(words(b)));
/** "True" and "False" in two cells next to each other. */
const inHalves = (row: Block[][]) =>
  row.some(
    (cell, c) => c > 0 && cell.length === 1 && row[c - 1].length === 1 && ONLY_PAIR.test(`${inCell(row[c - 1])} ${inCell(cell)}`),
  );
const pairInRow = (row: Block[][]) => row.some(([first]) => !!first && isToChoose(first)) || inHalves(row);
const isSentence = ([first]: Block[]) => !!first && first.kind !== 'table' && /[.?!]["”’)]*$/.test(words(first));
/**
 * A row that asks something itself, so it names no columns: "4. Name a river.", "5 + 7 =", or "The sun is a star." next to "T  
 * F".
 */
const asksItself = (row: Block[][]) =>
  row.some(isProblem) || (pairInRow(row) && row.some((cell) => isSentence(cell) && !pairInRow([cell])));

/** A row with nothing but places to write: empty cells, "____", or "Answer" next to one. */
const isSpace = (table: TableBlock, r: number) =>
  !!table.rows[r]?.some((cell, c) => isEmptyCell(table, r, c) || cell.some(hasBlank)) &&
  table.rows[r].every(
    (cell, c) => isEmptyCell(table, r, c) || isLeftOver(table, r, c) || (cell.length > 0 && cell.every(isPlace)),
  );
/**
 * "What is iron? | What is salt?" may name two columns, but not when the next row asks something again, even if that is not full.
 */
const onlyAsks = (row: Block[][]) => {
  const filled = row.slice(0, row.findLastIndex((cell) => cell.length) + 1);
  return (
    (filled.length > 1 || filled.length === row.length) &&
    filled.every(([first]) => !!first && first.kind !== 'table' && !numbered(first) && asks(words(first)))
  );
};
/** A table that only sets out questions or lines side by side or one under the other, so its first row names no columns. */
export function isGrid(table: TableBlock): boolean {
  const { rows, names = 0 } = table;
  const [first, next] = [rows[names], rows.find((_, r) => r > names && !isSpace(table, r))];
  if (
    isLines(table) ||
    (!!next && [first, next].every(pairInRow) && !first.some(([b]) => !!b && b.kind !== 'table' && NO_STATEMENT.test(words(b))))
  )
    return true; // "Whales are fish | T   F", but not "Statement | T   F"
  return (
    !!next &&
    ((asksItself(first) && asksItself(next)) || (onlyAsks(first) && (onlyAsks(next) || (first.length > 1 && isAsking(next[0])))))
  ); // the last question may stand alone in its row
}

/**
 * For every row, the one that says what its cells are for: the names of the columns, or what a row of places to write stands
 * under.
 */
export function headsOf(table: TableBlock): (number | undefined)[] {
  const { rows, names = 0 } = table;
  const usual = isGrid(table) ? undefined : names;
  let near = 0; // the last row with words in it
  return rows.map((row, r) => {
    // "3. ____ | 3. ____" goes on from "2. Taxes rose. | 2. ____" and does not stand under it.
    if (
      !isSpace(table, r) ||
      row.some(
        (cell, c) =>
          numbered(cell[0]) &&
          numbered(rows[near][c]?.[0]) &&
          label(cell[0] as TextBlock) !== label(rows[near][c][0] as TextBlock),
      )
    )
      near = r;
    // "1. What is iron? | 2. What is salt?" has its space there, and so has "Examples | Non-examples" between two such rows. "Ann
    // | 12" is an example of how to fill in the table.
    const asked =
      rows[near].every((cell, c) => isProblem(cell) || isSign(rows[near][c - 1] ?? []) || isLeftOver(table, near, c)) ||
      onlyAsks(rows[near]) ||
      (isSpace(table, near - 1) && rows[near].length === row.length && rows[near].every((cell) => cell.length));
    return near < r && asked ? near : usual;
  });
}

/** The column a cell starts in, counted from 0, also after joined cells. */
export const columnOf = ({ spans }: TableBlock, row: number, cell: number) =>
  spans?.[row].slice(0, cell).reduce((sum, [wide]) => sum + wide, 0) ?? cell;

/**
 * The cell that names the column a cell is in, also when cells are joined. Nothing for the names themselves and the rows above
 * them.
 */
export function namedBy(table: TableBlock, row: number, cell: number, names = table.names ?? 0): number | undefined {
  const { rows, spans } = table;
  if (row <= names) return;
  if (!spans) return cell < rows[names].length ? cell : undefined;
  const column = columnOf(table, row, cell);
  const at = rows[names].findLastIndex((_, c) => columnOf(table, names, c) <= column);
  return at < 0 || column >= columnOf(table, names, at + 1) ? undefined : at;
}

/**
 * Empty cells that nobody fills in: where 8 and 9 would stand after "7. …" in the last row under "4. … | 5. … | 6. …", and in a
 * row to write in, those under them or under a "1." alone.
 */
function isLeftOver(table: TableBlock, row: number, column: number): boolean {
  const { rows } = table;
  const cells = rows[row];
  if (cells[column]?.length !== 0) return false;
  const grid = startsIn(rows[0]).length > 0; // so its first row names no columns
  const starts = startsIn(cells);
  if (!starts.length) {
    // shortcut: only right under the questions, so a tall empty table stays quick; look further up if teachers leave two such
    // rows
    const over = rows[row - 1] ?? [];
    const underNumber = isSign(over[column] ?? []) && !!over[column + 1]?.length && !numbered(over[column + 1][0]);
    return grid && startsIn(over).length > 0 && (underNumber || isLeftOver(table, row - 1, column));
  }
  let up = row - 1;
  while (up >= 0 && !startsIn(rows[up]).length) up--;
  const above = rows[up] ?? [];
  const last = starts.at(-1)!;
  const [one] = cells[last];
  const number = (b: Block | undefined) => (numbered(b) ? Number(label(b as TextBlock)) : NaN);
  // The numbers go on along the rows or down the columns. "1. osmosis" under "1. Word | 2. Meaning" does neither.
  const goesOn = (other: Block) =>
    isLetter(one)
      ? isLetter(other)
      : !numbered(one) || number(one) > number(other) || number(one) === number(above[last]?.[0]) + 1;
  // The next question would be as far from the last one as that is from the one before it, or under the next one in the row
  // above.
  const next =
    grid && starts.length > 1 && !isLetter(one)
      ? 2 * last - starts.at(-2)!
      : (startsIn(above).find((c) => c > last && goesOn(above[c][0])) ?? Infinity);
  const before = cells[0].every(isPlace) || pairInRow([cells[0]]) ? starts[0] : 0; // "____ | 1. … | ____ | 2. …"
  return column >= next - before;
}
/** The empty cells under "1. What is iron?" or a "1." alone when a), b) and c) have a row each. */
function isByLetters({ rows }: TableBlock, row: number, column: number): boolean {
  if (rows[row]?.[column]?.length !== 0) return false;
  const sign = (r: number, c: number) => isSign(rows[r]?.[c] ?? []);
  const letter = (r: number) => {
    const next = rows[r]?.slice(column + 1).find(([first]) => isLetter(first));
    return next ? label(next[0] as TextBlock) : '';
  };
  let r = row;
  while (!rows[r]?.[column]?.length && letter(r) && (letter(r - 1) ? letter(r - 1) < letter(r) : sign(r - 1, column))) r--;
  return r < row && (asksSomething(rows[r][column]) || sign(r, column - 1));
}
/**
 * A cell a student is meant to fill in: nothing in it, not the leftover of a joined cell, of a grid or of lettered lines, not the
 * corner between the names of the rows and the columns.
 */
export function isEmptyCell(table: TableBlock, row: number, column: number): boolean {
  const { rows, names = 0, spans, shaded } = table;
  if (shaded) return false;
  // Where every row starts empty before a question or a sentence, the first cell is a place like the others.
  const placeFirst = () =>
    rows.slice(names).every((cells) => !cells[0]?.length && cells.some((cell) => isProblem(cell) || isSentence(cell)));
  const corner = column === 0 && row <= names && rows.length > 1 && rows[row].some((cell) => cell.length) && !placeFirst();
  return (
    rows[row][column].length === 0 &&
    spans?.[row][column][1] !== 0 &&
    !corner &&
    !isByLetters(table, row, column) &&
    !isLeftOver(table, row, column)
  );
}

/**
 * "Definition" with room under it, alone in a cell of a chart. The student writes there, unless an empty cell in its row or under
 * it is for that.
 */
function isRoomyCell(table: TableBlock, row: number, column: number): boolean {
  const { rows } = table;
  const [first, more] = rows[row][column];
  if (!isRoomy(first) || more || !LABEL_ONLY.test(words(first as TextBlock))) return false;
  return !rows.some((cells, r) => cells.some((_, c) => (r === row || (r > row && c === column)) && isEmptyCell(table, r, c)));
}

const isAsking = ([first]: Block[]) =>
  !!first && first.kind !== 'table' && (numbered(first) || (asks(words(first)) && !/^(?:answers?\b|name:)/i.test(words(first))));
const isToFill = (table: TableBlock, r: number, c: number) =>
  isEmptyCell(table, r, c) || (table.rows[r][c].some(hasBlank) && !isAsking(table.rows[r][c]));
/** "____ | 1. osmosis | ____ | 2. mitosis": the place for each question, or "T   F", stands before it. */
export function placesFirst(table: TableBlock, r: number): boolean {
  const [first, last] = [0, table.rows[r].length - 1].map((c) => isToFill(table, r, c) || pairInRow([table.rows[r][c]]));
  return first && !last;
}

const inCell = (cell: Block[]) =>
  cell
    .map((b) => (b.kind === 'table' ? '' : words(b)))
    .join(' ')
    .trim();
const inBold = (cell: Block[]) =>
  /\p{L}/u.test(inCell(cell)) &&
  cell.every((b) => b.kind !== 'table' && b.parts.every((p) => p.type === 'text' && (p.bold || !p.text.trim())));
const isNumber = (cell: Block[]) => /^[^\p{L}\uFFFC]*\d[^\p{L}\uFFFC]*$/u.test(inCell(cell)); // "12", "$4.50", "3/4"
/**
 * Whether the student page says the names of the columns. Word always says them, by the first row. A web page has to be told, and
 * it is
 * where there is no doubt: a few words in every cell of the first row, nothing joined there, and under it places to write,
 * numbers, or
 * words that are not bold like the first row. A word bank and two columns to match have none of these.
 */
export function namesColumns(table: TableBlock): boolean {
  const { header, names = 0, rows, spans } = table;
  if (isGrid(table) || rows.length < names + 2) return false;
  if (header) return true;
  const place = (r: number) => rows[r].some((cell, c) => isEmptyCell(table, r, c) || cell.some(hasBlank));
  const [top, ...below] = rows;
  if (
    spans?.[0].some(([wide, high]) => wide > 1 || high !== 1) ||
    place(0) ||
    top.some((cell) => inCell(cell).split(/\s+/).length > 12) ||
    headsOf(table).some((head, r) => r > 0 && head !== 0)
  )
    return false;
  return (
    below.some((_, r) => place(r + 1)) ||
    (top.every(inBold) && !below.some((row) => row.every(inBold))) ||
    (!spans &&
      top.every((cell, c) => !c || /\p{L}/u.test(inCell(cell))) &&
      top.some((cell, c) => /\p{L}/u.test(inCell(cell)) && below.every((row) => isNumber(row[c] ?? []))))
  );
}

// ---- lines a), b), c) under a question: choices with one answer, or parts to answer one by one?
const CHOICE_WORD =
  /^(?:true|false|yes|no|agree|disagree|always|sometimes|never|both|neither|not sure)\W*$|^(?:all|none) of (?:the|these)\b/i;
const WORD_BANK = /\b(?:word|answer) (?:bank|box|list)\b/i;
const CHOOSES =
  /\bwhich\b|\b(?:choose|select|pick|tick)\b|\b(?:circle|underline|check|mark|shade|cross out)\b.{0,40}\b(?:answers?|options?|choices?|best|letter|one|apply)\b|\bletter of\b/i;
const MARKS = /\b(?:circle|underline|check|mark|shade|cross out)\b/i; // "Circle the mammal." has choices, "Circle the verb." may have sentences
const ONE_BY_ONE = /\b(?:each|every)\b(?!(?: \S+){1,3} (?:is|are|was|were|has|costs?|gets?|holds?|weighs|measures)\b)/i; // not "if each side is 4 cm"
const THESE = /(?<!\b(?:which|one|any|all|none|some|two) of (?:the )?)\b(?:these|following)\b/i;
export const OPEN =
  /(?:\b(?:is|are|was|were|be|has|have|had|can|could|will|would|should|may|must|means?|called|named|the|an?|not|except|likely|of|to|by|in|on|at|for|from|with|into|than|as|like|and|or|when|where|if|because|that|which|after|before|during|between|equals?|about)|a\(n\)|=)\s*[:…—–-]*$/i;
// "Round to the nearest ten." does not say what to round. "Simplify 6/8." does.
const NO_OBJECT = new RegExp(
  `^(?:please\\s+)?(?:${ORDERS}|add|subtract|multiply|divide|complete|finish)(?:\\s+(?:and|or|then)\\s+(?:${ORDERS}|check))?(?:\\s+(?:completely|fully|mentally))?(?:\\s+(?:to|into|for|in|as|by|from|using|with|without|if|whether)\\b[^:=\\uFFFC]*)?\\s*[.:]?$`,
  'i',
);
const TO_FIND = new RegExp(`(?:,\\s+|\\b(?:and|to|then)\\s+)(?:${ORDERS})\\s*:?$`, 'i'); // "Use the graph to find:"
const HOW = /^(?:(?:write|give|round|express|leave|check) (?:your|the|all) (?:final )?answers?|answer (?:in|to|as))\b/i; // "Answer in cm."
const POINTS =
  /(?<!\s)\s*(?:[([]\s*\d+(?:\.\d+)?\s*(?:marks?|points?|pts?)\b[^()[\]]*[)\]]|\[\s*\d{1,2}\s*\]|(?<=[.?!:]\s*)\(\s*\d{1,2}\s*\))\s*$/i;
/**
 * A line without the "(2 points)" or "[2]" at its end, or a "(3)" after a sentence. The look at the last sign keeps long lines
 * quick.
 */
export const withoutPoints = (text: string) => (/[)\]]$/.test(text.trimEnd()) ? text.replace(POINTS, '') : text);
const GIVEN = /[\d=\uFFFC]|:\s*\S/;
const VALUE = /^(?!\p{L}\()(?:\p{L}\s*=\s*)?[^=+×*÷]*[\d\uFFFC][^=+×*÷]*$/u; // "x = 5" or "12 cm", but not "f(2)"
const EQUATION = /^(?!\p{L}\s*=)[^=]*[^\s=]\s*=\s*[^\s=]/u; // "2x = 10" is a task, "x = 5" an answer
const TWO_WAY = /(?:^|[.:]\s+)(?:is|are|am|was|were|do|does|did|can|could|will|would|should|has|have|had)\b[^.?]*\?$/i;

// Questions that do not say what they ask about: "What is the plural?", "What does the word mean?", "Who said it?" Then "a)
// child" may be that, one line after the other.
const OF_NUMBER =
  'square root|reciprocal|opposite|inverse|absolute value|percent(?:age)?|decimal|fraction|number|digit|(?:word|expanded|standard) form|place value|kind|type';
const OF_WHAT = new RegExp(
  `^what (?:is|are|was|were) the (?:\\w+ )?(?:${OF_NUMBER}|plurals?|singular|(?:past|present|future) tense|participle|contractions?|abbreviations?|antonyms?|synonyms?|root word|base word|prefix|suffix|definitions?|meanings?|capitals?|symbols?|formulas?|atomic number|charge|functions?|area|perimeter|volume|circumference|mean|median|mode|range|slope|sum|product|quotient)\\?`,
  'i',
);
const THE_WORD =
  /\bthe (?:word|number|sentence|statement|expression|phrase|prefix|suffix|abbreviation|symbol|fraction|organ|part|shape|object|item|angle|equation|letter)(?=\?| (?:mean|stand|have|belong|an?|even|odd|prime|true|correct|living)\b)/i;
const IT =
  /^(?!Why\b)(?!.*\bit (?:\S+ ){0,3}(?:to|that|for|if|when|from|in the|at the) )\S+ (?:(?!(?:if|when|because|as|while|until|after|before|that|and|but|an?|the|this)\b|\p{Lu})\S+ ){0,4}it\b/u;
/**
 * Over sentences this may ask about each of them: "What is the verb?", "Which word is the subject?", "What is missing?", "Who
 * said this?" Over words or names it has choices.
 */
const OF_SENTENCE =
  /^(?:(?:what|which(?: words?)?) (?:is|are|was|were) (?:the (?:\w+ )?(?:verbs?|nouns?|pronouns?|adjectives?|adverbs?|subjects?|predicates?|mistakes?|errors?)|missing)|who (?:said|says|wrote) (?:this|that))\?/i;
/** "The dog runs" or "big dog", but not "dog" or "Rosa Parks" */
const SENTENCE = /^\S+\s+\p{Ll}|\s.*[.?!]["”’)]*$/u;
const saysNoMore = (sentence: string) => [OF_WHAT, THE_WORD, IT].some((open) => open.test(sentence));
const ASKS_OF_NUMBERS = new RegExp(`^(?:is|are|does|do)\\b|\\b(?:${OF_NUMBER})\\b`, 'i'); // "What is the slope?" has numbers for answers
const SAYS_WHERE = /^(?:in|on|at|by|to|from|with|under|near|inside|during|after|before|through|into|because)\b/i;
/** Lines that are small questions themselves: "3/4 or 2/3", "2, 4, 6" to go on with, "Shape 1" or a picture. */
const EITHER_OR = /\S\s+or\s+\S/i;
const ITEM =
  /^\W*-?[\d.]+(?:\s*,\s*-?[\d.]+){2,}\W*$|^(?:shape|figure|picture|graph|diagram|table|set|clock|object)\s+\w{1,2}\W*$|^\uFFFC$/i;

/** "Select one:" or "2 points" on a line between a question and its choices */
const NOTE =
  /^\W*(?:(?:choose|select|pick|tick|check|circle|mark|underline)(?:\W+(?:only|one|two|three|\d|all|any|that|apply|of|the|following|best|correct|right|answers?|options?|choices?|letters?|box(?:es)?|ovals?))+|\d+\s*(?:marks?|points?|pts?))\W*$/i;
const ALL_IN_ONE_LINE = /^\s*\(?(?:a[.)].*?\s\(?b|1[.)].*?\s\(?2)[.)]\)?\s/i;
const NEXT_IN_LINE = /(?<!\s)\s+\(?(?:[b-z2-9]|1\d)[.)]\)?\s+/i;
const MOST = 12;
const FAR = 60; // lines that a question may have under it. Without an end, a long text would be read again for each of its lines

interface Run {
  question: number;
  from: number;
  to: number;
  lines: TextBlock[];
  count: number;
  are: Letters;
  sure: boolean;
}

const isLetter = (b: Block | undefined): b is TextBlock => numbered(b) && lettered(b as TextBlock);
const place = (b: TextBlock) => Number(label(b)) || label(b).charCodeAt(0);
/**
 * The lines in a row of a table. "a." in a cell of its own is one line with the words in the next cell, and a box for that line
 * belongs to those words.
 */
function linesIn(row: Block[][]): Block[] {
  const wordsAfter = (c: number) =>
    isSign(row[c] ?? []) && row[c + 1]?.length === 1 && row[c + 1][0].kind !== 'table' && !numbered(row[c + 1][0])
      ? (row[c + 1][0] as TextBlock)
      : undefined;
  return row.flatMap((cell, c) => {
    if (wordsAfter(c - 1)) return [];
    const next = wordsAfter(c);
    if (!next) return cell;
    const [sign] = cell as TextBlock[];
    const line: TextBlock = {
      ...next,
      kind: 'paragraph',
      list: sign.list,
      parts: [...sign.parts, { type: 'text', text: ' ' }, ...next.parts],
    };
    joinedFrom.set(line, next);
    return [line];
  });
}
const joinedFrom = new WeakMap<Block, TextBlock>();
/** Lines a), b), c) that a table only sets out side by side. */
function lettersIn(b: Block | undefined): TextBlock[] {
  if (b?.kind !== 'table' || !isLetter(b.rows[0]?.[0]?.[0]) || hasBlank(b)) return [];
  const lines = b.rows.flatMap(linesIn);
  return lines.length > 1 && lines.every(isLetter) && lines.every(bare) ? lines : [];
}
/** Something to look at or to read between a question and its choices. */
const isFigure = (b: Block | undefined) =>
  !!b && (b.kind === 'picture' || b.kind === 'equation' || b.kind === 'table') && !hasBlank(b) && !lettersIn(b).length;
const isNote = (b: Block | undefined): b is TextBlock =>
  b?.kind === 'paragraph' && !numbered(b) && !hasBlank(b) && (NOTE.test(words(b)) || HOUSEKEEPING.test(undirected(words(b))));
const asksSomething = (cell: Block[]) => cell.some((b) => numbered(b) || (b.kind !== 'table' && asks(words(b)) && !isNote(b)));
const isReading = (b: Block | undefined) =>
  b?.kind === 'paragraph' &&
  !numbered(b) &&
  !hasBlank(b) &&
  (isNote(b) || (!sectionTitle(b) && /[.!]["”’)]*$/.test(words(b)) && !asks(words(b))));

const GENERAL = /\banswers?\b|\bmissing\b/i;
/** "Solve each equation." or "Circle the best answer.": it only speaks of the lines below. */
const speaksOfList = (text: string) => [EACH, NO_OBJECT, CHOOSES, TRUE_FALSE, GENERAL].some((points) => points.test(text));
const asksOnItsOwn = (b: TextBlock) => isSum(b) || (asks(bare(b)) && !speaksOfList(bare(b)));
/** It wants an answer in words or a drawing: "Why did the Nile flood?", "Explain why.", "How many are left" */
const wantsWords = (text: string) => endsAsking(text) || [HINT, TELLS, THEN_WRITE, NO_MARK].some((order) => order.test(text));
/** "Use the chart." or "Which numbers are missing?" */
const OF_TABLE = /\b(?:tables?|charts?|grids?|organi[sz]ers?|columns?|rows?|boxes|missing)\b/i;
const FILL = starts('fill|complete|finish|copy|record|enter|put');
/**
 * The empty cells of a table under a line are for it when it says so, also with "Write one fact about each animal." or "Fill in
 * what you know."
 */
const isForTable = (text: string) => [OF_TABLE, FILL, EACH, NO_OBJECT, TRUE_FALSE].some((points) => points.test(text));
/**
 * "Write the past tense." says what the cells are for in "go | ____", where no column has a name, and in "Now | Past tense".
 * "Write a summary of the story." does not over "River | Length".
 */
function namesCells(text: string, table: TableBlock): boolean {
  const { rows, names = 0 } = table;
  if (
    !TELLS.test(text) ||
    LONG.test(text) ||
    endsAsking(text) ||
    rows.some((row) => asksItself(row) || row.some(([first]) => !!first && first.kind !== 'table' && isForm(first)))
  )
    return false;
  const place = (r: number, c: number) => isEmptyCell(table, r, c) || !!rows[r][c]?.some(hasBlank);
  return rows[names].some(
    (cell, c) =>
      place(names, c) ||
      (rows.some((_, r) => r > names && place(r, c)) &&
        (inCell(cell).match(/\p{L}{4,}/gu) ?? []).some((word) => text.toLowerCase().includes(word.toLowerCase()))),
  );
}

/** The "()" of "(1)" or the "." of "1." */
const signs = (b: TextBlock) => (b.list?.text ?? typedLabel(words(b))?.[0] ?? '').replace(/[^().:]/g, '');
/**
 * "(1) oxygen" to "(4) helium" under "3. Which gas is it?" are like a) to d): numbers in another style that start again at 1.
 * Under "3. Name a gas." the line "1) Name a metal." starts a new list.
 */
function markSubs(blocks: Block[]): void {
  const style = (b: Block | undefined) =>
    numbered(b) && /^\d+$/.test(label(b as TextBlock)) ? signs(b as TextBlock) : undefined;
  const next = (i: number, step: 1 | -1) => {
    let k = i + step;
    while (isFigure(blocks[k]) || isNote(blocks[k])) k += step;
    return k;
  };
  for (const [i, b] of (blocks as TextBlock[]).entries()) {
    if (!style(b) || label(b) !== '1') continue;
    const over = blocks[next(i, -1)] as TextBlock;
    if (style(over) === undefined || style(over) === style(b) || isLine(over)) continue;
    const lines = [b];
    for (let k = next(i, 1); style(blocks[k]) === style(b); k = next(k, 1)) lines.push(blocks[k] as TextBlock);
    if ((lines.length > 1 || ALL_IN_ONE_LINE.test(words(b))) && !(asksOnItsOwn(over) && lines.some(asksFor)))
      for (const line of lines) line.sub = true;
  }
}

const ROMAN = /^[ivx]+$/i;
/** "II. salt" between "3. Which of these are metals?" and "a) I and II only" */
function isStatement(blocks: Block[], i: number): boolean {
  const roman = (b: Block | undefined) => numbered(b) && ROMAN.test(label(b as TextBlock));
  let k = i;
  while (k - i < MOST && roman(blocks[k])) k++;
  return (
    k > i &&
    isLetter(blocks[k]) &&
    /^(?:(?:both|only|neither|just)\s+)?[ivx]+(?:\s+only|\s*,|\s+(?:and|or|nor|&)\s|\W*$)/i.test(bare(blocks[k] as TextBlock))
  );
}

/**
 * The lettered lines that line `i` stands with, their question, and what they are to it. Not `sure` means the teacher has to say.
 */
function lettersAt(blocks: Block[], i: number): Run | undefined {
  const cells = lettersIn(blocks[i]);
  const past = (k: number, step: 1 | -1) => {
    while (blocks[k]?.kind === 'picture') k += step;
    return k;
  }; // "a) graph 1" may have its picture under it
  const own = past(i, -1);
  const line = cells[0] ?? blocks[own];
  if (!isLetter(line)) return;
  const kind = (b: TextBlock) => [/^[a-z]/, /^\d/].findIndex((sign) => sign.test(label(b)));
  const same = (b: Block | undefined): b is TextBlock => isLetter(b) && kind(b) === kind(line);
  // "V. Essay" does not go on from "D. a rock", nor "B. Essay" from "A. 12  B. 14", nor "D. Essay" from "A) 12  B) 14  C) 16  D)
  // 18". Slips such as a) b) b) d) and a) b. c) do, and so does d) after "a) 12  b) 14  c) 16".
  const goesOn = (one: Block | undefined, other: Block | undefined) => {
    if (!same(one) || !same(other) || bare(one).includes(`${label(other)}${signs(other).at(-1)} `)) return false;
    const step = place(other) - place(one);
    const options = bare(one).split(NEXT_IN_LINE).length;
    return step >= 0 && (signs(one) === signs(other) ? step <= options + 1 : step === options);
  };
  let [from, to] = [own, own];
  while (own - from < MOST && goesOn(blocks[past(from - 1, -1)], blocks[from])) from = past(from - 1, -1);
  while (to - own < MOST && goesOn(blocks[to], blocks[past(to + 1, 1)])) to = past(to + 1, 1);
  if (to > from && blocks[from + 1].kind === 'picture') to = past(to + 1, 1) - 1;
  if (i > to) return; // a picture after the choices is the next question
  const lines = cells.length ? cells : blocks.slice(from, to + 1).filter(isLetter);
  if (lines.length > MOST || (lines.length < 2 && !ALL_IN_ONE_LINE.test(words(line)))) return;

  // "3. Find the area." may have a picture, a table or a sentence under it before its choices.
  const leads = (b: Block | undefined): b is TextBlock =>
    !!b &&
    b.kind !== 'table' &&
    (!same(b) || ROMAN.test(label(b))) &&
    !(sectionTitle(b) && !asks(words(b)) && !WORD_BANK.test(words(b))) &&
    !FORM_LINE.test(bare(b));
  const above = (k: number) => {
    while (isFigure(blocks[k]) || isStatement(blocks, k)) k--;
    return k;
  };
  let near = above(from - 1);
  while (isNote(blocks[near]) && leads(blocks[above(near - 1)])) near = above(near - 1);
  let far = near;
  while (from - far < MOST && (isFigure(blocks[far]) || isReading(blocks[far]))) far--;
  const at = numbered(blocks[far]) && !isLetter(blocks[far]) ? far : near;
  const question = blocks[at];
  if (!leads(question)) return;
  const options = lines.flatMap((b) => bare(b).split(NEXT_IN_LINE));
  return {
    question: at,
    from,
    to,
    lines,
    count: options.length,
    ...whatAre(
      lines,
      options,
      question,
      blocks[to + 1],
      blocks.slice(at + 1, from),
      blocks[at - 1]?.kind === 'picture' || question.parts.some(({ type }) => type === 'image'),
    ),
  };
}

/** Rules of thumb again. They only decide when the signs all point one way. */
function whatAre(
  lines: TextBlock[],
  options: string[],
  question: TextBlock,
  next: Block | undefined,
  between: Block[],
  pictured: boolean,
): { are: Letters; sure: boolean } {
  const sure = (are: Letters) => ({ are, sure: true });
  const text = bare(question);
  if (question.letters) return sure(question.letters);
  if (
    options.some((o) => CHOICE_WORD.test(o)) ||
    ONLY_PAIR.test(options.join(' ')) ||
    WORD_BANK.test(text) ||
    between.some((b) => numbered(b))
  )
    return sure('choices');
  if (TRUE_FALSE.test(text) || lines.every((b) => hasBlank(b) || isSum(b) || TICKS.test(words(b)) || hasPair(bare(b))))
    return sure('parts');
  if (hasBlank(question) || /::|∷/.test(text)) return sure('choices'); // "puppy : dog :: kitten :"

  const asked = withoutPoints(text);
  const sentences = asked.split(/(?<=[.?!])\s+/);
  const last = sentences.findLastIndex((sentence) => !HOUSEKEEPING.test(sentence) && !HOW.test(sentence));
  const sentence = sentences[last] ?? asked;
  const order = ORDER.test(sentence) || (/^(?:what|how|who)\b/i.test(sentence) && !endsAsking(sentence)); // "What is 3/4 of:"
  const choosing = [question, ...between.filter(isNote)].some((b) => CHOOSES.test(bare(b)));
  const shown = between.some((b) => !isNote(b));
  const one = endsAsking(sentence) || HINT.test(asked) || choosing || (OPEN.test(sentence) && !order); // it looks for one answer
  if (!choosing && options.some((o) => QUESTION_MARK.test(o))) return sure('parts');
  const task = (o: string) => QUESTION_MARK.test(o) || (/\s/.test(o) && ORDER.test(o));
  const places =
    next && isLine(next) && !numbered(next) ? (next as TextBlock).parts.filter(({ type }) => type === 'blank').length : 0;
  if (places > 1 && places === options.length) return sure('parts'); // "____     ____" under "a) dog     b) child"
  const oneAnswer = places > 0; // "Answer: ____" under them all
  const parts =
    ONE_BY_ONE.test(sentence) ||
    /\beach\W*$/i.test(text) ||
    (THESE.test(sentence) && !/:\s*\S/.test(asked)) ||
    (OPEN.test(sentence) && order) ||
    TO_FIND.test(sentence) ||
    (NO_OBJECT.test(sentence) && !shown && !GIVEN.test(sentences.slice(0, Math.max(last, 0)).join(' '))) ||
    (one ? options.every(task) : options.some(task)) ||
    (options.every((o) => EQUATION.test(o)) && !/\bequations?\b/i.test(sentence)) ||
    options.every((o) => /\p{L}{2}\s*\/\s*\p{L}{2}/u.test(o));
  const values =
    options.every((o) => VALUE.test(o) && o.split(/\s+/).length < 6) &&
    !lines.some((b) => b.parts.some((p) => p.type === 'image'));
  if (endsAsking(sentence) && !parts && !oneAnswer) {
    const own = (item: RegExp) => options.every((o) => item.test(o));
    const says = sentence.toLowerCase();
    const twoWay =
      TWO_WAY.test(sentence) &&
      /\bor\b/i.test(sentence) &&
      !options.some((o) => says.includes(o.toLowerCase().replace(/\W+$/, ''))); // "Is it a noun or a verb?" over "a) run"
    const open =
      (saysNoMore(sentence) || (OF_SENTENCE.test(sentence) && own(SENTENCE))) &&
      last < 1 &&
      !shown &&
      !pictured &&
      !own(SAYS_WHERE) &&
      (!values || ASKS_OF_NUMBERS.test(sentence));
    if (own(EITHER_OR) || (own(ITEM) && !/\bwhich\b|\border\b/i.test(sentence)) || twoWay || open)
      return { are: 'parts', sure: false };
  }
  if ((one || oneAnswer) !== parts) return sure(parts ? 'parts' : 'choices');

  const answers =
    !LONG.test(sentence) &&
    (values ||
      (order ? (shown || GIVEN.test(asked)) && !/:$/.test(asked) : !/[.!:]["”’)]*$/.test(asked)) ||
      (MARKS.test(sentence) && !options.some((o) => /[.!?]["”’)]*$/.test(o))));
  return { are: answers && !parts ? 'choices' : 'parts', sure: false };
}

/** The lettered lines whose question is block `i`. */
function lettersBelow(blocks: Block[], i: number): Run | undefined {
  let k = i + 1;
  while (k - i < MOST && (isFigure(blocks[k]) || isReading(blocks[k]))) k++;
  const run = lettersAt(blocks, k);
  return run?.question === i ? run : undefined;
}

/**
 * What to ask the teacher about the lettered lines under block `i`, when the rules cannot tell. Nothing for steps and facts,
 * which get no box either way.
 */
export function unclearLetters(blocks: Block[], i: number): Problem['letters'] {
  const run = lettersBelow(blocks, i);
  if (!run || run.sure || run.lines.length < 2) return;
  const { lines } = run;
  if (run.are === 'parts' && !asks(words(blocks[i] as TextBlock)) && !lines.some((b) => b.answer)) return;
  const first = label(lines[0]);
  const letter = () =>
    run.count > lines.length ? String.fromCharCode(first.charCodeAt(0) + run.count - 1) : lines.map(label).toSorted().at(-1)!; // c) may stand next to a)
  const last = Number(first) ? run.count : letter();
  const sign = /^\(?[\p{L}\d]\)/u.test(lines[0].list?.text ?? words(lines[0])) ? ')' : '';
  return { range: `${first}${sign} ${run.count === 2 ? 'and' : 'to'} ${last}${sign}`, guess: run.are };
}

/** One of the things to choose from under a question. */
export const isOption = (blocks: Block[], i: number): boolean => {
  const b = blocks[i];
  if (!b || b.kind === 'table' || b.kind === 'heading') return false;
  const text = words(b);
  const above = blocks[i - 1];
  if (!numbered(b) && ((TICKS.test(text) && !asks(text)) || ONLY_PAIR.test(text))) {
    if (!above || above.kind === 'table') return false;
    if (TICKS.test(text)) return numbered(above) || asks(words(above)); // "□ Yes □ No" under its question
    // "True / False" under "What is a mammal?" or over "1. The sun is hot." starts the next part.
    if (sectionTitle(above) || isSum(above) || isStated(above) || lettersAt(blocks, i - 1)?.are === 'choices') return false;
    return asks(bare(above))
      ? TWO_WAY.test(bare(above))
      : !DO.test(bare(above)) &&
          !pairBelow(blocks, i) &&
          (numbered(above) || !(isQuestionItem(blocks, i + 1) || asksInside(blocks[i + 1])));
  }
  return isStatement(blocks, i) || lettersAt(blocks, i)?.are === 'choices';
};

const isShown = (b: Block | undefined) => b?.kind === 'picture' || b?.kind === 'equation';
/** "4." over a picture or an equation: together they are one question, like "4. [picture]" in one line. */
export const isNumberOnly = (blocks: Block[], i: number): boolean =>
  isQuestionItem(blocks, i) && isAlone(blocks[i] as TextBlock) && isShown(blocks[i + 1]);

/** "1. ____", a picture, "2. ____", a picture: there every picture stands under its place, and has none after it. */
export function picturesLast(blocks: Block[], i: number): boolean {
  const alternates = (b?: Block, next?: Block) =>
    !!b &&
    !!next &&
    [b, next].every((one) => one.kind === 'picture' || isLine(one)) &&
    (b.kind === 'picture') !== (next.kind === 'picture');
  let [from, to] = [i, i];
  while (i - from < FAR && alternates(blocks[from - 1], blocks[from])) from--;
  while (to - i < FAR && alternates(blocks[to], blocks[to + 1])) to++;
  return from < to && isLine(blocks[from]) && blocks[to].kind === 'picture' && (to - from > 1 || numbered(blocks[from]));
}

const pointsDown = (text: string) => /\b(?:below|this|these|following)\b/i.test(text) || NO_OBJECT.test(text);

/** The block a box belongs to: the box sits after the last option or the equation, but answers the question above it. */
export function questionFor(blocks: Block[], i: number): TextBlock {
  const run = lettersAt(blocks, i);
  if (run && (run.are === 'choices' || (run.lines.length === 1 && run.count > 1))) return blocks[run.question] as TextBlock; // "a) 3x     b) 5x" shares a box
  if (isShown(blocks[i]) && isNumberOnly(blocks, i - 1)) return blocks[i - 1] as TextBlock;
  let at = i;
  // Pictures or equations under each other are all tasks, or none but maybe the last, so not each one is asked.
  const task = (k: number) => (i - k < 2 || blocks[k].kind !== blocks[k + 1].kind) && isTask(blocks, k);
  while (at > 0 && !task(at) && (isShown(blocks[at]) || isOption(blocks, at)) && blocks[at - 1].kind !== 'table') at--;
  const above = blocks[at] as TextBlock;
  // A picture may be a question itself. Then the line above it has nothing to do with it.
  return blocks[i].kind === 'picture' && !pointsDown(bare(above)) && !asks(words(above)) ? (blocks[i] as TextBlock) : above;
}

const isQuestionItem = (blocks: Block[], i: number) => numbered(blocks[i]) && !isOption(blocks, i);
const PART_MARK = /^(?:[IVX]+|[A-Z])$/;
const isRoman = (mark: string) => /^[IVX]+$/.test(mark);
const isPart = (b: Block | undefined) => !!b && b.kind !== 'table' && !!b.part;
/** "Question 1" or "4. (2 points)" with its words on the next line. */
const isAlone = (b: TextBlock) => !hasBlank(b) && !withoutPoints(bare(b));
/** Where the numbered question above line `i` stands, or the title of something new. */
function itemAbove(blocks: Block[], i: number): number {
  let k = i - 1;
  while (k >= 0 && i - k < FAR && !startsNew(blocks[k]) && !isQuestionItem(blocks, k)) k--;
  return k;
}
/** "Explain how you know.", "Why?" or "Justify your answer.", but not "Explain your answers." over a list. */
const FOLLOW_UP =
  /^(?!.*\b(?:answers|each|every|below|following)\b)(?:why\b|how (?:do|did|can) you know\b|(?:explain|justify|defend|support)(?:\W*$|\b.{0,40}\b(?:you|your|it|this)\b)|give .{0,20}\breasons?\b)/i;
/** "How do you know?" and "Is it larger?" ask about the question before them. */
export const POINTS_BACK =
  /\b(?:your|it|its|this|these|those|they|them|their|he|she|his|her|another|same)\b|\b(?:why|know|example|you see)\W*$/i;
/**
 * "Draw an array." between "1. What is 5 x 3?" and "2. What is 4 x 2?", which asks something itself. "Write the plural." over "2.
 * dog" is for the lines below.
 */
function isBetween(blocks: Block[], i: number): boolean {
  const [b, over, next] = [blocks[i], blocks[itemAbove(blocks, i)], blocks[nextItem(blocks, i)]] as TextBlock[];
  return (
    asksOnItsOwn(b) &&
    !PROBLEMS.test(words(b)) &&
    numbered(over) &&
    numbered(next) &&
    place(next) === place(over) + 1 &&
    asks(bare(next)) &&
    !speaksOfList(bare(next))
  );
}
/**
 * The numbered question that a line without a number belongs to: "Explain how you know." between 1 and 2, and all that stands
 * under "Question 1" alone.
 */
export function goesOnWith(blocks: Block[], i: number): TextBlock | undefined {
  const b = blocks[i];
  if (b?.kind !== 'paragraph' || numbered(b) || startsNew(b)) return;
  const over = blocks[itemAbove(blocks, i)] as TextBlock | undefined;
  if (!over || !numbered(over) || over.part) return;
  return isAlone(over) ||
    FOLLOW_UP.test(words(b)) ||
    ((endsAsking(words(b)) || POINTS_BACK.test(words(b))) && isBetween(blocks, i))
    ? over
    : undefined;
}
/**
 * "Part 2: True or false?" over "____ 1. A whale is a fish." is the title of a part. "Part 2: Why did they leave?" with room
 * under it, or with nothing to answer there, is a question.
 */
const isPartTitle = (blocks: Block[], i: number) =>
  hasPart(blocks[i]) &&
  !isRoomy(blocks[i]) &&
  blocks.slice(i + 1, nextItem(blocks, i) + 1).some((b) => (numbered(b) || asksFor(b)) && !hasPart(b));
/** Numbered questions right below that line `i` stands over, not the next part of the sheet. */
const listBelow = (blocks: Block[], i: number) =>
  isQuestionItem(blocks, i + 1) &&
  !isPart(blocks[i + 1]) &&
  !(PART_MARK.test(label(blocks[i + 1] as TextBlock)) && isPart(blocks[i - 1])) &&
  !goesOnWith(blocks, i);
/** A table with numbered questions in it. */
const asksInside = (b: Block | undefined) => b?.kind === 'table' && b.rows.flat().some(([first]) => numbered(first));
/**
 * How to answer the questions of a list: "Write the correct letter.", "Write an equation.", "Draw a picture to help you.",
 * "Explain your thinking." Not "Write a letter to a friend."
 */
const HOW_TO =
  /\b(?:equations?|(?:complete|full|number) sentences?|the (?:\w+ )?(?:letters?|words?|numbers?)|your (?:\w+ )?(?:work|thinking|reasoning)|how you (?:know|got)|(?:to|and|then) (?:solve|help|show|match))\b/i;
/**
 * Over a list, "Which word rhymes?", "How many syllables?", "Noun or verb?", "What comes next?" or "What would you do?" asks
 * about each line of it.
 */
const OF_ITEMS =
  /\b(?:words?|numbers?|letters?|syllables?|sentences?|statements?|signs?|mistakes?|ideas?|or)\b|\b(?:next|this|am I|(?:do|would|can|did) you \w+)\?/i;
/**
 * "Explain why rivers flood." or "Write a paragraph about rivers." says what it is about, "Write the meaning." and "Write how
 * many." do not.
 */
const SAYS_WHAT = /\b(?:why|how(?! (?:many|much)\b)|about)\s+\w/i;
/**
 * A question or an order over a list with numbers, or over a table with them, is for that list when it needs it: "Answer the
 * questions.", "Write an equation.", "What is the plural?" over "1. child".
 * "What do you already know about rivers?" asks something of its own, and so does any line with room under it.
 */
function standsAlone(blocks: Block[], i: number): boolean {
  // "Write a story about a dragon. Use complete sentences.": only its first sentence says what to do
  const text = undirected(words(blocks[i] as TextBlock))
    .split(/(?<=[.?!])\s+/)
    .filter((s, k) => !k || !/^(?:please )?(?:use|write in|answer in|be sure|make sure|remember)\b/i.test(s))
    .join(' ');
  const next = blocks[i + 1];
  const asking = endsAsking(text);
  const own = OWN.test(text);
  if (
    !(own || wantsWords(text)) ||
    [EACH, TRUE_FALSE, GENERAL, PROBLEMS].some((points) => points.test(text)) ||
    (!asking && (speaksOfList(text) || HOW_TO.test(text)))
  )
    return false;
  if (isRoomy(blocks[i])) return true;
  if (saysNoMore(text) || OF_SENTENCE.test(text)) return false;
  const item = next.kind === 'table' ? next.rows.flatMap(linesIn).find(numbered) : next;
  const asksToo =
    isSum(item) ||
    (own && !!item && hasBlank(item)) ||
    (!!item && asks(bare(item as TextBlock)) && !NO_OBJECT.test(bare(item as TextBlock))); // so the list has questions of its own
  if (asking && !asksToo && !!item && /[^.?!:]\s*\uFFFC\W*$/.test(words(item as TextBlock))) return false; // "How many are left?" over "1. 8 apples, 3 eaten ____"
  return asksToo || ((asking || SAYS_WHAT.test(text)) && !OF_ITEMS.test(text));
}
// Orders that the rules above do not know, but that end in something to hand in: not "Use the word bank.", but "Use both words in
// one sentence."
const TASK = starts(
  'unscramble|decode|rank|provide|recommend|construct|locate|fix|respond to|argue (?:for|against)|think of|substitute|(?:pick|cite) (?:an?|one|two|three)|(?:rate|edit|mark|guess) (?:the|this|each)|research an?|add|subtract|multiply|divide|count|classify|sort|order|arrange|interpret|infer|reflect|create|design|brainstorm|paraphrase|restate|retell|reduce|express|shade|trace|spell|annotate|highlight|cross out|decide|change|quote|make(?! sure)|measure|record|copy|colou?r|complete|use(?=\\b.*\\bin (?:a|one|two|your own) (?:\\w+ )?sentences?)',
);
/** "Use the map to find the distance.", "Read the poem and summarize it.", but not "You will learn to write a letter." */
const THEN_ASKS = new RegExp(`^(?:use|read|look|study|listen|watch|refer|work|cut|take|collect)\\b.*${LATER.source}`, 'i');
/** "Bonus: …" announces a task, whatever it says. */
const EXTRA = /^(?:bonus|extra credit|challenge|exit (?:ticket|slip))\b.{0,20}?[:–—-]\s*\S/i;
/** "How many are left", "Is 17 prime or composite" */
const NO_MARK =
  /(?:^|[.?!:]\s+)(?:(?:what|why|how|which|who|whose|when|where)\s+(?:[\w-]+\s+){0,2}?(?:is|are|was|were|do|does|did|can|could|will|would|should|has|have|had)\s|(?:is|are|was|were|do|does|did|can|could|would|should|has|have)\s+(?:[\w-]+\s+)+[\w-]+)[^.?!:]*$/i;
/** "Dogs can fly.   Real   Make-believe" or "A   S   N   A square is a rectangle.", with one tab for every wide gap. */
const OFFERS = /[.?!]["”’)]*\s+[^\s/]{1,15}(?:\s*[\t/]\s*[^\s/]{1,15}){1,3}$|^(?:[^\s/]{1,15}\t){2,4}(?:[^\s/]+ ){2,}\S*[.?!]$/;
/** "Hypothesis:" */
const isBareLabel = (b: Block | undefined) =>
  b?.kind === 'paragraph' &&
  !numbered(b) &&
  /^[^.?!:]{2,40}:$/.test(words(b)) &&
  !FORM_LINE.test(words(b)) &&
  !/^(?:procedure|steps?|methods?|directions?|instructions?|note)\b/i.test(words(b));
/** "Hypothesis:" or "My favorite color is" with nothing after it, not even on the next line. */
function isUnfinished(blocks: Block[], i: number): boolean {
  const next = blocks[i + 1];
  const isOpen = (b?: Block) =>
    b?.kind === 'paragraph' && !numbered(b) && !hasBlank(b) && /\s\S*[\p{L})]$/u.test(words(b)) && OPEN.test(words(b));
  return [isBareLabel, isOpen].some(
    (left) => left(blocks[i]) && (!next || startsNew(next) || isQuestionItem(blocks, i + 1) || left(next)),
  );
}
/** "Summary", "Today I learned" or "Hypothesis:", but not "Materials: 3 beakers" or "The sun is hot." */
const LABEL_ONLY = /^[^.?!:\uFFFC]{2,60}:?$/;
const isLabel = (b: Block) => b.kind !== 'table' && LABEL_ONLY.test(bare(b)) && !isForm(b) && !WORD_BANK.test(words(b));
/**
 * Such a label, or "Show your work.", with room under it that is for nothing else. A first line with room is the title of the
 * sheet, unless the next one has room too.
 */
function hasOwnRoom(blocks: Block[], i: number): boolean {
  const [b, next] = [blocks[i] as TextBlock, blocks[i + 1]];
  if (!isRoomy(b)) return false;
  const ends = !next || startsNew(next) || isLabel(next) || ((b.space ?? 0) > 3 && !hasPart(b) && isQuestionItem(blocks, i + 1)); // four empty lines over a question are no gap
  if (SHOWS_WORK.test(bare(b))) return ends || isQuestionItem(blocks, i + 1);
  return (
    isLabel(b) &&
    ends &&
    ((!!next && isLabel(next) && isRoomy(next)) || !blocks.slice(0, i).every((above) => above.kind !== 'table' && isForm(above)))
  );
}
/** A picture, a table or a row of words to choose from, as it stands between directions and their list. */
const isBank = (b: Block | undefined) =>
  isFigure(b) ||
  (b?.kind === 'paragraph' &&
    !numbered(b) &&
    !hasBlank(b) &&
    (/^word (?:bank|box)\b/i.test(words(b)) || even(words(b)).split('\t').length > 2));
/** "Show your work", "Round all answers", "Choose the best answer", but not "Describe your work at home." */
const RULE =
  /^(?:please\s+)?(?:show|round|give|box|circle|underline|check|state|leave|express|choose|select|solve|answer|compare|discuss|write)\s+(?:your (?:\w+ ){0,2}(?:work|steps|thinking|reasoning|answers?|units)|all (?:your )?(?:work|answers|problems|questions)|each (?:step of your work|answer|question|problem|equation)|the (?:best|correct|right) answer)\b/i;
/**
 * "Show all work. No calculators!" says how to answer the questions below, also when "Part A" or more directions stand between.
 */
function isRule(blocks: Block[], i: number, text: string): boolean {
  let k = i + 1;
  while (blocks[k] && (sectionTitle(blocks[k]) || isReading(blocks[k]))) k++;
  const sentences = text.split(/(?<=[.?!])\s+/);
  return (
    !!blocks[k] &&
    (isQuestionItem(blocks, k) ? k > i + 1 : asksFor(blocks[k])) &&
    sentences.some((s) => RULE.test(s)) &&
    sentences.every((s) => !/[?:]/.test(s) && (RULE.test(s) || !asks(s) || NO_OBJECT.test(s)))
  );
}
/**
 * "Read page 12. Answer the questions." is only something to do. "Read page 12. Explain why plants need light." asks for words,
 * too.
 */
function isDoing(text: string): boolean {
  const [first, ...later] = text.split(/(?<=[.!])\s+/);
  return (
    DO.test(first) &&
    (/\b(?:each|every)\b/i.test(first) ||
      !later.some(
        (s) =>
          QUESTION_MARK.test(s) ||
          (ORDER.test(s) &&
            ![DO, HOUSEKEEPING, RULE, /^(?:please )?(?:answer|write) in\b/i].some((rule) => rule.test(s)) &&
            !speaksOfList(s)),
      ))
  );
}
/**
 * A line without a number that asks for something. The rules know too little to give it a box, or there is a doubt about its
 * place.
 */
function mayAsk(blocks: Block[], i: number, b: TextBlock, inTable: boolean): boolean {
  const text = undirected(words(b)).replace(/^[^\p{L}\uFFFC]+(?:[a-z]\W{0,2}\s+(?=\p{Lu}))?/u, ''); // "1 Name a gas.", "1(a) Name a gas." and "① Name a gas." are no numbers to the rules above
  if (
    (b.kind !== 'paragraph' && b.kind !== 'list item') ||
    numbered(b) ||
    isRoom(b) ||
    isPartTitle(blocks, i) ||
    HOUSEKEEPING.test(text) ||
    isDirections(text) ||
    /^(?:please )?answer (?:in|as)\b[^:?]*$/i.test(text)
  )
    return false;
  if ((listBelow(blocks, i) && !isBetween(blocks, i)) || asksInside(blocks[i + 1]) || pairBelow(blocks, i))
    return standsAlone(blocks, i);
  if (isRule(blocks, i, text)) return false;
  if (
    speaksOfList(text) &&
    !QUESTION_MARK.test(text) &&
    isBank(blocks[i + 1]) &&
    blocks[i + 2] &&
    (isQuestionItem(blocks, i + 2) || hasBlank(blocks[i + 2]))
  )
    return false;
  if (lineAsks(blocks, i, b, text) || isUnfinished(blocks, i) || EXTRA.test(text)) return true;
  if (sectionTitle(b) && (!/[.:]\W*$/.test(text) || speaksOfList(text))) return false; // "Solve equations", or "Circle the correct answer." over the questions
  return (
    (ORDER.test(text) && !isDoing(text)) ||
    (!inTable && OFFERS.test(even(text))) ||
    (!inTable &&
      ![CHOOSES, TRUE_FALSE, GENERAL].some((points) => points.test(text)) &&
      [TASK, THEN_ASKS, NO_MARK].some((order) => order.test(text)))
  );
}
/**
 * "Match each word with its meaning." over a table of words has nowhere to say what goes with what, unless the lines after it are
 * for that: "1. ____", but not "1. What is a noun?"
 */
function isMatching(blocks: Block[], i: number): boolean {
  const [b, table, next] = [blocks[i], blocks[i + 1], blocks[i + 2]] as TextBlock[];
  return (
    /^(?:match|connect|draw (?:a )?lines?)\b/i.test(bare(b)) &&
    (table as Block)?.kind === 'table' &&
    !hasBlank(table) &&
    !asksInside(table) &&
    !((numbered(next) || (!!next && hasBlank(next))) && !asks(bare(next)))
  );
}
/**
 * A question that looks like a heading: "1. What is iron?", or "Explain the water cycle." with no place and no other question
 * under it. Over a text, "What is iron?" is its title.
 */
function asksAsHeading(blocks: Block[], i: number): boolean {
  const b = blocks[i];
  if (b.kind !== 'heading') return false;
  const asking = endsAsking(words(b));
  if (asking && (b.list || TYPED_LABEL.test(words(b)))) return true;
  if (!asking && !(/\.\W*$/.test(words(b)) && ORDER.test(bare(b)))) return false;
  let k = i + 1;
  while (
    k < blocks.length &&
    k - i < FAR &&
    !(blocks[k].kind === 'heading' || asksFor(blocks[k]) || numbered(blocks[k]) || (!asking && (blocks[k] as TextBlock).answer))
  )
    k++;
  const next = blocks[k];
  return asking ? k === i + 1 && (!next || (next.kind === 'heading' && next.level <= b.level)) : !next || next.kind === 'heading';
}
/** Statements with "T   F" stand below. In a table only for a line that speaks of them. */
function pairBelow(blocks: Block[], i: number): boolean {
  const [line, next] = [blocks[i], blocks[i + 1]];
  if (next?.kind !== 'table') return !!next && hasPair(words(next));
  return (
    line.kind !== 'table' &&
    [TRUE_FALSE, CHOOSES, EACH].some((points) => points.test(words(line))) &&
    next.rows.some((row) => pairInRow(row) || row.some(([first]) => !!first && first.kind !== 'table' && hasPair(words(first))))
  );
}
/** "True / False" or "Circle T or F." right over "The sun is hot." */
function isOverFact(blocks: Block[], i: number): boolean {
  const [b, next] = [blocks[i], blocks[i + 1]];
  if (b.kind !== 'paragraph' || numbered(b) || next?.kind !== 'paragraph' || numbered(next) || !isFact(words(next))) return false;
  return (
    (isPair(b) || (TRUE_FALSE.test(words(b)) && !isStated(b) && !endsAsking(words(b)))) &&
    !isOption(blocks, i) &&
    !pairBelow(blocks, i)
  );
}

function wantsAnswer(blocks: Block[], i: number, lead: string): boolean {
  const b = blocks[i];
  if (b.kind === 'table' || hasBlank(b) || (b.kind === 'heading' && lettersBelow(blocks, i)?.are !== 'choices')) return false;
  if (b.kind === 'equation' || b.kind === 'picture')
    return isTask(blocks, i) && !hasBlank(blocks[i + 1] ?? b) && !picturesLast(blocks, i);
  const text = bare(b);
  if ((isAlone(b) && !isNumberOnly(blocks, i)) || (HOUSEKEEPING.test(text) && !lettersAt(blocks, i)) || WORD_BANK.test(text))
    return false; // "a) I can swim." to translate is no goal
  return (numbered(b) ? itemAsks(blocks, i, b, text, lead) : lineAsks(blocks, i, b, text)) && !spaceBelow(blocks, i);
}

function lineAsks(blocks: Block[], i: number, b: TextBlock, text: string): boolean {
  const run = lettersBelow(blocks, i);
  if (run) return run.are === 'choices' || hasPair(text);
  if (isNote(b) || isPartTitle(blocks, i) || isRule(blocks, i, text)) return false;
  const over = goesOnWith(blocks, i);
  if (over && !isAlone(over)) return true;
  if (
    (listBelow(blocks, i) || isTask(blocks, i + 1) || (!isEquation(b) && isOneOfSeveral(blocks, i + 1))) &&
    !(isRoomy(b) && standsAlone(blocks, i))
  )
    return hasPair(text) && !asks(text); // directions above a list of questions
  if (hasPair(text) || isOption(blocks, i + 1) || (isPair(b) && blocks.length === 1)) return true; // a pair alone in a table cell
  if (
    TRUE_FALSE.test(text)
      ? pairBelow(blocks, i) || asksInside(blocks[i + 1]) || isOverFact(blocks, i)
      : pairBelow(blocks, i) && !endsAsking(text)
  )
    return false;
  if (
    endsAsking(text) ||
    isSum(b) ||
    (isOneOfSeveral(blocks, i) && !/[\p{L}=]/u.test(text)) ||
    UNKNOWN.test(text) ||
    HINT.test(text) ||
    (TICKS.test(text) && !/^[□▢⬜⬚☐[\]\s]+(?:I|we)\b/i.test(text))
  )
    return true; // "□ I used capital letters □ I used full stops" is for the student alone
  if (
    sectionTitle(b) ||
    isDirections(text) ||
    asksInside(blocks[i + 1]) ||
    !/[.:]["”)]*$/.test(text) ||
    /\b(?:each|following|questions|below)\b/i.test(text)
  )
    return false;
  return THEN_WRITE.test(text) || (ORDER.test(text) && !isDoing(text) && !/\banswers?\b/i.test(text));
}

/**
 * What stands over steps to follow or rules to keep: "Procedure", "Lab Safety Rules", "How to make slime". "2. Label two cups."
 * is no question there, so the teacher is asked.
 */
const STEPS =
  /^\W*(?:(?:[\p{L}’']+\s+){0,3}(?:procedures?|steps?|methods?|recipe|rules?|instructions|what to do)\W*$|how to\b)/iu;
function itemAsks(blocks: Block[], i: number, b: TextBlock, text: string, lead: string): boolean {
  if (lettersBelow(blocks, i)?.are === 'choices' || isOption(blocks, i + 1)) return true;
  if (isStated(b)) return true; // also over "a) Explain why."
  if (hasParts(blocks, i, b)) return false;
  if (!text) return !blocks.slice(i + 1, nextItem(blocks, i)).some((line) => line.kind === 'table' || asks(words(line))); // "4." and its picture, with nothing else asked under it
  const run = lettersAt(blocks, i);
  if (STEPS.test(lead) && !run && !endsAsking(text)) return false;
  const question = run && (blocks[run.question] as TextBlock);
  if (question?.letters === 'parts' || asks(text) || TRUE_FALSE.test(text)) return true;
  if (DO.test(text)) return false;
  return (
    !/[.!]$/.test(text) ||
    TRUE_FALSE.test(lead) ||
    (question ? asks(words(question)) : ORDER.test(lead) || (endsAsking(lead) && EACH.test(lead)))
  ); // "What is wrong with these sentences?"
}

/**
 * The number of the first line above or below that has one, also inside a table. The letters of choices and parts do not count.
 */
function numberNear(blocks: Block[], i: number, step: 1 | -1): string {
  let k = i + step;
  while (blocks[k] && !asksInside(blocks[k]) && (!numbered(blocks[k]) || lettersAt(blocks, k))) k += step;
  const b = blocks[k];
  const line = b?.kind === 'table' ? b.rows.flat().find(([first]) => numbered(first))![0] : b;
  return line ? label(line as TextBlock) : '';
}
/** "Which is a metal?" asks for an answer, "True or false?" only says how to answer. */
const isAsked = (b: TextBlock) => asksOnItsOwn(b) || (endsAsking(bare(b)) && !TRUE_FALSE.test(bare(b)));
/** "The sun is hot.", but not "Read the text." or "Circle the best answer." */
const isFact = (text: string) => /\S\s+\S+\s+\S+\s*[.!]$/.test(text) && !DO.test(text) && !speaksOfList(text);
/** "II. Short answer", but not "II. What is salt?" or "II. The sun is hot." */
const isTitle = (b: TextBlock) => isDirections(bare(b)) || (!isAsked(b) && !isStated(b) && !isFact(bare(b)));
/**
 * "A. Underline the verb." over "1. She runs.", which asks nothing without it. Not over "1. ____", nor "A. Name a river." over
 * "1. Why is it cold?"
 */
function isOverItems(blocks: Block[], i: number): boolean {
  const [b, k] = [blocks[i] as TextBlock, nextItem(blocks, i)];
  const item = blocks[k] as TextBlock;
  return (
    !isStated(b) &&
    (!endsAsking(bare(b)) || EACH.test(bare(b))) &&
    numbered(item) &&
    /^\d/.test(label(item)) &&
    !isAlone(item) &&
    !isRoom(item) &&
    !asks(bare(item)) &&
    !blocks.slice(i + 1, k).some(asksFor)
  );
}
/**
 * Marks the titles of parts that have a number: "II. Short answer" over questions 4 to 6, "B. Essay" over one task, or "3. True
 * or false?" over its list.
 */
function markParts(blocks: Block[]): void {
  // The letters of choices do not count.
  const marks = blocks.map((b, i) =>
    numbered(b) && PART_MARK.test(label(b as TextBlock)) && !lettersAt(blocks, i) ? label(b as TextBlock) : '',
  );
  const follows = (one = '', other = '') =>
    isRoman(one) === isRoman(other) && (isRoman(other) || other.charCodeAt(0) === one.charCodeAt(0) + 1);
  const outlines: number[][] = []; // the lines "A. …", "B. …", "C. …" of a sheet, or "I. …", "II. …"
  for (const [i, b] of (blocks as TextBlock[]).entries()) {
    const next = blocks[i + 1];
    if (
      numbered(b) &&
      !isStated(b) &&
      (TRUE_FALSE.test(bare(b)) ? pairBelow(blocks, i) || asksInside(next) : next?.kind === 'table' && pairBelow(blocks, i))
    )
      b.part = true;
    if (!marks[i] || follows(marks[i - 1], marks[i])) continue; // "B. diffusion" right under "A. osmosis" is a question
    const outline = outlines.at(-1);
    if (outline && follows(marks[outline.at(-1)!], marks[i])) outline.push(i);
    else outlines.push([i]);
  }
  for (const outline of outlines) {
    const first = marks[outline[0]];
    const stands = outline.map((i) => {
      const [next, below] = [blocks[i + 1], numberNear(blocks, i, 1)];
      // Not "Describe it." under "A. osmosis".
      const task =
        !!next &&
        next.kind !== 'table' &&
        !numbered(next) &&
        isAsked(next) &&
        !/\b(?:it|its|this|them|their)\b/i.test(words(next).split(/\band\b/i)[0]);
      return { over: /^\d/.test(below), sure: task || below === '1' || (isRoman(first) && below === 'A') };
    });
    // One of them shows it for all. "A. osmosis" between questions 4 and 5 is only a part of 4, but "C. Vocabulary" there is not.
    const known =
      !/^[AI]$/.test(first) ||
      stands.some(({ sure }) => sure) ||
      outline.slice(1).some((i) => /^\d/.test(numberNear(blocks, i, -1)));
    outline.forEach((i, k) => {
      if (known && (stands[k].over || stands[k].sure) && (isTitle(blocks[i] as TextBlock) || isOverItems(blocks, i)))
        (blocks[i] as TextBlock).part = true;
    });
  }
}

/** Where the next numbered line or title stands. */
function nextItem(blocks: Block[], i: number): number {
  let k = i + 1;
  while (k < blocks.length && k - i < FAR && !numbered(blocks[k]) && !sectionTitle(blocks[k])) k++;
  return k;
}

/** Its parts a) b) c) get the boxes, also when they stand in a table. */
function hasParts(blocks: Block[], i: number, b: TextBlock): boolean {
  if ((!isEquation(b) && (isTask(blocks, i + 1) || isOneOfSeveral(blocks, i + 1))) || lettersBelow(blocks, i)?.are === 'parts')
    return true; // equations under each other are no parts of the first
  if ((EACH.test(words(b)) && asksInside(blocks[i + 1])) || b.part) return true;
  const k = nextItem(blocks, i);
  if (!numbered(blocks[k])) return false;
  const next = blocks[k] as TextBlock;
  if (b.list && next.list && next.list.level > b.list.level) return true;
  if (/^i$/i.test(label(next))) return !/^h$/i.test(label(b));
  if (lettered(b)) return !lettered(next) && k === i + 1 && EACH.test(words(b)); // "B. Balance each equation." over questions 4 to 6
  return lettered(next) && /^a$/i.test(label(next));
}

/**
 * Whether question `i` stands in a row of questions that each have a sentence with a blank under them, or at least one more
 * question comes after the blank in line `k`.
 */
function isInRow(blocks: Block[], i: number, k: number): boolean {
  const b = blocks[i] as TextBlock;
  if (!numbered(b))
    return [blocks[i - 2], blocks[k + 1]].some(
      (other, last) => !!other && other.kind === 'paragraph' && asks(words(other)) && (last === 1 || hasBlank(blocks[i - 1])),
    );
  const [over, under] = [itemAbove(blocks, i), nextItem(blocks, k)];
  const follows = (one?: Block, other?: Block) => {
    if (!numbered(one) || !numbered(other) || isPart(other)) return false;
    const [from, to] = [one, other].map((line) => place(line as TextBlock));
    return to === from + 1 || (isLetter(one) && !isLetter(other) && to > 1); // 4 after b)
  };
  return follows(b, blocks[under]) || (follows(blocks[over], b) && blocks.slice(over + 1, i).some(hasBlank));
}
const POINTS_UP = /^(?:because|so|yes|no|it|its|this|that|these|those|they|their|he|she|his|her|the answer)\b/i;
/**
 * Whether the answer to question `i` goes on a line, in a table or in a blank below it. A blank in a sentence right after the
 * last question
 * may also start something new. Then it is 'maybe', and the teacher has to look.
 */
function spaceBelow(blocks: Block[], i: number): 'sure' | 'maybe' | undefined {
  const b = blocks[i] as TextBlock;
  if (isStated(b)) return blocks[i + 1] && isLine(blocks[i + 1]) ? 'sure' : undefined; // "Correction: ____" is no place for T or F
  const text = bare(b);
  const [long, step] = [LONG.test(text), isDoing(text)];
  let apart = false; // "Iron is a metal." stands between them
  for (let k = i + 1; k < blocks.length && (numbered(b) || k - i < FAR); k++) {
    // the next number ends the search for a numbered one
    const later = blocks[k];
    if (isLine(later)) return 'sure';
    if (long && isRoomy(later)) return; // the empty paper under "Dear ____," or "Title: ____" is the place, and no line that comes after it
    if (lettersAt(blocks, k)?.are === 'choices') continue; // "d) other: ____" has no room for the other choices
    if (
      (startsNew(later) && !(k === i + 1 && /^word (?:bank|box)\b/i.test(words(later as TextBlock)))) ||
      isQuestionItem(blocks, k)
    )
      return;
    if (later.kind === 'table' ? !hasBlank(later) : isOption(blocks, k)) continue;
    const said = later.kind === 'table' ? '' : even(words(later));
    if (FORM_LINE.test(said) || (!step && /\?\s*\uFFFC/.test(said))) return; // "Who did it? ____" is the space of "Read the text.", not of "What happened?"
    if (hasBlank(later) && !(long && later.kind !== 'table')) {
      if (later.kind !== 'paragraph' && isOption(blocks, i + 1)) return; // something new after the choices
      // The cells of a chart are not surely the place for "Why did the Nile flood?"
      if (later.kind === 'table' && !isLines(later) && wantsWords(text) && !isForTable(text) && !namesCells(text, later))
        return apart || isRoomy(b) ? undefined : 'maybe';
      // The place is surely for it when the next question comes after that, or when it says so: "Speed: ____ m/s", "Because
      // ____".
      const labelled = /^(?:\S+\s+){0,3}\S*\s*[:=]\s*\uFFFC|^\S*\s*\uFFFC/.test(said);
      const says =
        later.kind === 'table'
          ? FIGURE.test(text) || long || isLines(later) || (!apart && !endsAsking(text))
          : !apart && (labelled || POINTS_UP.test(said) || speaksOfList(text));
      return step || says || isInRow(blocks, i, k) ? 'sure' : apart && !labelled ? undefined : 'maybe';
    }
    if (asks(said))
      return HOUSEKEEPING.test(said) && blocks.slice(k + 1, k + 2).some((line) => isLine(line) || isLines(line))
        ? 'sure'
        : undefined; // "Show your work." above the line
    apart ||=
      later.kind === 'paragraph' && !!said && !isNote(later) && !DO.test(said) && !/:\W*$/.test(said) && !isShown(blocks[k - 1]); // a picture may have a line of words under it
  }
}
/**
 * "Rain is ____." under a question with a place of its own starts something new, and does not go by the number of that question.
 */
export function isApart(blocks: Block[], i: number): boolean {
  const b = blocks[i];
  if (b.kind === 'table' || !hasBlank(b) || isRoom(b) || isOption(blocks, i)) return false;
  const at = itemAbove(blocks, i);
  const over = blocks[at] as TextBlock;
  return (
    numbered(over) &&
    !isAlone(over) &&
    !hasBlank(over) &&
    !QUESTION_MARK.test(words(b)) &&
    spaceBelow(blocks, at) !== 'sure' &&
    !isInRow(blocks, at, i)
  );
}

/**
 * A row without what its words are matched with: "a. how water moves" next to "1. osmosis" asks nothing itself, also when each
 * cell has a list of them. A blank shows which side it is.
 */
export function withoutMatches(row: Block[][]): Block[][] {
  const [letters, more] = row.filter(
    (cell) => cell.length && cell.every((b) => isLetter(b) && !isSum(b) && !ORDER.test(bare(b)) && !QUESTION_MARK.test(bare(b))),
  );
  const word = (b: Block) =>
    numbered(b) && !(ORDER.test(bare(b as TextBlock)) && /[\s.]/.test(bare(b as TextBlock))) && !isLetter(b); // "1. compare", but not "1. Solve for x."
  const matched = letters && !more && row.some((cell) => cell.filter(word).length > (letters.length > 1 ? 1 : 0)); // a), b) and c) next to one question are its choices
  return matched ? row.filter((cell) => (cell === letters) === letters.some(hasBlank)) : row;
}

/**
 * The words of a table that only sets out what to match: "humble | A. to grow weak", maybe with a place in the row. The letters
 * run down
 * one column and the words beside them have none, so the answer goes next to the words.
 */
function toMatch({ rows }: TableBlock): { word: TextBlock; place: boolean }[] {
  const from = rows.findIndex((row) => row.some(([line]) => isLetter(line)));
  const pairs = from < 0 || from > 1 ? [] : rows.slice(from); // over them may stand the names of the columns
  const column = pairs[0]?.findIndex(([line]) => isLetter(line));
  const found = pairs.flatMap((row, i) => {
    const [letter, ...more] = row[column] ?? [];
    const others = row.filter((_, c) => c !== column);
    const [[word, next] = [], another] = others.filter((cell) => !cell.every(isPlace));
    const fits =
      isLetter(letter) &&
      !!bare(letter) &&
      !more.length &&
      label(letter).toLowerCase() === String.fromCharCode(97 + i) &&
      !asksFor(letter) &&
      !!word &&
      !next &&
      !another &&
      word.kind !== 'table' &&
      !numbered(word) &&
      !hasBlank(word) &&
      ![ORDER, DO].some((order) => order.test(words(word)));
    return fits ? [{ word: word as TextBlock, place: others.length > 1 }] : [];
  });
  return found.length > 1 && found.length === pairs.length ? found : [];
}

/**
 * For the cells of a table that go on with a question in another cell, that cell: "1. Add." next to "a) 5 + 7 =", or above it.
 */
export function questionsIn(table: TableBlock): Map<Block[], Block[]> {
  const found = new Map<Block[], Block[]>();
  const opened = new Set<Block[]>();
  const above: (Block[] | undefined)[] = []; // for every column the question that goes on under it
  for (const [r, row] of table.rows.entries()) {
    let [beside, before]: (Block[] | undefined)[] = []; // the question in this row, and the one of the letters just before
    const high = (c: number) => table.spans?.[r][c][1] ?? 1;
    const matched = withoutMatches(row) !== row && !row.some((_, c) => high(c) > 1 || isByLetters(table, r + 1, c)); // a cell with more letters under the first one is no pair
    const places = row.filter((cell) => cell.every(isPlace)).length;
    const over = table.rows[r - 1] ?? [];
    let letters = 0;
    for (const [c, cell] of row.entries()) {
      const from = columnOf(table, r, c);
      const goesOn = (question?: Block[]) => {
        for (let k = from; k < columnOf(table, r, c + 1); k++) above[k] = question;
      };
      if (!cell.length && !isEmptyCell(table, r, c)) continue; // left empty by a joined cell or by letters
      if (cell.every(isPlace)) {
        const under = beside
          ? undefined
          : (row.length < over.length ? over : [over[c]]).map((inside) => found.get(inside)).find(Boolean);
        let k = r;
        while (under && found.get(table.rows[k - 1]?.[c]) === under) k--;
        const choices = () =>
          lettersAt([...under!, ...asTable(table.rows.slice(k, r).map((cells) => cells[c]))], under!.length)?.are === 'choices';
        // One "Answer: ____" next to a) and b), or under them, is for their question. Under a part it is for that part.
        const question =
          letters > places || high(c) > 1 ? before : under && (row.length < over.length || choices()) ? under : undefined;
        if (question) found.set(cell, question);
        if (beside) goesOn(beside);
        continue;
      }
      const sign = isSign(row[c - 1] ?? []) ? found.get(row[c - 1]) : undefined; // the question of an "a)" alone before these words
      let question: Block[] | undefined = sign ?? beside ?? above[from] ?? before;
      if (sign) found.set(cell, sign);
      else if (isLetter(cell[0])) {
        if (!question || matched || !(opened.has(question) || /^a$/i.test(label(cell[0])))) continue;
        found.set(cell, question);
        opened.add(question);
        before = question;
        letters += cell.filter(isLetter).length;
      } else {
        const asked: boolean = asksSomething(cell) || (!!beside && isSign(beside)); // "1." may have a cell of its own
        if (!asked && (beside || !cell.some(sectionTitle))) continue; // a picture or "Choose one." between a question and its choices
        if (beside && isSign(beside) && !numbered(cell[0]))
          above.forEach((inside, k) => {
            if (inside === beside) above[k] = cell;
          }); // what stands under "1." goes on with its words
        beside = question = asked ? cell : undefined;
      }
      goesOn(question);
    }
  }
  return found;
}

/** "Is iron a metal? | T   F" is answered where the letters are, and "2. BC = BC | 2. ____" on the line with its number. */
function hasPlaceBeside(row: Block[][], cell: Block[], grid: boolean): boolean {
  if (cell.every(isLine) || pairInRow([cell])) return false;
  if (
    row.some(
      (other) => other.length && other.every(isLine) && (!grid || label(other[0] as TextBlock) === label(cell[0] as TextBlock)),
    )
  )
    return true;
  const cells = row.filter((other) => other.length && !isSign(other));
  return pairInRow([cells[cells.indexOf(cell) + (pairInRow([cells[0] ?? []]) ? -1 : 1)] ?? []]);
}

/**
 * The rows of a table where every question needs a box of its own: not the names of the columns, and not a row with a place to
 * write in it or under it.
 */
function openRows(table: TableBlock, questions: Map<Block[], Block[]>): Block[][][] {
  if (toMatch(table).length) return table.rows.map(() => []); // markQuestions gives them their boxes
  const asked = new Set(questions.values());
  const heads = headsOf(table);
  const grid = isGrid(table);
  const isOpen = (row: Block[][], c: number) =>
    table.rows.some(
      (other, r) => other.length === row.length && (isEmptyCell(table, r, c) || (other[c].length > 0 && other[c].every(isLine))),
    );
  // "1. AB = CD | 1. Given" over "2. BC = BC | 2. ____" is an example: what the other rows leave open is filled in.
  const isExample = (row: Block[][]) =>
    row.some(
      (cell, c) =>
        cell.length > 0 &&
        !cell.some(asksFor) &&
        isOpen(row, c) &&
        row.some(
          (other, k) =>
            k !== c &&
            other.length > 0 &&
            !isSign(other) &&
            (numbered(cell[0])
              ? label(cell[0] as TextBlock) === label(other[0] as TextBlock)
              : numbered(other[0]) || !isOpen(row, k)),
        ),
    );
  let pairs = false; // words to match, and then maybe "c. a rock" with no word next to it
  return table.rows
    .map((row) => {
      const rest = row.some((cell) => questions.has(cell)) ? row : pairs && row.flat().every(isLetter) ? [] : withoutMatches(row);
      pairs = rest !== row;
      return rest;
    })
    .map((rest, r) => {
      const row = table.rows[r];
      const names =
        r <= (table.names ?? 0) && table.rows.length > 1 && !grid && !asksItself(row) && !row.some((cell) => asked.has(cell));
      const next = table.rows[r + 1];
      const below = isSpace(table, r + 1) && next.length >= row.length && heads[r + 1] === r; // the places under the questions are for them
      if (names || below) return [];
      const labels = row.every((cell) => !cell.length || isBareLabel(cell[0])); // not "Materials:" next to "3 beakers"
      if (!row.some((_, c) => isToFill(table, r, c)))
        return isExample(row) ? [] : rest.filter((cell) => !hasPlaceBeside(row, cell, grid) && (labels || !isBareLabel(cell[0])));
      // In "1. … | 2. … | (empty)" the place is for 2, so 1 has none.
      const starts =
        heads[r] === undefined || heads[r] === r
          ? startsIn(row).filter((c) => rest.includes(row[c]) && !questions.has(row[c]))
          : [];
      return starts.flatMap((from, k) => {
        const part = row.slice(from, starts[k + 1]);
        return (placesFirst(table, r) ? isToFill(table, r, from - 1) : part.some((_, c) => isToFill(table, r, from + c)))
          ? []
          : part;
      });
    });
}

const ROOM: Block = { kind: 'paragraph', level: 0, list: null, title: false, parts: [{ type: 'blank', n: 0, raw: '____' }] };
const asTable = (cells: Block[][]): Block[] =>
  cells.length ? [{ kind: 'table', header: false, merged: false, rows: [cells] }] : [];
/**
 * The cells of a table where every question needs a box, each as a list of lines. Its letters in other cells come after them as a
 * table, and then a line when it or its letters have a place in the table already.
 */
export function listsOf(table: TableBlock): Map<Block[], Block[]> {
  const questions = questionsIn(table);
  const open = new Set(openRows(table, questions).flat());
  const lists = new Map(
    Array.from(open).flatMap((cell) => (questions.has(cell) || (questions.size && cell.every(isNote)) ? [] : [[cell, cell]])),
  );
  // Next to "True" and "False" in cells of their own, the box comes after the statement.
  for (const [cell] of table.rows
    .filter(inHalves)
    .flatMap((row) =>
      row.filter((one) => lists.has(one) && !isSign(one) && (isSentence(one) || numbered(one[0]))).map((one) => [one] as const),
    )) {
    const [line, ...more] = cell as TextBlock[];
    const stated: TextBlock = { ...line, parts: [...line.parts, { type: 'text', text: '\tT\tF' }] };
    joinedFrom.set(stated, line);
    lists.set(cell, [stated, ...more]);
  }
  for (const [question, cells] of Map.groupBy(questions.keys(), (cell) => questions.get(cell)!)) {
    if (!open.has(question) && !cells.some((cell) => open.has(cell))) continue;
    const room = [question, ...cells].every((cell) => open.has(cell)) ? [] : [ROOM];
    const all = [...question, ...asTable(cells.filter((cell) => !cell.every(isPlace))), ...room];
    // Only the letters with no place next to them need a box, but all of them tell whether they are choices. A place of the
    // question is not for its parts.
    const left = cells.filter((cell) => open.has(cell));
    lists.set(
      question,
      lettersAt(all, question.length)?.are === 'choices'
        ? all
        : [...question, ...asTable(left), ...(linesIn(left).length > 1 ? [] : room)],
    );
  }
  return lists;
}

/** The line after which the box for question `i` comes: its last choice, or the equation or picture it speaks of. */
function lastOf(blocks: Block[], i: number): number {
  const run = lettersBelow(blocks, i);
  if (run) return run.are === 'parts' || blocks[run.to].kind === 'table' ? i : run.to; // no box can stand after a table
  let end = i;
  while (isOption(blocks, end + 1)) end++;
  const b = blocks[i] as TextBlock;
  if (end > i || b.kind === 'equation' || b.kind === 'picture') return end;
  // Two pictures in a row are for two questions, unless this one speaks of both.
  const joins = (next?: Block) =>
    next?.kind === 'equation' ||
    (next?.kind === 'picture' && !bare(b)) ||
    (next?.kind === 'picture' &&
      pointsDown(bare(b)) &&
      (blocks[end].kind !== 'picture' || /\b(?:these|both|compare)\b/i.test(words(b))));
  while (joins(blocks[end + 1])) end++;
  return end;
}

/**
 * "Which is right? Explain your answer." has more to write than the letter of a choice, "Why did he leave?" over a), b) and c)
 * has not.
 */
const ALSO_EXPLAINS = /(?:^|[.?!]\s+|\band\s+)(?:explain|justify|defend|describe|show)\b|(?:[.?!]\s+|\band\s+)why\b/i;
/** The lines that get a box after them, with the lines of space in it. */
function spaces(blocks: Block[], from = 0, to = blocks.length - 1): Map<number, 1 | 3> {
  const found = new Map<number, 1 | 3>();
  let lead = '';
  let part = ''; // the letter or number of the part that `lead` is the title of
  for (let i = from; i <= to; i++) {
    const b = blocks[i];
    if (b.kind === 'table' || isOption(blocks, i)) continue;
    if (part && PART_MARK.test(label(b)) && isRoman(label(b)) === isRoman(part) && !lettersAt(blocks, i)) lead = ''; // "C. …" is not under "B. Underline the verb."
    if (wantsAnswer(blocks, i, lead)) {
      const last = lastOf(blocks, i);
      const long = last > i && isOption(blocks, last) ? ALSO_EXPLAINS : LONG;
      found.set(last, long.test(b.kind === 'picture' ? lead : bare(b)) ? 3 : 1);
    }
    if ((!numbered(b) || b.part) && b.kind !== 'equation' && b.kind !== 'picture')
      [lead, part] = [words(b), b.part ? label(b) : ''];
  }
  return found;
}

/**
 * The gap before the next question on the same line: "1) x + 4 = 9        2) 2x = 10". It is the place of the one before it, and
 * the last one gets a place too.
 */
const NEXT_NUMBER = /(?<!\s)(?:[ \u00a0]*\t\s*|[ \u00a0]{3,})(?=\(?(\d{1,3})[.)]\s)/g;
function cutQuestions(b: TextBlock): Part[] {
  if (words(b).includes('_')) return b.parts; // "1. c_t   2. d_g": the gaps are the places
  let number = Number(label(b));
  return b.parts.flatMap((part): Part[] => {
    if (part.type !== 'text') return [part];
    let at = 0;
    const cut = Array.from(part.text.matchAll(NEXT_NUMBER)).flatMap(({ 0: gap, 1: next, index }): Part[] => {
      if (Number(next) !== number + 1) return [];
      const before = part.text.slice(at, index);
      [number, at] = [number + 1, index + gap.length];
      return [
        { ...part, text: before },
        { type: 'blank', raw: gap, n: 0 },
      ];
    });
    return at ? [...cut, { ...part, text: part.text.slice(at) }] : [part];
  });
}
const mark = (blocks: Block[], from?: number, to?: number) =>
  spaces(blocks, from, to).forEach((lines, i) => {
    const b = joinedFrom.get(blocks[i]) ?? (blocks[i] as TextBlock);
    const parts = label(b) && questionFor(blocks, i) === blocks[i] ? cutQuestions(b) : b.parts; // not "1) Nile   2) Everest" under the question they are the choices of
    if (parts.length > b.parts.length) b.parts = [...parts, { type: 'blank', raw: '____', n: 0, added: true }];
    else b.answer = lines;
  });
export function markQuestions(blocks: Block[]): void {
  markSubs(blocks);
  markParts(blocks);
  for (const [i, b] of blocks.entries())
    if (b.kind === 'table') {
      const run = lettersAt(blocks, i);
      if (!run) listsOf(b).forEach((lines) => markQuestions(lines));
      b.rows.forEach((row, r) =>
        row.forEach(([line], c) => {
          if (isRoomyCell(b, r, c)) (line as TextBlock).answer = 3;
        }),
      );
      for (const { word, place } of toMatch(b)) if (!place) word.answer = 1;
      // What the cells ask depends on the question above them, so they are judged like lines under it.
      if (run?.are === 'parts') mark(blocks.toSpliced(i, 1, ...run.lines), run.question, i + run.lines.length - 1);
    }
  mark(blocks);
  // "d) ice" under two columns to match is one more thing to choose from.
  for (const i of blocks.keys())
    for (
      let k = columnsAt(blocks, i)?.count ?? Infinity;
      isLetter(blocks[i + k]) && label(blocks[i + k] as TextBlock).toLowerCase() === String.fromCharCode(97 + k);
      k++
    )
      blocks[i + k].answer = 0;
}

/**
 * Marks what asks for something and has nowhere to answer it, once, when the file is read. So nothing the teacher does to another
 * line, and no other words, can settle it: only a box does, or "No boxes here".
 */
export function markAsked(blocks: Block[], inTable = false): void {
  for (const i of withoutSpace(blocks, inTable)) {
    const b = blocks[i];
    if (b.kind === 'table') listsOf(b).forEach((lines) => markAsked(lines, true));
    else (joinedFrom.get(b) ?? b).asks = true;
  }
}

const meantBy = (text: string) =>
  CLOCK.test(text) ? 'clocks' : RATIO.test(text) ? 'ratios' : DIVIDE.test(text) ? 'division' : undefined;
/**
 * Marks what the words above a line say that its signs mean, once, when the file is read: "Simplify each ratio.", "Write the
 * time.", "Divide.", or a title such as "Ratios". The nearest words win.
 */
export function markAbout(blocks: Block[]): void {
  let [title, order] = ['', ''];
  // "6)72" over "8)56" and "9)81" are no numbers of questions, as "1)45" over "2)60" may be.
  const divided = new Set<number>();
  for (let i = 0, run: number[] = []; i <= blocks.length; i++) {
    const b: Block | undefined = blocks[i];
    const n = b && b.kind !== 'table' && /^\s*(\d{1,3})\)[$£€]?\d/.exec(words(b))?.[1];
    if (n) run.push(+n);
    else if (run.some((one, k) => k && one !== run[k - 1] + 1)) for (let k = 1; k <= run.length; k++) divided.add(i - k);
    if (!n) run = [];
  }
  for (const [i, b] of blocks.entries()) {
    const text = b.kind === 'table' ? '' : words(b);
    if (b.kind === 'heading' || sectionTitle(b)) title = text;
    const about = divided.has(i) ? 'division' : (meantBy(order) ?? meantBy(title));
    if (about) for (const { block } of textBlocks([b])) if (/[:)⟌]/.test(flatText(block.parts))) block.about = about;
    if (/\p{L}{2}/u.test(text)) order = text;
  }
}

/**
 * Whether the student can answer anything here: there is a blank, an empty cell or a box after a line. "Name: ____  Date: ____"
 * is no answer. Asked of a sheet once its lines are marked.
 */
export const hasPlaceToAnswer = (blocks: Block[]): boolean =>
  blocks.some((b) =>
    b.kind === 'table'
      ? b.rows.some((row, r) =>
          row.some(
            (cell, c) =>
              hasPlaceToAnswer(cell) ||
              (isEmptyCell(b, r, c) && !row.some(([first]) => !!first && first.kind !== 'table' && isForm(first))),
          ),
        )
      : (!!b.answer || hasBlank(b)) && !isForm(b),
  );

/** The blocks once the teacher has said what the lettered lines under block `i` are. Only those lines get other boxes. */
export function withLetters(blocks: Block[], i: number, letters: Letters): Block[] {
  const said = blocks.with(i, { ...blocks[i], letters } as TextBlock);
  const run = lettersBelow(said, i);
  if (!run) return said; // the lines were taken out in Word since
  const found = spaces(said, i, run.to);
  return said.map((b, k) => {
    if (k !== i && (k < run.from || k > run.to)) return b;
    if (b.kind === 'table')
      return {
        ...b,
        rows: b.rows.map((row) =>
          row.map((cell) =>
            isSign(cell) ? cell : cell.map((line) => ({ ...line, answer: letters === 'parts' ? 1 : undefined }) as TextBlock),
          ),
        ),
      };
    const { answer, ...rest } = b;
    return found.has(k) ? { ...rest, answer: found.get(k)! } : rest;
  });
}

/**
 * The blocks once the gaps of line `i` are blanks. Its own box goes, and the one of "Write the missing letters." above it, as
 * when the file is read like this.
 */
export function withBlanks(was: Block[], now: Block[], i: number): Block[] {
  const [before, after] = [was, now].map((blocks) => spaces(blocks, Math.max(0, i - FAR), i));
  return now.map((b, k) => {
    if (b.kind === 'table' || !before.has(k) || after.has(k)) return b;
    const { answer, ...rest } = b;
    return rest;
  });
}

/**
 * A picture that may be a question itself: its description asks something, or nobody described it and no line next to it speaks
 * of it.
 */
function maybeAsks(blocks: Block[], i: number): boolean {
  const pictures = (blocks[i] as TextBlock).parts.filter((p) => p.type === 'image' && !p.decorative) as Picture[];
  if (pictures.every(({ checked, alt }) => checked || /\p{L}{2}.*\s\p{L}{2}/u.test(alt)))
    return pictures.some(({ alt }) => asks(alt));
  const speaks = (b?: Block) =>
    !!b &&
    b.kind !== 'table' &&
    (FIGURE.test(words(b)) || (/\b(?:this|these|below|above|shown|look)\b/i.test(words(b)) && !PROBLEMS.test(words(b)))); // "Do these problems." speaks of no picture
  // The line above may speak of all the pictures under it, and the line below only of the last one.
  const above = blocks.slice(0, i).findLast((b) => !b.box && b.kind !== 'picture');
  const below = blocks.slice(i + 1).find((b) => !b.box);
  const shows =
    !!blocks[i - 1] && blocks[i - 1].kind !== 'table' && isQuestionItem(blocks, i - 1) && asks(words(blocks[i - 1] as TextBlock)); // the first picture under "2. Find the area." belongs to it
  const room = !!below && (isLine(below) || (hasBlank(below) && !numbered(below)));
  return blocks.length > 1 && !shows && !room && !picturesLast(blocks, i) && !speaks(above) && !speaks(below);
}

/** "3. Pour the water into the beaker." under "Procedure" is something to do, not to answer. */
const isStep = (blocks: Block[], i: number, b: TextBlock) =>
  numbered(b) &&
  DO.test(bare(b)) &&
  !asks(bare(b)) &&
  !/\b(?:record|complete|copy|answer|fill in)\b/i.test(bare(b)) &&
  STEPS.test(words(blocks.slice(0, i).findLast((above): above is TextBlock => above.kind !== 'table' && !numbered(above)) ?? b));

/**
 * Numbered lines, orders and pictures with nowhere to answer. Steps under any other title may be tasks, so the teacher is told
 * and decides.
 */
export function withoutSpace(blocks: Block[], inTable = false): number[] {
  const answered = new Set(blocks.flatMap((b, i) => (b.kind !== 'table' && b.answer ? [questionFor(blocks, i)] : [])));
  const hasBox = (cell: Block[]) => cell.some((b) => hasBlank(b) || (b.kind !== 'table' && b.answer));
  return blocks.flatMap((b, i) => {
    if (b.answer !== undefined) return [];
    if (b.kind === 'table') {
      const gaps = b.rows.some((row, r) => isSpace(b, r) || row.some((_, c) => isEmptyCell(b, r, c))); // then "1." next to nothing but words is an example
      const lists = listsOf(b);
      const asked = new Set(questionsIn(b).values()); // the letters of these may stand in another row
      const lacks = (cell: Block[], row: Block[][]) =>
        withoutSpace(lists.get(cell) ?? [], true).length &&
        !(isSign(cell) && (gaps || row.some((inside) => hasBox(inside) || asked.has(inside))));
      return lettersAt(blocks, i)?.are !== 'choices' &&
        b.rows.some((row) => !pairInRow(row) && row.some((cell) => lacks(cell, row)))
        ? [i]
        : [];
    }
    if (answered.has(b) || isOption(blocks, i) || (isNote(b) && answered.has(blocks[i - 1] as TextBlock))) return [];
    if (b.kind === 'picture') return !lettersAt(blocks, i) && !isNumberOnly(blocks, i - 1) && maybeAsks(blocks, i) ? [i] : [];
    if (
      isQuestionItem(blocks, i) &&
      isAlone(b) &&
      blocks.slice(i + 1, nextItem(blocks, i)).some((line) => asksFor(line) || (line as TextBlock).answer)
    )
      return []; // its words are on the next lines
    if (isStep(blocks, i, b)) return [];
    if (
      b.kind === 'paragraph' &&
      !numbered(b) &&
      [CHOOSES, GENERAL].every((points) => points.test(words(b))) &&
      !endsAsking(words(b)) &&
      blocks[i + 1] &&
      startsNew(blocks[i + 1])
    )
      return []; // "Circle the best answer." over "Part 1" is for all of it
    const asked =
      b.asks ||
      isQuestionItem(blocks, i) ||
      mayAsk(blocks, i, b, inTable) ||
      isMatching(blocks, i) ||
      (!inTable && hasOwnRoom(blocks, i)) ||
      isOverFact(blocks, i) ||
      asksAsHeading(blocks, i) ||
      isOneOfSeveral(blocks, i) ||
      (b.kind === 'equation' && wantsAnswer(blocks, i, '')); // typed math that became an equation after the boxes were given
    return !asked || hasBlank(b) || hasParts(blocks, i, b) || spaceBelow(blocks, i) === 'sure' ? [] : [i];
  });
}
