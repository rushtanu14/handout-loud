// What a screen reader would say for each block, and what goes wrong.
// Text rules follow NVDA's published defaults. Math wording is speech-rule-engine's ClearSpeak: close to what NVDA and JAWS say,
// not identical.
// @ts-ignore the package ships no types
import SRE from 'speech-rule-engine';
import type { Box, Boxes } from './boxes.ts';
import { gapsIn, namesIn } from './gaps.ts';
import { CHOOSE } from './omml.ts';
import { columnsAt, inRow } from './spaced.ts';
import {
  ADVICE,
  ANSWER,
  asksFor,
  columnOf,
  FORM_WORDS,
  HAS_PART,
  hasBlank,
  isFrame,
  isGrid,
  isLines,
  isRoom,
  label,
  listsOf,
  namedBy,
  namesColumns,
  numberBlanks,
  sectionTitle,
  startsNew,
  unclearLetters,
} from './questions.ts';
import { besideShapes, COUNTS, inWords, MEANT, ROW, SAID, SHAPES } from './signs.ts';
import { canShow, clip, clipAround, flatText, lostIn, placeOf, startOf, textBlocks, typedMath, wordsAround } from './text.ts';
import type { Block, Part, Path, Picture, Problem, ProblemCode, Sound, TableBlock, TextBlock, Worksheet } from './types.ts';

const DEFAULT = 1; // NVDA punctuation level "some" (its default)
export const MOST = 2;

// sign: [spoken name, level at which it is spoken]. The signs that school worksheets use (facts checked in NVDA
// source/locale/en/symbols.dic).
export const SYMBOL: Record<string, [name: string, level: number]> = {
  '=': ['equals', 1],
  '+': ['plus', 1],
  '−': ['minus', 1],
  '×': ['times', 1],
  '⋅': ['times', 1],
  '÷': ['divide by', 1],
  '*': ['star', 1],
  '/': ['slash', 1],
  '%': ['percent', 1],
  '#': ['number', 1],
  '&': ['and', 1],
  '@': ['at', 1],
  '°': ['degrees', 1],
  '<': ['less', 1],
  '>': ['greater', 1],
  '□': ['white square', 1],
  '•': ['bullet', 1],
  '✓': ['check', 1],
  '±': ['plus or minus', 1],
  '≈': ['almost equal to', 1],
  '≅': ['approximately equal to', 1],
  '∼': ['similar to', 1],
  '∞': ['infinity', 1],
  '△': ['triangle', 1],
  '∠': ['angle', 1],
  '⊥': ['perpendicular to', 1],
  '∥': ['parallel to', 1],
  '∪': ['union', 1],
  '∩': ['intersection', 1],
  '∈': ['element of', 1],
  '⊂': ['subset of', 1],
  '⊆': ['subset of or equal to', 1],
  '∅': ['empty set', 1],
  '¬': ['not', 1],
  '∧': ['and', 1],
  '∨': ['or', 1],
  '′': ['prime', 1],
  '″': ['double prime', 1],
  '←': ['left arrow', 1],
  '→': ['right arrow', 1],
  '↑': ['up arrow', 1],
  '↓': ['down arrow', 1],
  '¼': ['one quarter', 1],
  '½': ['one half', 0],
  '¾': ['three quarters', 1],
  '⅓': ['one third', 1],
  '⅔': ['two thirds', 1],
  '⅛': ['one eighth', 1],
  '≤': ['less-than or equal to', 0],
  '≥': ['greater-than or equal to', 0],
  '≠': ['not equal to', 0],
  '√': ['square root', 0],
  '∶': ['ratio', 0],
  '∝': ['proportional to', 0],
  _: ['line', 2],
  '^': ['caret', 2],
  '-': ['dash', 2],
  '(': ['left paren', 2],
  ')': ['right paren', 2],
  '|': ['bar', 2],
  '[': ['left bracket', 2],
  ']': ['right bracket', 2],
  '{': ['left brace', 2],
  '}': ['right brace', 2],
  '~': ['tilda', 2],
  '·': ['middle dot', 2],
  '\\': ['backslash', 2],
  '●': ['black circle', 2],
  '○': ['white circle', 2],
};
const HAS_SHAPE = new RegExp(`[${SHAPES}]`);
const SMALL = /[⁰¹²³⁴-⁹⁺⁻ⁿ₀-₉₊₋]/u; // raised and lowered digits that are signs of their own
// Below their level NVDA does not name these, but still hands them to the voice, which may pause or say them.
const PASSED_ON = new Set(['-', '(', ')']);
/** Signs that the voice passes over, as eSpeak does, which comes with NVDA. */
const QUIET = new RegExp(`^(?:[-–—()!'’"”:…⟌∆✕${MEANT}${SHAPES}]+|\\.{3})$`);
const SIGNS = new RegExp(
  String.raw`(${SAID.source})|(.)\2{3,}|((?<=[\p{L}\p{N}])\.(?=\p{L})|(?<=\p{L})\.(?=\p{N})|(?<=\s)\.(?=\s|$))|\.{3}|.`,
  'gsu',
); // "-5" is "minus 5", but " - 5" is only a pause. Four or more of one sign are counted. "school.edu" is "school dot edu", and a point on its own is "dot".

/** What is said for one letter or sign, or for a row of the same one. Nothing when the voice leaves it out. */
function saySign(match: string, repeated: string | undefined, level: number): string | undefined {
  if (SMALL.test(match))
    return ` ${/[₀-₋]/.test(match) ? 'sub' : 'super'}script ${saySign(match.normalize('NFKD'), undefined, level)!.trim()} `;
  const [name, needs] = SYMBOL[repeated ?? match] ?? [];
  if (!name) return match;
  if (level < needs) return PASSED_ON.has(match) ? match : undefined;
  return ` ${repeated ? `${match.length} ` : ''}${name} `;
}

/**
 * The words of a text, cut wherever a sign stands that is lost on the listener. A sign that is left out and means nothing there,
 * as in "[3 points]" or "self-made", is no loss.
 */
function hearText(
  text: string,
  level: number,
  isLost = (_at: number) => false,
): { text: string; from: number; to: number; silent?: true }[] {
  const out: ReturnType<typeof hearText> = [];
  for (const { 0: match, 1: minus, 2: repeated, 3: dot, index: from } of text.matchAll(SIGNS)) {
    const said = minus ? 'minus ' : dot ? ' dot ' : saySign(match, repeated, level);
    const silent = isLost(from) && (said === undefined || QUIET.test(said));
    const words = silent ? ' ' : (said ?? ' ');
    const last = out.at(-1);
    const to = from + match.length;
    if (last && !last.silent === !silent) ((last.text += words), (last.to = to));
    else out.push({ text: words, from, to, ...(silent && { silent }) });
  }
  return out;
}
const sayText = (text: string, level: number) =>
  hearText(text, level)
    .map((sound) => sound.text)
    .join('');

const STYLE = 'TriangleSymbol_Delta'; // without this, Δx is read "triangle x"
export const startSpeech = (options?: Record<string, unknown>): Promise<unknown> =>
  SRE.setupEngine({ locale: 'en', domain: 'clearspeak', modality: 'speech', style: STYLE, ...options });
const heard = new Map<string, string>(); // the engine is slow, and a worksheet is read again after every fix
export function sayMath(mathml: string): string {
  if (!heard.has(mathml)) heard.set(mathml, wordsFor(mathml));
  return heard.get(mathml)!;
}
/**
 * After "40°", "3!" or "a′" the engine takes the next sign for one that belongs to a number: "40 degrees positive 25". Not when
 * the two are one thing.
 */
const POSTFIX =
  /(<(m[ni]|mtext|mrow|msup|msub)>(?:(?!<\/?\2>).)*<\/\2>|<mo>\(<\/mo>(?:(?!<mo>[()]<\/mo>).)*<mo>\)<\/mo>)(<m([oi])>[°!′″‴]<\/m\4>)(?=<mo>[-+−±]<\/mo>)/g;
function wordsFor(mathml: string): string {
  // The engine reads "n choose k" as a column matrix and * as "asterisk"; MathCAT, which NVDA uses, says "choose" and "times".
  const speakable = mathml
    .replaceAll(CHOOSE[0], '<mrow>')
    .replaceAll(CHOOSE[1], '<mo>choose</mo>')
    .replaceAll(CHOOSE[2], '</mrow>')
    .replace(/<mo>[*∗]<\/mo>(?!<\/msup>)/g, '<mo>×</mo>')
    // MathCAT says "rise over run" and "blank plus 7". The engine says that only when words are text and a blank before a sign is
    // not.
    .replace(/(?<=<mfrac>)<mi>(\p{L}{3,})<\/mi>/gu, '<mtext>$1</mtext>')
    .replace(/<mi>(\p{L}{3,})<\/mi>(?=<\/mfrac>)/gu, '<mtext>$1</mtext>')
    .replace(/<mtext>(blank(?: \d+)?)<\/mtext>(?=<mo>[-+−±]<\/mo>)/g, '<mi>$1</mi>')
    .replace(/(?<!<m(?:sup|sub|subsup|frac)>)<mi>([fgh])<\/mi>(?=<mo>[\/÷]<\/mo>|<m[in]>|<ms)/gi, '<mtext>$1</mtext>') // else g/cm³ is "g of slash cm cubed", and mgh "m g of h"
    .replace(
      /<\/mn>(?=<mrow><mo>\(<\/mo>(?:<mo>−<\/mo>)?<mn>[^<]*<\/mn><mo>\)<\/mo><\/mrow><mo>[+−×÷⋅]<\/mo>(?:<\/\w+>)*$)/,
      '</mn><mo>×</mo>',
    ); // else "2(4) + ____" is "2 4 plus"
  return SRE.toSpeech(speakable.replace(POSTFIX, '<mrow>$1$3</mrow>')).replaceAll('percent sign', 'percent');
}

const LINE_BREAK = '\uE000'; // a private character no worksheet uses
/**
 * The pieces of one line with one space between two words and none before a comma or a closing bracket, also where one piece ends
 * and the next begins. "3.5 plus .5" keeps its space.
 */
function tidy(sounds: Sound[]): Sound[] {
  let [begun, gap] = [false, false];
  return sounds.flatMap((sound) => {
    const text = sound.text
      .replace(/(\s*)(\S*)/g, (_, space: string, word: string) => {
        gap ||= space !== '';
        if (!word) return '';
        const before = begun && gap && !/^(?:[,;:?!)\uE000]|\.(?!\d))/.test(word) ? ' ' : '';
        [begun, gap] = [true, false];
        return before + word;
      })
      .replaceAll(LINE_BREAK, '\n');
    return text || sound.silent ? [{ ...sound, text }] : [];
  });
}
const join = (sounds: Sound[]) => sounds.map(({ text }) => text).join('');
/** What the voice says for a few words on their own. */
export const sayWords = (text: string) => join(tidy([{ text: sayText(text, DEFAULT) }]));
/** What stands on the student page for a picture nobody described. */
export const NO_DESCRIPTION = 'Picture with no description';

interface Hearing {
  level?: number;
  /** The answer boxes of the student page. Without them it is the Word file, where blanks are not boxes yet. */
  boxes?: Boxes;
}

/** An answer box: its name, then what kind of box it is. */
export const sayBox = ({ name, rows }: Box, level = DEFAULT) =>
  join(tidy([{ text: `${sayText(name, level)}${/[.?!]$/.test(name) ? '' : ','} edit${rows ? ', multi line' : ''}` }]));

/**
 * One block as the pieces a student hears, in order: what is said, and which letters of the file it stands for.
 * What stands in the file, means something and is not said is a silent piece. Everything the tool shows as missing comes from
 * here.
 */
export function hear(block: Block, { level = DEFAULT, boxes }: Hearing = {}): Sound[] {
  if (block.kind === 'table') return hearTable(block, { level, boxes });
  const boxesAt = (key: object, at?: { part: number }): Sound[] =>
    (boxes?.get(key) ?? []).map((box) => ({ text: ` ${sayBox(box, level)} `, ...at, box }));
  const lost = new Set(
    lostIn(block.parts, block.about).flatMap(({ from, to }) => Array.from({ length: to - from }, (_, k) => from + k)),
  );
  const partOf = (i: Part, part: number): Sound[] => {
    const whole = (text: string): Sound => ({ text, part, ...(!text.trim() && { silent: true }) });
    if (i.type === 'math')
      return [
        whole(` ${sayMath(boxes ? numberBlanks(i.mathml) : i.mathml).replace(/ (?=(?:Case|Line) \d+: )/g, LINE_BREAK)} `),
        ...boxesAt(i, { part }),
      ];
    if (i.type === 'blank') {
      if (boxes) return boxes.has(i) ? boxesAt(i, { part }) : [whole(' ')];
      const text = sayText(` ${i.raw}`, level).replace(/[▢⬜⬚☐]/gu, ' ');
      return [whole(/[\p{L}\p{N}]/u.test(text) ? text : ' ')]; // a row of dots or dashes is only a pause
    }
    if (i.type === 'text') {
      const start = startOf(block.parts, part);
      return [
        { text: i.href ? ' link ' : '' },
        ...hearText(i.text, level, (at) => lost.has(start + at)).map((sound) => ({ ...sound, part })),
      ];
    }
    const link = i.href ? ' link' : '';
    if (i.decorative) return i.href ? [whole(`${link} ${i.href} `)] : [];
    if (boxes && !canShow(i)) return [whole(link + (i.alt ? ` Picture: ${i.alt} ` : ' Picture not included '))];
    return [whole(`${link} graphic${i.alt || boxes ? `, ${i.alt || NO_DESCRIPTION}` : ''} `)];
  };
  const lead = `${block.kind === 'heading' ? `heading level ${block.level}, ` : ''}${block.list?.text ? `${sayText(block.list.text, level)} ` : ''}`;
  return tidy([{ text: lead }, ...block.parts.flatMap(partOf), ...boxesAt(block)]);
}

/** The words for one block. */
export const say = (block: Block, hearing?: Hearing) => join(hear(block, hearing));

type Cell = [row: number, column: number];

/** What is heard for the inside of a cell. */
export const sayCell = (table: TableBlock, cell: Cell, hearing?: Hearing) => join(hearCell(table, cell, hearing));
function hearCell(table: TableBlock, [r, c]: Cell, { level = DEFAULT, boxes }: Hearing = {}): Sound[] {
  const cell = table.rows[r][c];
  const [box] = boxes?.get(cell) ?? [];
  if (!cell.length) return [{ text: box ? sayBox(box, level) : 'blank', at: [r, c], ...(box && { box }) }];
  return cell.flatMap((b, k): Sound[] => [
    { text: k ? ' ' : '' },
    ...hear(b, { level, boxes }).map((sound) => ({ ...sound, at: [r, c, k, ...(sound.at ?? [])] })),
  ]);
}
const hearTable = (table: TableBlock, hearing: Hearing) =>
  tidy(
    tableLines(table, hearing).flatMap((line, i) =>
      line.flatMap(({ before, cell }, k): Sound[] => [
        { text: `${k ? ', ' : i ? LINE_BREAK : ''}${before}` },
        ...(cell ? hearCell(table, cell, hearing) : []),
      ]),
    ),
  );

/** One line for the size of the table, then one for each row: what is said before each cell, and which cell it is. */
export function tableLines(table: TableBlock, { level = DEFAULT, boxes }: Hearing = {}): { before: string; cell?: Cell }[][] {
  const { rows, spans } = table;
  if (boxes && isFrame(table)) return [[{ before: '', cell: [0, 0] }]];
  // Recent Word lets NVDA use the top row as headers without a mark. A web page has to say so.
  const top = (boxes && table.names) || 0;
  // A column is named by its words only. A table or an answer box in there would say itself again in every row.
  const names = rows[top].map((cell) =>
    cell.map((b) => (b.kind === 'table' ? '' : say(b, { level, boxes: boxes && new Map() }))).join(' '),
  );
  const named = !boxes || namesColumns(table);
  const name = (r: number, c: number) => names[(named ? namedBy(table, r, c, top) : undefined) ?? -1] || undefined;
  return [
    [
      {
        before: `table with ${rows.length} rows and ${Math.max(...rows.map((row, r) => columnOf(table, r, row.length)))} columns`,
      },
    ],
    ...rows.map((row, r) => [
      { before: `row ${r + 1}` },
      ...row.flatMap((_, c) =>
        spans?.[r][c][1] === 0
          ? []
          : [
              {
                before: `${[name(r, c), `column ${columnOf(table, r, c) + 1}`].filter(Boolean).join(', ')}, `,
                cell: [r, c] as Cell,
              },
            ],
      ),
    ]),
  ];
}

// ---- problems
const HUES = 'red|blue|green|yellow|orange|purple|pink|brown|gr[ae]y|black|white|maroon|teal|turquoise|violet|magenta|cyan';
const HUE = `${HUES}|colou?red|shaded|highlighted`;
const COLOUR = new RegExp(
  [
    `\\b(?:${HUE})\\s+(?:(?:dashed|dotted|solid|thick|thin)\\s+)?(?:lines?|curves?|arrows?|dots?|points?|bars?|regions?|sections?|areas?|parts?|segments?|text|words?|letters?|numbers?|circles?)\\b`,
    `\\bthe\\s+(?:${HUE})\\s+(?:ones?|shapes?|triangles?|squares?|rectangles?|labels?)\\b`,
    '\\b(?:shaded|highlighted|colou?red)\\s+(?:box(?:es)?|cells?|rows?|columns?|squares?|halves|half|side)\\b',
    `\\b(?:shown|written|marked|drawn|printed|labell?ed|shaded|highlighted|outlined|circled|underlined|colou?red)\\s+(?:in\\s+)?(?:${HUES})\\b`,
    // "the words in red", but not "in red blood cells"
    `\\b(?:words?|text|letters?|numbers?|sentences?|phrases?|parts?|lines?|areas?|regions?|countr(?:y|ies)|states?|shapes?|box(?:es)?|cells?|ones?|those|bars?|points?|dots?|arrows?|questions?|sections?|labels?|values?|keywords?|verbs?|nouns?|adjectives?)\\s+in\\s+(?:${HUES})\\b(?=\\s*(?:[^\\p{L}\\s]|$|(?:and|or)\\s+(?!(?:${HUES})\\b)|(?:on|in|at|to|for|from|with|that|which|are|is|was|were|shows?|means?|below|above)\\b))`,
    `\\bcolou?r\\s+(?:in\\s+)?(?:the|each|every|all|it|them|your)\\b[^.,;:?!]{0,40}?\\s(?:${HUES})\\b`,
    `\\b(?:how many|which(?:\\s+ones?)?)\\s+(?:of\\s+(?:them|these)\\s+)?(?:is|are)\\s+(?:${HUES})(?=\\?)`,
  ].join('|'),
  'iu',
);
const FIGURE =
  '(?<!\\b(?:historical|key|famous|important|political|public)\\s{1,4})figure|graph|diagram|picture|image|table(?!\\s+of\\s+contents)|chart|map|drawing|painting|photo(?:graph)?|illustration|histogram|scatter ?plot|coordinate plane|grid|number line';
const SHAPE =
  'triangle|circle|square|rectangle|shape|polygon|angle|cube|cylinder|clock|circuit|model|list|column|word bank|passage|paragraph|poem|cartoon|key';
const SIDE = 'left|right|top|bottom';
/** "Draw your map below": the student makes it. In "make a prediction using the map below" the map has to be there. */
const made = (whose: string, what = '') =>
  `(?<!\\b(?:draw|sketch|make|create|construct|design|insert|include|attach|paste|glue|put|add)\\s{1,4}(?:and\\s{1,4}\\p{L}{1,20}\\s{1,4})?(?:${whose})\\s{1,4}(?:(?!(?:on|in|to|of|about|for|from|the|this|these)\\b)[\\p{L}-]{1,20}\\s{1,4}){0,3}${what})`;
/** "The map of the Nile below", "the above map", "the following map", "below is a map". "The graph below the x-axis" is none of these. */
const notThere = (things: string, before: string) =>
  [
    `${before}(?:${things})s?(?:\\s+(?:\\d{1,2}|[a-h])|(?<!\\b(?:graph|figure)s?)${made('the', '\\p{L}{1,20}')}\\s+of\\s+(?:(?:the|an?)\\s+)?(?!(?:each|these|those|your)\\b)[\\p{L}\\d’'-]+(?:\\s+[\\p{L}\\d’'-]+){0,2}?)?\\s+(?:(?:is|are|that|which|shown|given|provided)\\s+){0,2}(?<!\\bfrom\\s{1,4})(?:above|below)\\b(?![^\\S\\n]+(?:or\\s+(?:above|below)\\s+)?(?:the(?!\\s+same\\b)|each|his|her|its?|their|\\$\\d+)\\b)`,
    // Only at the start of a sentence, where the comma is often missing: "In the graph below the x-axis shows time."
    `(?<=(?:^|\\n|[^\\p{L}\\p{N}\\s,])\\s{0,4}(?:(?:as\\s{1,4}(?:shown|seen)|based|looking|according)\\s{1,4})?(?:in|on(?!\\s+the\\s+table\\b)|at|to|from|using)\\s{1,4}(?:the|this|these)\\s{1,4}(?:(?:bar|line|circle|two|three)\\s{1,4})?)(?:${things})s?\\s+(?:shown\\s+)?(?:above|below)\\b`,
    `(?<=\\b(?:the|this|these)\\s{1,4})(?:above|below)\\s+(?:${things})s?\\b`,
    `(?<=(?<!\\b(?:draw|sketch|make|create|construct)\\s{1,4})\\b(?:the|this|these)\\s{1,4})following\\s+(?:${things})s?(?=\\s*(?:[.,:;?!\\n]|$)|\\s+(?:to|shows?|and|represents?)\\b)`,
    `\\b(?:above|below)\\s+(?:is|are)\\s+(?:an?|the)\\s+(?:${things})s?\\b`,
    '\\bgraphs?\\s+of\\s+(?:[^.?!\\n]|\\.\\d){1,40}?\\s(?:is|are)\\s+(?:shown|given)\\s+(?:above|below)\\b',
  ].join('|');
/** Something to look at that is not there: "the picture above" in a file with nothing but words. */
const NOT_THERE = new RegExp(
  `${notThere(`${FIGURE}|clock|ruler|cartoon|triangle|circuit`, `${made('an?|your')}\\b`)}|\\bwhich\\s+(?:${FIGURE}|clock|shape|angle)\\s+shows?\\b`,
  'iu',
);
/**
 * The same in a file with a table, which can be a story map, a tape diagram or a picture graph. So only the plain name counts, as
 * in "the map below", and no diagram to fill in. Figures can be numbers or people, and a word can answer "Which graph shows
 * change over time?".
 */
const NOT_IN_TABLE = new RegExp(
  notThere(
    '(?:(?:weather|climate|political|physical|topographic|road|world|outline)\\s+)?map|picture|painting|photo(?:graph)?|image|illustration|cartoon|pie chart|clock|figure(?!s)|(?<!\\b(?:fill\\s{1,4}in|complete|finish|sketch|draw)\\s{1,4}(?:the|this|each)\\s{1,4}(?:(?:above|below|following)\\s{1,4})?)(?:diagram|drawing|(?:(?:bar|line|circle)\\s+)?graph|histogram|scatter ?plot|triangle|circuit)',
    '\\b(?:(?<=\\b(?:the|this|these|each)\\s{1,4})|(?=\\p{L}+\\s+(?:\\d{1,2}|[a-h])\\b))',
  ) + '|\\bwhich\\s+picture\\s+shows?\\b',
  'iu',
);
const EMOJI = /\p{Emoji_Presentation}|\uFE0F|[\u2580-\u259F]/u;
/** Of what the tool cannot show, this is no picture to look at, so one can still be missing: the logo of the school, a pencil sign. */
const NO_PICTURE = /^(?:picture in the (?:header|footer): |symbol |drop-down choices: |link to another place)/;
const PLACE = new RegExp(
  [
    `\\b(?:${FIGURE}|${SHAPE})s?\\s+(?:is\\s+)?(?:(?:on|to|at|in)\\s+(?:the|your)\\s+|at\\s+)(?:${SIDE})\\b`,
    // "the ramp shown to the right", but not "a force to the right"
    `\\bshown\\s+(?:(?:on|to|at|in)\\s+(?:the|your)\\s+|at\\s+)(?:${SIDE})\\b`,
    '(?<=\\b(?:look\\s{1,4}at|use|read|refer\\s{1,4}to|study|examine)\\s{1,4}(?:the|this|these)\\s{1,4})(?:\\p{L}+\\s+){1,3}(?:on|to|at)\\s+(?:the\\s+)?(?:left|right)\\b(?!\\s+(?:side|hand)\\s+of)',
    `\\b(?:words?|terms?|items?|names?|definitions?|meanings?|numbers?|sentences?)\\s+(?:on|at)\\s+the\\s+(?:left|right)\\b`,
    `\\b(?:left|right)(?:[- ]hand)?\\s+(?:${FIGURE}|column)\\b`,
    '\\bbox(?:es)?\\s+on\\s+(?:the|your)\\s+(?:left|right)\\b|\\b(?:top|bottom|upper|lower)[- ](?:left|right)\\b|\\bthe\\s+arrows?\\s+(?:points?|shows?)\\b',
    // The student writes their name in a box that says so, wherever it is.
    `\\b(?:at|on|in)\\s+the\\s+(?:${SIDE}|corner|margin)(?:\\s+(?:left|right|corner|side))*\\s+of\\s+(?:the|this|your)\\s+(?:page|worksheet|sheet|paper)\\b(?<!\\bnames?\\b[^.?!]{0,80})`,
    `\\b(?:(?:${FIGURE}|box|text|page)\\s+)?overleaf\\b`,
    `\\b(?:${FIGURE}|box|text|page)\\s+opposite\\b|\\bopposite\\s+page\\b`,
    '(?<!\\bon\\s{1,4}(?:the|each)\\s{1,4})\\b(?:dashed|dotted|solid|thick(?:er)?|thin(?:ner)?)\\s+(?:lines?|curves?|arrows?)\\b',
    '\\b(?:marked|labell?ed|shown|indicated)\\s+(?:with|by)\\s+(?:an?|the)\\s+(?:arcs?|arrows?|dots?|circles?|squares?|cross|ticks?|tick\\s+marks?|brackets?)\\b',
  ].join('|'),
  'iu',
);

/**
 * Directions to do something with a pen, at the start of a sentence. The words after them tell "Circle the verb" from "Circle A"
 * and "Draw a line" from "Draw a conclusion".
 */
const PEN = new RegExp(
  `(?:^\\P{L}*|[.,:;!?)–—-]\\s+|\\b(?:and|[Tt]hen|[Nn]ow|[Pp]lease|also|or|by)\\s+)(${[
    '(?:[Cc]ircle|[Uu]nderline|[Hh]ighlight|[Cc]ross out)(?=\\s+(?:the|an?|each|every|all|any|both|one|two|three|either|only|your|these|those|which|whether|it|them|[Tt]rue|[Yy]es|words?|answers?|numbers?|letters?)\\b|\\s+T\\b.{1,20}\\bF\\b)',
    '[Ss]hade(?=\\s+(?:the|an?|each|in|one|two|half|your|\\d))',
    '[Cc]olou?r(?=\\s+(?:in\\s+)?(?:the|each|every|all|one|two|three|half|your|it|them|\\d))',
    '(?:[Dd]raw|[Ss]ketch)(?!\\s+(?:\\p{L}+\\s+){0,2}(?:conclusions?|inferences?|comparisons?|parallels?|(?:up|on)\\s+(?:an?|your))\\b)(?=\\s+(?:the|an?|each|your|in|it|them|this|one|two|three|four|five|\\d+|another|some(?:thing)?|what|how|where|yourself|lines?|arrows?|pictures?|and\\s+(?:label|colou?r|shade))\\b)',
    '[Pp]lot(?=\\s+(?:(?:the|each|these|all|your|it|them|points?)\\b|\\())',
    '[Gg]raph(?=\\s+(?:the|each|both|these|all|your|it|them|[a-z])\\b)',
    '[Ll]abel(?=\\s+(?:(?:the|an?|this|these|each|all|your)\\s+(?:\\p{L}+\\s+){0,3}(?:diagram|parts?|map|picture|drawing|ax[ei]s|graph|figure|sides?|angles?|points?|states?|countr(?:y|ies)|rivers?|oceans?|continents?)|(?:parts?|points?|sides?|angles?)\\s+(?:\\p{Lu}|\\d)|\\p{Lu}(?=,|\\s+(?:and|to)\\b)|it|them)\\b)',
    '[Tt]race(?=\\s+(?:the|each|over|around)\\s+(?:\\p{L}+\\s+)?(?:shapes?|lines?|letters?|words?|numbers?|outline)\\b)',
    '[Cc]onnect (?:the|each|all) (?:\\p{L}+ )?(?:dots?|points?|pairs?)\\b',
    '[Ff]ill in (?:the|one|each|all) (?:\\p{L}+ )?(?:bubbles?|circles?|ovals?)\\b',
    '(?:[Pp]ut|[Pp]lace|[Mm]ake) (?:an?|the|your) (?:circle|line|box|[Xx]|check(?: ?mark)?|tick|star|cross) (?:around|under|through|over|on|next|beside|by|in)\\b',
    '[Cc]ut (?:out|along|and (?:paste|glue))\\b|[Gg]lue(?=\\s+(?:the|them|it|each|your)\\b)',
    '(?:[Mm]ark|[Ss]how|[Pp]lace|[Pp]ut|[Ll]ocate)(?=\\s+(?:\\S+\\s+){1,5}on (?:the|a|your) (?:number line|map|graph|grid|diagram|clock)\\b)',
    '(?:[Cc]opy|[Ww]rite|[Pp]ractice)(?=[^.?!]{1,60}\\b(?:handwriting|(?<!pre)cursive)\\b)',
    '(?<=\\bby )(?:circling|underlining|highlighting|crossing out|shading|colou?ring|drawing)\\b',
  ].join('|')})`,
  'u',
);

const WORDS =
  '(?:words?|text|letters?|print|type|terms?|phrases?|sentences?|numbers?|digits?|parts?|portions?|sections?|lines?|ones?|expressions?|names?|(?:pro)?nouns?|(?:ad)?verbs?|adjectives?)';
/** Words that point at how other words look, and the look they need. They only matter when the worksheet has words like that. */
const LOOKS: [look: Look, direction: RegExp][] = [
  ['line', /\bunderlined\b/i],
  ['bold', new RegExp(`\\bin bold(?:face)?\\b|\\bbold(?:ed|-?faced?)? ${WORDS}\\b`, 'i')],
  ['italic', new RegExp(`\\bin italics?\\b|\\bitalic(?:i[sz]ed)? ${WORDS}\\b`, 'i')],
  ['struck', /\bcrossed[- ]out\b|\bstruck[- ](?:out|through)\b/i],
];
type Look = 'line' | 'bold' | 'italic' | 'struck';
/** Puzzles that nobody can solve by ear: "Do the crossword.", but not "When was the first crossword printed?" */
const BY_EYE =
  /(?<=\b(?:the|this|your|each)\s{1,4}(?:\p{L}+\s{1,4})?)(?:word ?search(?:es)?|crosswords?|mazes?|jigsaw|dot[- ]to[- ]dot)(?=\s*(?:puzzles?\s*)?(?:[^\p{L}\s]|$|(?:and|below|to|with|using|on|about)\b))|\bhidden words\b|\bcolou?r[- ]by[- ]numbers?\b|\bspot the differences?\b|\bfollow the (?:arrows|path)\b/iu;

/**
 * What a program writes when nobody described a picture: a file name or path, a web address, the words of a search for it,
 * "Picture 3".
 */
const NOT_MEANT =
  /\.(?:png|jpe?g|gif|bmp|webp|emf|wmf|svg|tiff?)$|^(?:https?:\/\/|www\.)\S+$|^image result for\b|^related image$|^see the source image$|^(?:image|picture|img|photo|screenshot|graphic|chart|diagram)[\s_-]*\d*$/i;
const GUESSED =
  /(?<!\s)\s*(?:description automatically generated(?: with \w+ confidence)?|AI-generated content may be incorrect)\.?/gi;
/** A description somebody meant. */
export const ownWords = (alt: string) => (NOT_MEANT.test(alt) ? '' : alt.replace(GUESSED, '').trim());
/**
 * Words that say what a picture shows. A few of them, such as "Quadratic formula", only name an equation, and its code says
 * nothing to a listener.
 */
const describes = (alt: string) =>
  ownWords(alt) === alt && !/mathtype|[\\^{}]/i.test(alt) && (/=|\bequals?\b/i.test(alt) || alt.split(/\s+/).length > 10);

function looksLikeEquation({ alt, name, ole, inches: [wide, high] = [0, 0] }: Picture): boolean {
  if (describes(alt)) return false;
  if (/^(?:equation|mathtype)/i.test(ole ?? '') || /equation|formula|mathtype|\\frac|\\sqrt/i.test(`${alt} ${name}`)) return true;
  // shortcut: a size guess, so it only asks the teacher; measure it on real worksheets before trusting it more
  return !ownWords(alt) && high > 0 && high <= 0.8 && wide <= 5 && wide / high >= 1.8;
}

const ADDRESS =
  /(?<![\w@.-])(?:(?:https?:\/\/|www\.)[^\s<>"“”]+|[\w-]+(?:\.[\w-]+)*\.(?:com|org|net|edu|gov|us|uk|ca|io)(?![\w@-]))/i;
/**
 * The site of the first web address in some words: school.edu for "https://www.school.edu/menu" and "See school.edu." Nothing for
 * "kim@school.edu", "notes.pdf" or "Node.js".
 */
function siteOf(words: string): string | undefined {
  const [address = ''] = ADDRESS.exec(words) ?? [];
  try {
    return new URL(address.replace(/^(?!https?:)/i, 'https://')).hostname.replace(/^www\.|[^\p{L}\d]+$/gu, '');
  } catch {} // none, or "https://%"
}

interface Around {
  /** The level to suggest for a line that only looks like a heading. */
  level?: number;
  /** Where the block sits; problems inside table cells carry their own. */
  path?: Path;
  /** Colours the teacher gave to words anywhere in the worksheet. */
  hues?: string[];
  /** The other looks that words in the worksheet have. */
  looks?: Set<Look>;
  /** The names with a "_" in the worksheet, such as F_net. */
  usedNames?: Set<string>;
  /** The words of the table or next to the line ask to count something. */
  counts?: boolean;
  /** The words above say to subtract or to work out, so a dash is a minus. */
  sums?: boolean;
  /** There is a place for each name: "A ____". */
  places?: boolean;
  /** Words for something to look at that the file does not have. */
  missing?: RegExp;
}

/** What goes wrong in one block. */
export function problems(
  block: Block,
  { level = 2, path = [], hues = [], looks, usedNames, counts, sums, places, missing }: Around = {},
): Problem[] {
  const out: Problem[] = [];
  const flag = (code: ProblemCode, why: string, more?: Partial<Problem>) =>
    out.push({ code, why, ...(path.length > 1 && { at: path }), ...more });
  if (block.box)
    flag(
      'text-box',
      'A floating box starts here, so the student may hear it at the wrong moment, after the paragraph it is attached to.',
    );
  if (block.kind === 'table') {
    // Word takes the names of the columns from the first row, also when a title stands there.
    const { names = 0, spans = [], shaded } = block;
    const title =
      names && !block.header && block.rows.length > names + 1 && !isGrid(block) && block.rows[0][0].map((b) => say(b)).join(' ');
    if (title)
      flag(
        'table-no-header',
        `The student hears the title "${clip(title)}" as the name of every column, because it stands in the first row.`,
      );
    if (spans.slice(names).some((row) => row.some(([wide, high]) => wide > 1 || high !== 1)))
      flag('table-merged', 'Some cells are joined, so the student may lose track of which row or column they are hearing.');
    if (shaded)
      flag(
        'needs-colour',
        `The student hears an empty table, and not that ${shaded} of its ${block.rows.flat().length} cells are shaded.`,
      );
    const lists = listsOf(block);
    for (const [r, row] of block.rows.entries())
      for (const [c, cell] of row.entries())
        for (const [k, inner] of cell.entries())
          out.push(
            ...problems(inner, { path: [...path, r, c, k], hues, looks, usedNames, counts, sums, missing }),
            ...lettersProblem(lists.get(cell) ?? cell, k, [...path, r, c, k]),
            ...columnsProblem(cell, k, [...path, r, c, k]),
          );
    return out;
  }
  const { parts } = block;
  const text = flatText(parts);
  const partAt = (offset: number) => placeOf(parts, offset)[0];
  const blanks = parts.filter((i) => i.type === 'blank');
  if (blanks.length) {
    const heard = clip(say(block));
    const silent = !blanks.some((i) => say({ ...block, kind: 'paragraph', list: null, parts: [i] }));
    const hears = `${heard ? `the student hears "${heard}" and has` : 'the student hears nothing and has'} no way to know an answer goes there.`;
    flag(
      'blank',
      silent ? `${blanks.length === 1 ? 'The blank is' : 'The blanks are'} silent, so ${hears}` : `T${hears.slice(1)}`,
      { part: parts.indexOf(blanks[0]) },
    );
  }
  const line = text.replaceAll('\uFFFC', '').trim();
  const allBold = !!line && parts.every((i) => i.type === 'image' || (i.type === 'text' && (i.bold || !i.text.trim()))); // a logo may share the line with the title
  const inTable = path.length > 1; // a bold cell is a column name, not a heading
  const isPart =
    HAS_PART.test(line) &&
    line.length <= 80 &&
    !blanks.length &&
    parts.some((i) => i.type === 'text' && i.bold && HAS_PART.test(i.text.trim())); // "Part 1: Vocabulary" in bold, then "(1 pt each)"
  if (
    block.kind === 'paragraph' &&
    !inTable &&
    (isPart ||
      (allBold &&
        line.length <= 80 &&
        !/[.,;?!]$/.test(line) &&
        ![ANSWER, FORM_WORDS, ADVICE].some((other) => other.test(line))) ||
      block.title)
  )
    flag('fake-heading', 'The student hears this as ordinary text and cannot jump to it, because it only looks like a heading.', {
      suggest: block.title ? 1 : level,
    });
  for (const [part, i] of parts.entries()) {
    if (i.type === 'image' && !i.decorative && !i.checked) {
      const own = ownWords(i.alt);
      if (looksLikeEquation(i))
        flag(
          'equation-picture',
          `If this picture is an equation, the student hears ${i.alt ? `only the description "${clip(i.alt)}" and ` : ''}none of the math.`,
          { part, id: i.id },
        );
      else if (!i.alt)
        flag('picture-no-description', 'The student hears that there is a picture, but not what it shows.', { part, id: i.id });
      else if (!own)
        flag('picture-no-description', `The student hears only "${clip(i.alt)}", which does not say what the picture shows.`, {
          part,
          id: i.id,
        });
      else if (own !== i.alt)
        flag('picture-no-description', `The student hears "${clip(own)}", which Word guessed by itself, so it may be wrong.`, {
          part,
          id: i.id,
        });
    }
    if (i.type === 'math') {
      const doubts = [...new Set([...i.problems, ...(sayMath(i.mathml) ? [] : ['no words the voice can say'])])];
      if (doubts.length)
        flag(
          'equation-unsure',
          `This equation has ${doubts.slice(0, 2).join(' and ')}, so the student may hear it wrong or not at all.`,
          { part, id: i.id },
        );
    }
  }
  const used = hues.length
    ? new RegExp(`\\b(?:${hues.join('|').replace('grey', 'gr[ae]y')}|highlighted)\\b`, 'i').exec(text)
    : null; // words in that colour are in the file, so its name may point at them
  for (const [code, m, reason] of [
    ['needs-colour', COLOUR.exec(text) ?? used, 'does not help a student who cannot see the colors'],
    ['needs-position', PLACE.exec(text), 'does not help a student who cannot see the page'],
  ] as const) {
    if (m) flag(code, `The student hears "${m[0]}", which ${reason}.`, { part: partAt(m.index), found: m[0] });
  }
  const gone = missing?.exec(text);
  if (gone && !PLACE.test(text))
    flag(
      'needs-position',
      `The student hears "${gone[0]}", but this file has no picture${missing === NOT_THERE ? ', drawing, or table' : ' or drawing'}.`,
      { part: partAt(gone.index), found: gone[0] },
    );
  const pointed = LOOKS.map(([look, direction]) => (looks?.has(look) ? direction.exec(text) : null)).find((m) => m);
  if (pointed)
    flag('needs-look', `The student hears "${pointed[0]}", but not which words those are.`, {
      part: partAt(pointed.index),
      found: pointed[0],
    });
  const eye = block.kind !== 'heading' && BY_EYE.exec(text);
  if (eye && !pointed)
    flag('needs-look', `"${eye[0]}" only works by eye, so the student cannot do it by ear.`, {
      part: partAt(eye.index),
      found: eye[0],
    });
  const typed = places ? text.replace(/\blabel\b/gi, '     ') : text;
  const pen = PEN.exec(/\p{Ll}/u.test(typed) ? typed : typed.toLowerCase()); // a line in capitals has no small words to go by
  if (pen && !blanks.length && !out.some(({ code, found = '' }) => code === 'needs-colour' && /^colou?r/i.test(found))) {
    const at = pen.index + pen[0].length - pen[1].length;
    const found = text.slice(at, at + pen[1].length);
    flag('needs-pen', `"${found}" needs a pen, and on the student page the student can only type.`, { part: partAt(at), found });
  }
  const hrefOf = (part?: Part) => (part?.type === 'text' ? part.href : undefined);
  for (const [part, i] of parts.entries()) {
    const href = hrefOf(i);
    if (!href || hrefOf(parts[part - 1]) === href) continue; // a link with a bold word in it is one link
    const end = parts.findIndex((other, k) => k > part && hrefOf(other) !== href);
    const found = flatText(parts.slice(part, end < 0 ? undefined : end));
    const [says, opens] = [siteOf(found), siteOf(href)];
    if (says && opens && !`.${says}`.endsWith(`.${opens}`) && !`.${opens}`.endsWith(`.${says}`))
      flag('link', `The student hears the address ${says}, but this link opens ${opens}.`, { part, found });
  }
  const struck = parts.findIndex((i) => i.type === 'text' && i.struck && /[\p{L}\p{N}]/u.test(i.text));
  if (struck >= 0) {
    const found = flatText([parts[struck]]).trim();
    flag('needs-look', `"${clip(found)}" is crossed out, but the student hears it like any other words.`, {
      part: struck,
      found,
    });
  }
  for (const { code, why, ...more } of lostWords(block, counts, sums)) flag(code, why, more);
  const gap = gapsIn(block, usedNames, typedMath(parts));
  const row = gap ? undefined : inRow(block);
  if (row)
    flag('spaced', `The student hears "${clip(say(block))}" in one go, and not where one ends and the next one starts.`, {
      part: 0,
      found: row.found,
      ready: [{ means: '', line: row.line }],
      sure: 'list',
    });
  if (gap)
    flag(
      'gap',
      `The student hears "${clip(sayWords(clipAround(text, gap.at).replaceAll('\uFFFC', ' ')))}", and not that there may be a gap.`,
      { part: gap.part, found: gap.found, blanks: gap.blanks },
    );
  return out;
}

/**
 * The spots for the math and the signs that are lost in a line: one for each piece of typed math, one for each minus, and one for
 * all other signs in words that are replaced together.
 */
function lostWords(block: TextBlock, counts?: boolean, sums?: boolean): Problem[] {
  const { parts } = block;
  const typed = typedMath(parts);
  const lost = lostIn(parts, block.about)
    .filter(({ from, to, alone }) => (counts || !alone) && !typed.some(({ start, end }) => from >= start && to <= end))
    .map((one) => (sums && one.words.includes('minus') ? { ...one, words: ['minus'], minus: true as const } : one));
  if (!typed.length && !lost.length) return [];
  const text = flatText(parts);
  const letters = text.replaceAll('\uFFFC', ' ').split('');
  for (const { silent, part = 0, from, to } of hear(block))
    if (silent && from !== undefined) letters.fill(' ', startOf(parts, part) + from, startOf(parts, part) + to!);
  const heard = letters.join(''); // the line without the signs nobody hears
  // Between words a minus may look like something else, so the ready lines have the real sign. But "4 - 3 · 2 =" may be question
  // 4.
  const signed = text.split('');
  for (const { from, minus } of lost) if (minus && !/^\s*\d{1,2}\s?$/.test(text.slice(0, from))) signed[from] = '−';
  const line = signed.join('');
  const why = (at: number, signs: string[]) => {
    const near = Math.max(0, at - 400); // enough for the words that are shown, also of a line as long as a page
    const next = text.slice(at, at + 400).search(/[\s\uFFFC]{2,}\(?\w{1,2}[.)]\s/); // another question on the same line
    const words = clip(
      sayWords(clipAround(heard.slice(near, at + (next < 0 ? 400 : next)), at - near).replace(/(?<!\s)\s+\.(?=\s|$)/g, '.')),
    ); // a point on its own would be said
    return `The student hears ${words ? `"${words}"${/[.?!]$/.test(words) ? '' : '.'}` : 'nothing here.'} The sign${signs.length > 1 ? `s ${signs.slice(0, -1).join(', ')} and ${signs.at(-1)} are` : ` ${signs[0]} is`} not said.`;
  };
  const place = (at: number) => {
    const [part, from] = placeOf(parts, at);
    return { part, from };
  };
  const dashes = Array.from(text.matchAll(/[-−–—]/g), ({ index }) => index); // a mended one still counts, so the next one keeps its id
  const colons = Array.from(text.matchAll(/[:∶]/g), ({ index }) => index);
  const words = Map.groupBy(
    lost.filter(({ minus, ratio }) => !minus && !ratio),
    ({ from }) => wordsAround(parts, placeOf(parts, from)[0])[0],
  );
  return [
    ...typed.map(({ text: found, start, end, from: [part, from], to: [last] }): Problem => {
      const small = parts.slice(part, last + 1).flatMap((p) => (p.type === 'text' && p.script) || []);
      const reason = /\|/.test(found)
        ? 'its bars are silent'
        : /√/.test(found)
          ? 'nobody hears where the root ends'
          : /\^|sqrt/.test(found) || small.includes('sup')
            ? 'its powers or roots are lost'
            : small.length
              ? 'nobody hears what is lowered'
              : 'its brackets are silent';
      return {
        code: 'typed-math',
        why: `The student hears "${clip(sayWords(heard.slice(start, end)))}", because this math is typed as plain text and ${reason}.`,
        part,
        from,
        found,
      };
    }),
    ...lost
      .filter(({ minus }) => minus)
      .map(({ from }): Problem => ({
        code: 'minus',
        why: why(from, ['-']),
        ...place(from),
        found: text[from],
        id: dashes.indexOf(from),
      })),
    ...lost
      .filter(({ ratio }) => ratio)
      .map(({ from }): Problem => ({
        code: 'ratio',
        why: why(from, [':']),
        ...place(from),
        found: text[from],
        id: colons.indexOf(from),
      })),
    ...Array.from(words.values(), (here): Problem => {
      const [{ from, to }] = here;
      const [start, end] = wordsAround(parts, place(from).part).map((k) => startOf(parts, k));
      const signs = here
        .flatMap((one) =>
          (text.startsWith('...', one.from) ? ['...'] : [...text.slice(one.from, one.to)]).filter(
            (sign, k) => sign.trim() && !heard[one.from + k].trim(),
          ),
        )
        .map((sign) => sign.replace(/[–—]/, '-'));
      const meanings = here.map(({ words }) => words).reduce((most, words) => (words.length > most.length ? words : most));
      return {
        code: 'sign',
        why: why(from, [...new Set(signs)]),
        ...place(from),
        found: text.slice(from, to),
        ...(here.every(({ sure }) => sure && sure === here[0].sure) && { sure: here[0].sure }),
        ready: meanings.map((means, k) => {
          const all = inWords(
            line,
            here.map((one) => ({ ...one, words: [one.words.includes(means) ? means : (one.words[k] ?? one.words[0])] })),
          );
          return { means, line: all.slice(start, all.length - (text.length - end)) };
        }),
      };
    }),
  ];
}

/** Lines a), b), c) under a question that may be choices or parts. It takes the blocks around the question to see that. */
function lettersProblem(blocks: Block[], i: number, at?: Path): Problem[] {
  const letters = unclearLetters(blocks, i);
  if (!letters) return [];
  // The spots of a table stand together under it, so each says which question it is about.
  const question = blocks[i] as TextBlock;
  if (at) letters.range += ` of ${label(question) ? `question ${label(question)}` : `"${clip(flatText(question.parts), 4)}"`}`;
  const why =
    letters.guess === 'choices'
      ? `The student gets one box for ${letters.range}, because they look like choices, but may be parts to answer one by one.`
      : `The student answers ${letters.range} one by one, because they look like parts, but may be choices.`;
  return [{ code: 'choices-or-parts', why, letters, ...(at && { at }) }];
}

/** Two columns that are read straight across. */
function columnsProblem(blocks: Block[], i: number, at?: Path): Problem[] {
  const columns = columnsAt(blocks, i);
  if (!columns) return [];
  const why = `The student hears "${clip(say(blocks[i]))}" straight across, as if the two sides belong together.`;
  return [
    {
      code: 'spaced',
      why,
      part: 0,
      found: columns.found,
      ...(columns.lines && { sure: 'columns', rows: columns.count }),
      ...(at && { at }),
    },
  ];
}

const FOR_TEACHER =
  /\banswer keys?\b|\bteacher(?:['’]?s|s['’])? (?:notes?|copy|edition|version|guide|use)\b|\bfor (?:the )?teachers?\b|\bmark(?:ing)? scheme\b|\b(answers|solutions|key(?=\W*(?:$|\()))\b/gi;
const SHEET =
  /^(?:worksheets?|quiz|test|exam|homework|practice|review|unit|lesson|chapter|part|section|page|version|for|to|the|and|teachers?|copy|use|only|do|not|hand|out|print|distribute|share|notes?|possible|sample|suggested|correct|\d+|\p{L})$/iu;
/**
 * A line that only names the part for the teacher: "Answer Key", "Fractions Quiz: Answers", but not "Key terms", "Check the
 * answer key" or "Answers" over lines to write on.
 */
function keyFrom(blocks: Block[], i: number): Block[] | undefined {
  const block = blocks[i];
  const text = block.kind === 'table' ? '' : flatText(block.parts);
  const found = Array.from(text.matchAll(FOR_TEACHER));
  if (!found.length || label(block as TextBlock)) return;
  const words = (text: string) => text.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
  const name = blocks.slice(0, 5).flatMap((b, k) => (b.kind === 'table' || k === i ? [] : words(flatText(b.parts)))); // the name of the worksheet stands in one of its first lines
  const next = blocks.findIndex((b, k) => k > i + 1 && startsNew(b));
  const under = blocks.slice(i + 1, next < 0 ? undefined : next);
  if (/^\W*answer key\W+(?:1|a)[.):]/i.test(text)) return under; // "ANSWER KEY 1) -3   2) 4" in one line
  if (
    !(sectionTitle(block) && /\banswer key\W*$/i.test(text)) &&
    !words(text.replace(FOR_TEACHER, ' ')).every((word) => SHEET.test(word) || name.includes(word))
  )
    return;
  const labelOf = (b?: Block) => (b && b.kind !== 'table' ? label(b) : '');
  const isKey = () => {
    if (found.some(([, unsure]) => !unsure))
      return under.some((b) => (b.kind === 'table' ? !isLines(b) : b.kind === 'picture' || !isRoom(b)));
    // "Answers" may also stand over room to write, "Solutions" over questions about salt water, and "Key" beside a map.
    const asked = blocks.slice(0, i).filter((b) => asksFor(b) || b.answer);
    if (!asked.length || !under.length || asksFor(under[0]) || under.some(hasBlank)) return false;
    return labelOf(under[0]) ? asked.some((b) => labelOf(b) === labelOf(under[0])) : /answers/i.test(text);
  };
  return isKey() ? under : undefined;
}
function keyProblem(blocks: Block[], i: number): Problem[] {
  const under = keyFrom(blocks, i);
  return under
    ? [
        {
          code: 'answer-key',
          why: under.length ? 'Everything under this line goes to the student too.' : 'These answers go to the student too.',
        },
      ]
    : [];
}
/**
 * The answers themselves are no questions, so they get no boxes, unless the teacher said that the student should have this part.
 */
export const keyLines = (blocks: Block[]): Set<Block> =>
  new Set(
    blocks.flatMap((block, i) => {
      const under = 'forAll' in block ? undefined : keyFrom(blocks, i);
      return under ? [block, ...under] : [];
    }),
  );

/** "Part" for "Part B" and "Part B: Graphs". */
const partOf = (block: Block) =>
  block.kind === 'table' ? undefined : /^\s*(\p{L}+) (?:\d+|[A-Z])\s*(?:[:.–-]|$)/u.exec(flatText(block.parts))?.[1];

/**
 * "Find someone who…" as a heading, right over a table or as the name of a column goes on in the lines below it, so its dots are
 * no gap.
 */
function goesOn(blocks: Block[], i: number, { code, at, found = '' }: Problem): boolean {
  if (code !== 'gap' || !/(?:…|\.{3,5})$/.test(found)) return false;
  const [block, next] = [blocks[i], blocks[i + 1]];
  if (block.kind === 'table') return at?.[1] === (block.names ?? 0) && block.rows.length > at[1] + 1;
  return flatText(block.parts).trimEnd().endsWith(found) && !!next && (block.kind === 'heading' || next.kind === 'table');
}

/** Every block with its problems, plus anything in the file that the student page leaves out. */
export function review(worksheet: Worksheet): { blocks: { block: Block; path: Path; problems: Problem[] }[]; file: Problem[] } {
  const parts = Array.from(textBlocks(worksheet.blocks), ({ block }) => block.parts).flat();
  const hues = [...new Set(parts.flatMap((i) => (i.type === 'text' ? [i.colour, i.mark] : [])))].filter(
    (hue) => hue !== undefined,
  );
  const looks = new Set(
    (['line', 'bold', 'italic', 'struck'] as const).filter((look) =>
      parts.some((i) => i.type === 'text' && i[look] && i.text.trim()),
    ),
  );
  const usedNames = namesIn(
    Array.from(textBlocks(worksheet.blocks), ({ block }) =>
      flatText(block.parts.map((p): Part => (p.type === 'math' ? { type: 'text', text: '=' } : p))),
    ),
  ); // a line with an equation has math, whoever typed it
  // With no title, the first line that looks like a heading is most likely the title. "Part B" goes on the level of "Part A".
  let above = worksheet.blocks.some((b) => b.kind === 'heading' && b.level <= 1) ? 1 : 0;
  const levels = new Map(worksheet.blocks.flatMap((b) => (b.kind === 'heading' && partOf(b) ? [[partOf(b), b.level]] : [])));
  const textIn = (blocks: Block[]) =>
    Array.from(textBlocks(blocks), ({ block }) => besideShapes(flatText(block.parts))).join(' ');
  const texts = worksheet.blocks.map((block) => textIn([block]));
  /** Whether the words of a table or the nearest ones above or below a line ask to count. Other rows of dots are passed over. */
  const counts = (i: number) =>
    HAS_SHAPE.test(texts[i]) &&
    (COUNTS.test(texts[i]) ||
      [-1, 1].some((step) => {
        let k = i + step;
        while (k in texts && (ROW.test(texts[k]) || !/\p{L}{2}/u.test(texts[k]))) k += step;
        return COUNTS.test(texts[k] ?? '');
      }));
  /** "1) 45 - 17" under "Subtract.": without any words in its line the dash can only be a minus there, as before a "=". */
  const sums = (i: number) =>
    !/\p{L}{2}/u.test(texts[i]) &&
    /[-–—]/.test(texts[i]) &&
    /^(?!.*\b(?:pages?|chapters?|problems|exercises|questions)\b).*\b(?:subtract|differences?|evaluate|simplify|calculate|compute)\b/is.test(
      texts.findLast((text, k) => k < i && /\p{L}{2}/u.test(text)) ?? '',
    );
  /** Whether the names of what to label have places: "A ____" in a box on the picture, or "1. ____" right under it. */
  const isPlaces = (b?: Block) => !!b && hasBlank(b) && (b.kind === 'table' || !/\p{L}{2}|[=+×÷]/u.test(flatText(b.parts)));
  /** Whether a line or a table is a picture itself: 🍎 🍎 🍎, grass → mouse → owl, a number line, graph paper, a bar with shaded parts. */
  const isDrawn = (b: Block): boolean => {
    const text = textIn([b]);
    if (b.kind !== 'table') return /→.+→/.test(text) || (EMOJI.test(text) && !/\p{L}/u.test(text));
    const cells = b.rows.flat();
    const empty = cells.filter((cell) => !cell.length).length;
    const words = b.rows.map((row) => row.filter((cell) => /[\p{L}\uFFFC]/u.test(textIn(cell))).length);
    return (
      !!b.shaded ||
      // One or two columns of empty cells are room to write.
      (!words.some(Boolean) && (!empty || b.rows.some((row) => row.length > 2))) ||
      // Graph paper can have the names of its axes in it, and bars to color have theirs in front.
      (words.every((n) => n < 2) && b.rows.some((row) => row.length > 4) && empty > (cells.length * 2) / 3) ||
      // A bar graph: numbers in front, empty cells to color, and the names of the bars under them.
      (b.rows.length > 4 &&
        b.rows[0].length > 2 &&
        words.slice(0, -1).every((n) => n < 2) &&
        words.at(-1)! > 1 &&
        empty > cells.length / 2) ||
      cells.flat().some(isDrawn)
    );
  };
  const missing =
    worksheet.lost.some((thing) => !NO_PICTURE.test(thing)) ||
    worksheet.blocks.some(isDrawn) ||
    parts.some(({ type }) => type === 'image')
      ? undefined
      : worksheet.blocks.some(({ kind }) => kind === 'table')
        ? NOT_IN_TABLE
        : NOT_THERE;
  const onPictures = worksheet.blocks.some((b) => b.box && isPlaces(b));
  const places = (i: number) =>
    /\blabel\b/i.test(texts[i]) && (onPictures || isPlaces(worksheet.blocks.find((b, k) => k > i && b.kind !== 'picture')));
  const blocks = worksheet.blocks.map((block, i) => {
    if (block.kind === 'heading') above = block.level;
    const level = Math.min(levels.get(partOf(block)) ?? (above ? Math.max(2, above) : 1), 6);
    // Floating boxes in a row are one question to the teacher, not one for each line in them.
    const found = problems(block, {
      level,
      path: [i],
      hues,
      looks,
      usedNames,
      counts: counts(i),
      sums: sums(i),
      places: places(i),
      missing,
    }).filter((one) => (one.code !== 'text-box' || !worksheet.blocks[i - 1]?.box) && !goesOn(worksheet.blocks, i, one));
    if (found.some(({ code }) => code === 'fake-heading')) above ||= 1;
    const key = keyProblem(worksheet.blocks, i); // then nobody needs to know whether it is a heading or what its letters are
    return {
      block,
      path: [i],
      problems: key.length
        ? [...found.filter(({ code }) => code !== 'fake-heading'), ...key]
        : [...found, ...lettersProblem(worksheet.blocks, i), ...columnsProblem(worksheet.blocks, i)],
    };
  });
  const file: Problem[] = [
    ...worksheet.lost.map((t) => ({
      code: 'not-read' as const,
      why: `${/^link (?:to|on)\b/.test(t) ? 'The words are there, but this link is not' : 'The student hears nothing for this, because it could not be read'}: "${clip(t)}".`,
      found: t,
    })),
    // One that nobody has described yet has a spot of its own, and its form says the same.
    ...parts.flatMap((i) =>
      i.type === 'image' &&
      !canShow(i) &&
      !i.decorative &&
      !i.checked &&
      i.alt &&
      ownWords(i.alt) === i.alt &&
      !looksLikeEquation(i)
        ? [
            {
              code: 'not-read' as const,
              why: `The picture${i.name && ` "${clip(i.name, 6)}"`} is not on the student page, because it is not saved in the file as a PNG or JPEG.`,
              found: i.name,
            },
          ]
        : [],
    ),
    ...worksheet.elsewhere.map(([where, t]) => ({
      code: 'outside-page' as const,
      why: `The student does not hear this, because it is in the file's ${where}: "${clip(t)}".`,
      found: t,
    })),
  ];
  return { blocks, file };
}
