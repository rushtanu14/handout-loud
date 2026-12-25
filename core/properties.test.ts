// Seeded random worksheets. The generator keeps its own count of what it wrote, and the engine has to agree.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { strFromU8, unzipSync } from 'fflate';
import { type Box, type Boxes, boxesOf } from './boxes.ts';
import { applyFix, blockAt } from './fix.ts';
import { groupsOf } from './groups.ts';
import { hear, problems, review, say, sayBox, sayMath, startSpeech } from './listen.ts';
import { asks, hasPlaceToAnswer, withoutSpace } from './questions.ts';
import { marksOf } from './marks.ts';
import { safeMathml } from './mathml.ts';
import { toPage } from './page.ts';
import { inside, readDocx, type Trace } from './read-docx.ts';
import { image, M, makeDocx, p, run, style } from './sample.ts';
import { flatText, startOf, textBlocks, typedMath, wordsAround } from './text.ts';
import type { Block, Fix, Part, Path, Problem, TextBlock, Worksheet } from './types.ts';
import { writeDocx } from './write-docx.ts';

const RUNS = 300;
before(() => startSpeech());

const HOSTILE = [
  '<script>alert(1)</script>',
  '"><img src=x onerror=alert(1)>',
  '</textarea></main><h1>',
  "' onfocus='alert(1)",
  '<!--',
  ']]>',
  '&lt;b&gt;',
  'javascript:alert(1)',
  '${alert(1)}',
  '</style><style>*{}',
  '<math><mi>',
  '\\u003cb>',
  'data-name',
];
const WORDS = [
  'What',
  'Explain',
  'why',
  'the',
  'river',
  'x',
  '=',
  '12',
  'cell?',
  'Name:',
  '1.',
  'a)',
  'B.',
  'Solve',
  'speed.',
  'red line',
  'true or false',
  '(',
  '-',
  '~p',
  '4 · 3',
  '[2, 5)',
  '{1, 2}',
  'x^2',
  '|y|',
  '|',
  '[3]',
  '8 - 3 =',
  '12 – 5',
  '2 × (4 + 3) =',
  'width × (4 + 3)',
  '[5 - (2 + 1)] × 2 =',
  '5!',
  '★ + 5 =',
  'How many ●●●',
  'AB || CD',
  '|||| |',
  '℃.',
];

function sheet(seed: number) {
  let state = seed + 1;
  const random = () => {
    // mulberry32
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const below = (n: number) => Math.floor(random() * n);
  const pick = <T>(items: readonly T[]) => items[below(items.length)];
  const some = (most: number, make: () => string) => Array.from({ length: 1 + below(most) }, make).join('');

  const marks: string[] = []; // every piece of text gets a mark of its own, so losing or doubling one shows
  const mark = () => {
    marks.push(`zq${marks.length}k`);
    return marks.at(-1)!;
  };
  let blanks = 0;
  let mathBlanks = 0;
  let emptyCells = 0;
  let mayBeLeft = 0;
  const words = () => `${pick(WORDS)} ${random() < 0.3 ? `${pick(HOSTILE)} ` : ''}${mark()} `;
  const looks = [
    '',
    '',
    '<w:b/>',
    '<w:i/>',
    '<w:vertAlign w:val="superscript"/>',
    '<w:u w:val="single"/>',
    '<w:strike/>',
    '<w:rStyle w:val="toString"/>',
    '<w:color w:val="C00000"/>',
    '<w:highlight w:val="yellow"/>',
  ];
  const math = (): string => {
    const atom = () =>
      random() < 0.15 ? (mathBlanks++, M.r('___')) : M.r(pick(['x', '2', 'ab', '3.5', '−', '=', '<', '&', '"']));
    const e = (deep: number): string =>
      deep && random() < 0.6
        ? pick([
            () => M.frac(e(deep - 1), e(deep - 1)),
            () => M.sup(e(deep - 1), e(deep - 1)),
            () => M.sqrt(e(deep - 1)),
            () => M.paren(pick(['(', '[', '&quot;', '&lt;']), ')', e(deep - 1)),
            () => M.matrix([[e(0), e(0)]]),
            () => M.nary('∑', e(0), e(0), e(deep - 1)),
          ])()
        : atom();
    return M.math(M.text(`${mark()} `), e(2), M.r('+'), e(1)); // the sign keeps two blanks in a row from being one long blank
  };
  const field = (code: string, result = '') =>
    `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r>${result && `<w:r><w:fldChar w:fldCharType="separate"/></w:r>${result}`}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const shape = (inner: string) => `<wps:wsp><wps:spPr><a:prstGeom xmlns:a="a" prst="rect"/></wps:spPr>${inner}</wps:wsp>`;
  const textBox = (inner: string) => shape(`<wps:txbx><w:txbxContent>${inner}</w:txbxContent></wps:txbx>`);
  const drawing = (inner: string, about = '') =>
    `<w:r><w:drawing><wp:docPr id="9" name="Drawing"${about}/>${inner}</w:drawing></w:r>`;
  const inline = () =>
    pick([
      () => run(words(), pick(looks)),
      () => run(words(), pick(looks)),
      () => run(words()),
      () => (blanks++, `${run('_'.repeat(3 + below(50)))}${run(' then ')}`),
      () => (blanks++, `${run('__', '<w:b/>')}${run('___')}${run(' then ')}`),
      () => (blanks++, `${run('\t\t', '<w:u w:val="single"/>')}${run(' then ')}`),
      () =>
        `${run(pick(['x', '3x', 'x + 1', '(a - b)', 'v_', 'C', '40', 'cm']))}${run(pick(['2', 'n', '-1', '0', 'th', 'x+1']), '<w:vertAlign w:val="superscript"/>')}${run(pick([' + 1 = 5 ', ' or ', '. ', ' - 4y', ')']))}`,
      math,
      () => image(1 + below(2), pick(HOSTILE), 1 + below(5), 0.5 + below(3), random() < 0.5 ? pick(HOSTILE) : ''),
      () => `<w:hyperlink r:id="${pick(['good', 'bad'])}">${run(words())}</w:hyperlink>`,
      () => `<w:ins>${run(words())}</w:ins><w:del><w:r><w:delText>gone</w:delText></w:r></w:del>`,
      () => run(words(), '<w:vanish/>'),
      () => `<m:oMath><m:strange><m:r><m:t>${mark()}</m:t></m:r></m:strange></m:oMath>`,
      () =>
        `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wps:txbx><w:txbxContent>${p(run(words()))}</w:txbxContent></wps:txbx></w:drawing></mc:Choice><mc:Fallback><w:t>copy</w:t></mc:Fallback></mc:AlternateContent></w:r>`,
      () => `<w:sdt><w:sdtContent>${run(words())}</w:sdtContent></w:sdt>`,
      () =>
        run(
          words(),
          pick([
            '<w:color w:val="FFFFFF"/>',
            '<w:color w:val="000000" w:themeColor="background1"/>',
            '<w:highlight w:val="black"/>',
          ]),
        ),
      // The writer changes no words in a field, so there is nothing to put right in these two.
      () => field('HYPERLINK "https://example.org/?a=1&amp;b=2"', run(`the video ${mark()} `)),
      () =>
        `<w:fldSimple w:instr="HYPERLINK &quot;https://example.org/?a=1&amp;b=2&quot;">${run(`the video ${mark()} `)}</w:fldSimple>`,
      () => (random() < 0.5 ? field('EQ \\f(3,4)') : '<w:fldSimple w:instr="EQ \\f(x,2)"/>'),
      () => field(`MACROBUTTON NoMacro [${mark()}]`),
      () => drawing(`${shape('')}${textBox(p(run(words())))}`, random() < 0.5 ? ' descr="A cell"' : ''),
      () => (emptyCells++, drawing(textBox(p('')))),
    ])();
  const COLONS = [
    'the ratio 12:16 ',
    '3:4 = x:12 ',
    '3 : 4 ',
    '1:2:3 ',
    'at 8:15 ',
    'puppy : dog :: kitten : ',
    'hot:cold::up:down ',
    'Note: see 4 : 5 ',
    '3 cats : 4 dogs ',
    'the ratio of boys : girls ',
    '9:3:3:1 ',
    'Scale: 1 cm : 5 km ',
    'AB : BC = 3 : ',
    'Na+ and Cl- ',
    '0.333... ',
    '1 + 2 + ... + 9 ',
    '3 : 4 ',
    'mix it 2:1 ',
    '3x^2 : 4x = 5 : (x + 1) ',
    '(a : b) = 2 : 5 ',
  ];
  const SUMS = ['2) 6)72 ', '7 ) 84 ', 'a) 5)65 b) 3)27 ', 'puppy : dog :: kitten : cat ']; // on lines of their own, where no cell is empty for them
  const paragraph = () =>
    seed >= LATER && random() < 0.15
      ? p(run(pick(SUMS)))
      : p(
          `${seed < LATER ? run(`${mark()} `) : run(random() < 0.6 ? pick(COLONS) : `${mark()} `)}${seed < LATER || random() < 0.6 ? some(4, inline) : ''}`,
          pick([
            '',
            '',
            style('Heading2'),
            style('nothing'),
            ...[0, 1, 2].map((l) => `<w:numPr><w:ilvl w:val="${l}"/><w:numId w:val="1"/></w:numPr>`),
          ]),
        );
  const table = (deep: number): string => {
    const [high, wide] = [1 + below(4), 1 + below(4)];
    const cells = Array.from({ length: high }, () =>
      Array.from({ length: wide }, () => (random() < 0.35 ? '' : some(2, () => block(deep - 1)))),
    );
    // In front of "1. osmosis" an empty first cell is a place to write, not the corner of the table, when the ones under it are
    // empty too.
    const corner =
      high > 1 &&
      cells[0].some(Boolean) &&
      (cells.some(([first]) => first) || !cells[0].some((content) => /^<w:p><w:pPr><w:numPr><w:ilvl w:val="[01]"/.test(content)));
    cells.forEach((row, r) =>
      row.forEach((content, c) => {
        if (content || (corner && r + c === 0)) return;
        emptyCells++;
        const numbered = (next: string) => /^<w:p><w:pPr><w:numPr>/.test(next) || asks(next.replace(/<[^>]*>/g, ' '));
        if ([...row, ...(cells[r - 1] ?? [])].some(numbered)) mayBeLeft++; // after the last question of a grid, or next to b), c) and d)
      }),
    );
    return `<w:tbl>${cells.map((row, r) => `<w:tr>${r === 0 && random() < 0.4 ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${row.map((content) => `<w:tc>${content || p('')}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
  };
  const bold = (deep: number) => {
    const [word, more] = [pick(['Part', 'Part', 'Part', 'Name:', 'Answer', 'Why']), random() < 0.5 ? mark() : ''];
    if (word === 'Name:' && !more && deep === 2) blanks++; // room to write, but not in a cell
    return p(run(`${word} ${more}`, '<w:b/>'));
  };
  const block = (deep: number): string => (deep > 0 && random() < 0.25 ? table(deep) : random() < 0.2 ? bold(deep) : paragraph());
  const written = (random() < 0.5 ? p(run(mark()), style('Heading1')) : '') + some(7, () => block(2));
  const body = /<w:(?:t|drawing)[ >]/.test(written) ? written : written + p(run(mark())); // a sheet of empty cells has nothing to change
  const bytes = makeDocx(body, [
    ['good', 'hyperlink', 'https://example.org/?a=1&b="2"', 'External'],
    ['bad', 'hyperlink', 'javascript:alert(1)', 'External'],
  ]);
  const trace = {} as Trace;
  return {
    bytes,
    trace,
    worksheet: readDocx(bytes, DOMParser, trace),
    marks,
    blanks,
    mathBlanks,
    emptyCells,
    mayBeLeft,
    random,
    below,
    pick,
  };
}

/**
 * Words and fractions that Word keeps in a field, and drawings with words in them. The writer puts nothing else in their place,
 * and says so.
 */
const fixed = (q: Part) =>
  q.type === 'text'
    ? !!q.href?.endsWith('b=2')
    : q.type === 'math'
      ? /<mfrac><m.>[3x]<\/m.><mn>[24]<\/mn><\/mfrac><\/math>$/.test(q.mathml)
      : q.type === 'image' && q.name === 'Drawing';
/** Something a teacher could do to this worksheet, anywhere in it. */
function anyFix(
  worksheet: Worksheet,
  { below, pick }: Pick<ReturnType<typeof sheet>, 'below' | 'pick'>,
): { path: Path; fix: Fix } {
  const spots: { path: Path; fix: Fix }[] = [];
  const visit = (blocks: Block[], base: Path) =>
    blocks.forEach((block, i) => {
      const path = [...base, i];
      if (block.kind === 'table')
        return (
          block.rows.flat(2).length && spots.push({ path, fix: { kind: 'header-row' } }),
          block.rows.forEach((row, r) => row.forEach((cell, c) => visit(cell, [...path, r, c])))
        );
      spots.push(
        { path, fix: { kind: 'heading', level: 1 + below(6) } },
        { path, fix: { kind: 'answer-space', lines: pick([0, 1, 3] as const) } },
      );
      block.parts.forEach((q, part) => {
        if (q.type === 'text' && !block.parts.slice(...wordsAround(block.parts, part)).some(fixed)) {
          const words = flatText(block.parts.slice(...wordsAround(block.parts, part))).split(' ');
          words.splice(below(words.length), below(3), ...pick([[], ['new'], [pick(HOSTILE), '____', 'new']]));
          for (const text of [`${pick(HOSTILE)} ____ new`, words.join(' ')])
            if (text.trim()) spots.push({ path, fix: { kind: 'reword', part, text } });
        }
        if (q.type === 'image')
          spots.push({ path, fix: { kind: 'describe', part, text: pick(HOSTILE) } }, { path, fix: { kind: 'decorative', part } });
        if (q.type !== 'blank' && !block.parts.some((other) => fixed(other) || (other.type === 'blank' && other.added)))
          spots.push({ path, fix: { kind: 'equation', part, mathml: '<mfrac><mi>d</mi><mi>t</mi></mfrac>' } });
      });
    });
  visit(worksheet.blocks, []);
  return pick(spots);
}

const freeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) Object.values(Object.freeze(value)).forEach(freeze);
  return value;
};
/**
 * From this one on they also have ratios, analogies, divisions, ions, and dots. The ones before stay as they were, for the list
 * below.
 */
const LATER = 10_000;
/**
 * These broke a rule once, when ten times as many were tried: signs inside brackets, a name beside an equation, a box that goes
 * and moves the next one.
 */
const ONCE = [358, 591, 632, 733, 763, 804, 1032, 1181, 1196, 1762, 2474, 2499];
const each = (check: (s: ReturnType<typeof sheet>) => void) => {
  for (const seed of [...Array(RUNS).keys(), ...ONCE, ...Array.from({ length: RUNS / 3 }, (_, k) => LATER + k)]) {
    try {
      const made = sheet(seed);
      freeze(made.worksheet); // so any change to the worksheet by review, toPage or a fix throws
      check(made);
    } catch (error) {
      throw new Error(`seed ${seed}: ${(error as Error).message}`, { cause: error });
    }
  }
};
const textIn = (w: Worksheet) =>
  Array.from(textBlocks(w.blocks), ({ block }) =>
    block.parts.map((i) => (i.type === 'text' ? i.text : i.type === 'math' ? i.mathml : '')).join(''),
  ).join('\n');

test(`${RUNS} random worksheets: every piece of text is in a block or reported, once`, () => {
  each(({ worksheet, marks }) => {
    const everywhere = [textIn(worksheet), ...worksheet.lost, ...worksheet.elsewhere.map(([, t]) => t)].join('\n');
    const found = Array.from(everywhere.matchAll(/zq\d+k/g), (m) => m[0]);
    assert.deepEqual(found.toSorted(), marks.toSorted());
    assert.ok(!/gone|copy/.test(everywhere));
  });
});

test(`${RUNS} random worksheets: one box for each blank, open question and empty cell, and one name field`, () => {
  each(({ worksheet, blanks, mathBlanks, emptyCells, mayBeLeft }) => {
    const answers = Array.from(textBlocks(worksheet.blocks)).filter(({ block }) => block.answer).length;
    const page = toPage(worksheet, 'Test.docx');
    const boxes = page.slice(page.indexOf('<main>'), page.indexOf('<section')).match(/<(?:input|textarea)[ >]/g) ?? [];
    const own = /<label class="with-box">Name <input/.test(page) ? 1 : 0;
    const most = blanks + mathBlanks + emptyCells + answers + own;
    assert.ok(boxes.length <= most && boxes.length >= most - mayBeLeft, `${boxes.length} boxes, not ${most}`);
    assert.equal(page.match(/ id="name"/g)?.length, 1);
    const ids = Array.from(page.matchAll(/ id="([^"]*)"/g), ([, id]) => id);
    assert.equal(new Set(ids).size, ids.length, 'every box is kept under a mark of its own');
  });
});

test(`${RUNS} random worksheets: the preview says every box by the name it has on the page, in the same order`, () => {
  each(({ worksheet }) => {
    const names = Array.from(
      toPage(worksheet, 'Test.docx').matchAll(/<(?:input|textarea)[^>]* aria-label="([^"]*)"/g),
      ([, name]) => name.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(+code)),
    );
    const boxes = boxesOf(worksheet.blocks);
    assert.deepEqual(
      Array.from(boxes.values())
        .flat()
        .map(({ name }) => name),
      names,
    );
    assert.equal(new Set(names).size, names.length, 'two boxes have one name');
    const heard = worksheet.blocks.map((block) => say(block, { boxes })).join('\n');
    assert.equal(heard.match(/\bedit\b/g)?.length ?? 0, names.length);
    let from = 0;
    for (const box of Array.from(boxes.values()).flat()) {
      const at = heard.indexOf(sayBox(box), from);
      assert.ok(at >= 0, `${sayBox(box)} is not heard after the box before it`);
      from = at + sayBox(box).length;
    }
  });
});

test(`${RUNS} random worksheets: a sign nobody hears belongs to one spot, and with the words offered there it is heard`, () => {
  each(({ worksheet }) => {
    for (const { block, path } of textBlocks(worksheet.blocks)) {
      const { parts } = block;
      const unheard = (parts: Part[]) =>
        hear({ ...block, parts }).flatMap(({ silent, part = 0, from, to }) =>
          silent && from !== undefined
            ? [{ part, at: startOf(parts, part) + from, signs: flatText([parts[part]]).slice(from, to) }]
            : [],
        );
      const spots = problems(block).filter(({ code }) => code === 'sign');
      const minus = problems(block)
        .filter(({ code }) => code === 'minus' || code === 'ratio')
        .map(({ part, from }) => startOf(parts, part!) + from!);
      const math = typedMath(parts);
      assert.deepEqual(
        problems(block)
          .filter(({ code }) => code === 'typed-math')
          .map(({ found }) => found),
        math.map(({ text }) => text),
      );
      for (const { part, at } of unheard(parts)) {
        const mine = spots.filter((spot) => wordsAround(parts, spot.part!)[0] === wordsAround(parts, part)[0]);
        if (!minus.includes(at) && !math.some(({ start, end }) => at >= start && at < end))
          assert.equal(mine.length, 1, flatText(parts));
      }
      for (const { part, ready } of spots)
        for (const { line } of ready!) {
          const next = blockAt(applyFix(worksheet, path, { kind: 'reword', part: part!, text: line }), path) as TextBlock;
          const silent = (parts: Part[]) => unheard(parts).flatMap(({ signs }) => signs.match(/[^\p{L}\p{N}\s]/gu) ?? []).length;
          assert.ok(silent(next.parts) < silent(parts), line);
          assert.ok(
            !problems(next).some(
              (spot) => spot.code === 'sign' && wordsAround(next.parts, spot.part!)[0] === wordsAround(parts, part!)[0],
            ),
            line,
          );
        }
    }
  });
});

test(`${RUNS} random worksheets: one press leaves nothing of what it puts right, and all the rest is with the teacher`, () => {
  const seen = new Map<string, number>();
  /** An equation between two signs parts the words they stand in, so all signs of a line count as one. */
  const names = (spots: { path: Path; problem?: Problem }[]) =>
    spots
      .map(({ path, problem }) => `${problem!.code} ${path}`)
      .filter((name) => !name.startsWith('blank'))
      .toSorted()
      .filter((name, k, all) => !name.startsWith('sign') || name !== all[k - 1]);
  each(({ bytes, worksheet }) => {
    const boxes = boxesOf(worksheet.blocks);
    const { sure, yours } = groupsOf(worksheet, boxes);
    const open = (w: Worksheet) =>
      names(review(w).blocks.flatMap(({ path, problems }) => problems.map((problem) => ({ path: problem.at ?? path, problem }))));
    const spots = sure.flatMap((group) => (seen.set(group.kind, (seen.get(group.kind) ?? 0) + group.spots.length), group.spots));
    assert.equal(spots.filter(({ fix }) => !fix).length, Array.from(boxes.values()).flat().length);
    const fixes = spots.filter(({ fix }) => fix);
    assert.deepEqual(names([...fixes, ...yours]), open(worksheet));
    // Each one lands where it belongs, also when a line has several, and nothing new turns up.
    assert.deepEqual(open(fixes.reduce((now, { path, fix }) => applyFix(now, path, fix!), worksheet)), names(yours));
    for (const { was, now } of sure) assert.ok(was !== now && now, was);
    assert.deepEqual(
      writeDocx(
        bytes,
        fixes.map(({ path, fix }) => ({ path, fix: fix! })),
        DOMParser,
      ).left,
      [],
    );
  });
  assert.ok(
    ['boxes', 'minus', 'ratio', 'analogy', 'division', 'math', 'heading'].every((kind) => seen.get(kind)! > 20),
    JSON.stringify([...seen]),
  );
});

// Reads the page strictly: anything that looks like a tag has to be one the page is allowed to write.
const ALLOWED = new Map(
  Object.entries({
    h1: '',
    h2: '',
    h3: '',
    p: 'id role',
    label: 'for class',
    strong: '',
    u: '',
    s: '',
    sup: '',
    sub: '',
    em: '',
    br: '',
    a: 'href',
    img: 'src alt width',
    span: 'class aria-hidden id role',
    mark: 'class',
    input: 'type id data-q data-asks autocomplete aria-label',
    textarea: 'rows id data-q data-asks autocomplete aria-label readonly aria-describedby',
    ul: '',
    ol: 'type',
    li: 'value class',
    div: 'class role aria-label tabindex id hidden',
    dialog: 'id aria-labelledby',
    table: '',
    thead: '',
    tbody: '',
    tr: '',
    th: 'scope colspan rowspan',
    td: 'colspan rowspan',
    section: 'id aria-label hidden',
    button: 'type id aria-describedby hidden',
    main: '',
    math: 'xmlns display',
    mrow: '',
    mi: 'mathvariant',
    mn: 'mathvariant',
    mo: '',
    mtext: '',
    mfrac: 'linethickness',
    msqrt: '',
    mroot: '',
    msup: '',
    msub: '',
    msubsup: '',
    munder: '',
    mover: 'accent',
    munderover: '',
    mtable: '',
    mtr: '',
    mtd: '',
  }).map(([name, attributes]) => [name, new Set(attributes.split(' '))]),
);
test(`${RUNS} random worksheets: hostile text, descriptions, names and links stay text`, () => {
  each(({ worksheet }) => {
    const page = toPage(worksheet, 'Test.docx');
    assert.equal(page.match(/<script/g)?.length, 1);
    const main = page.slice(page.indexOf('<main>'), page.indexOf('<script>')).replace('</main>', '');
    for (const [, inner] of main.matchAll(/<([^/][^>]*)>/g)) {
      const [name] = inner.split(/[ >]/);
      assert.ok(ALLOWED.has(name), `tag ${name}`);
      const rest = inner.slice(name.length).replace(/ ([\w-]+)(?:="([^"]*)")?/g, (_, key: string, value = '') => {
        assert.ok(ALLOWED.get(name)!.has(key), `${key} on ${name}`);
        if (key === 'href') assert.match(value, /^https:\/\/example\.org\/\?a=1&#38;b=(?:2|&#34;2&#34;)$/);
        if (key === 'src') assert.match(value, /^data:image\/png;base64,[\w+/=]+$/);
        return '';
      });
      assert.equal(rest, '', inner);
    }
  });
});

test(`${RUNS} random worksheets: one fix changes one block and nothing else, and what is fixed can be read and exported`, () => {
  each(({ worksheet, random, below, pick }) => {
    const { path, fix } = anyFix(worksheet, { below, pick });
    const next = applyFix(worksheet, path, fix);

    // Walk down both worksheets: everything beside the path is the very same object.
    let [was, now]: [Block[], Block[]] = [worksheet.blocks, next.blocks];
    for (let at = 0; ; at += 3) {
      assert.equal(now.length, was.length);
      was.forEach((b, i) => assert.equal(now[i] === b, i !== path[at]));
      const [a, b] = [was[path[at]], now[path[at]]];
      if (at === path.length - 1 || a.kind !== 'table' || b.kind !== 'table') break;
      const [r, c] = [path[at + 1], path[at + 2]];
      a.rows.forEach((row, y) => row.forEach((cell, x) => assert.equal(b.rows[y][x] === cell, !(y === r && x === c))));
      [was, now] = [a.rows[r][c], b.rows[r][c]];
    }
    const target = blockAt(next, path);
    if (fix.kind === 'equation' && target.kind !== 'table') {
      const before = blockAt(worksheet, path);
      const keep = (b: Block) => (b.kind === 'table' ? 0 : b.parts.filter((q) => q.type !== 'text').length);
      assert.equal(target.parts.filter((q) => q.type === 'math' && q.mathml.includes('<mi>d</mi><mi>t</mi>')).length, 1);
      assert.ok(keep(target) >= keep(before)); // no blank, picture or other equation went missing
    }
    if (fix.kind === 'reword' && target.kind !== 'table')
      assert.ok(
        target.parts
          .map((q) => (q.type === 'text' ? q.text : q.type === 'blank' ? q.raw : '\n'))
          .join('')
          .includes(fix.text),
      );
    const numbers = Array.from(textBlocks(next.blocks), ({ block }) =>
      block.parts.flatMap((q) => (q.type === 'blank' ? [q.n] : [])),
    ).flat();
    assert.equal(new Set(numbers).size, numbers.length);
    for (const { block, problems } of review(next).blocks) {
      assert.equal(typeof say(block, random() < 0.5 ? { boxes: boxesOf(next.blocks) } : {}), 'string');
      for (const q of problems) {
        const here = q.at ? blockAt(next, q.at) : block;
        if (q.part !== undefined) assert.ok(here.kind !== 'table' && here.parts[q.part], q.code);
        if (q.found && here.kind !== 'table') assert.ok(flatText(here.parts).includes(q.found), q.code);
        assert.ok(q.why.split(/\s+/).length <= 30, q.why);
      }
    }
    toPage(next, 'Test.docx');
  });
});

test(`${RUNS} random worksheets: when one line changes, an answer comes back to its own box or to none`, () => {
  /** The mark of every box, and where the box stands: in which block or cell, and as which one there. */
  const placesIn = ({ blocks }: Worksheet) => {
    const boxes = boxesOf(blocks);
    const places = new Map<Box, string>();
    const put = (keys: object[], place: string) =>
      keys.flatMap((key) => boxes.get(key) ?? []).forEach((box, k) => places.set(box, `${place} box ${k}`));
    const visit = (blocks: Block[], base: Path) =>
      blocks.forEach((b, i) => {
        if (b.kind !== 'table') return put([...b.parts, b], `${[...base, i]}`);
        b.rows.forEach((row, r) =>
          row.forEach((cell, c) => {
            put([cell], `${[...base, i, r, c]}`);
            visit(cell, [...base, i, r, c]);
          }),
        );
      });
    visit(blocks, []);
    const marks = marksOf(blocks, boxes);
    assert.equal(places.size, marks.size);
    return new Map(Array.from(places, ([box, place]) => [marks.get(box)!.mark, place]));
  };
  let back = 0;
  let boxes = 0;
  each(({ worksheet, below, pick }) => {
    const was = placesIn(worksheet);
    const { path, fix } = anyFix(worksheet, { below, pick });
    for (const [mark, place] of placesIn(applyFix(worksheet, path, fix))) {
      boxes++;
      if (was.has(mark)) (back++, assert.equal(place, was.get(mark), JSON.stringify(fix)));
    }
  });
  assert.ok(back > boxes / 2, `${back} of ${boxes} come back`);
});

test(`${RUNS} random worksheets: "No boxes here" takes out the boxes of one line or table, and an answer in another box still finds it`, () => {
  let [taken, others, back] = [0, 0, 0];
  each(({ worksheet, below }) => {
    const inIt = (b: Block): object[] =>
      b.kind === 'table' ? b.rows.flat().flatMap((cell) => [cell, ...cell.flatMap(inIt)]) : [b, ...b.parts];
    const was = boxesOf(worksheet.blocks);
    const line = below(worksheet.blocks.length);
    const gone = new Set(inIt(worksheet.blocks[line]));
    const { blocks } = applyFix(worksheet, [line], { kind: 'answer-space', lines: null });
    const boxes = boxesOf(blocks);
    assert.deepEqual(
      [...boxes.keys()],
      [...was.keys()].filter((key) => !gone.has(key)),
    );
    taken += was.size - boxes.size;
    const places = (blocks: Block[], boxes: Boxes) =>
      new Map(
        Array.from(marksOf(blocks, boxes), ([box, { mark }]) => [mark, [...boxes].find(([, list]) => list.includes(box))![0]]),
      );
    const before = places(worksheet.blocks, was);
    for (const [mark, place] of places(blocks, boxes)) {
      others++;
      if (before.has(mark)) (back++, assert.equal(place, before.get(mark)));
    }
    const heard = blocks.map((block) => say(block, { boxes })).join('\n');
    const names = Array.from(toPage({ ...worksheet, blocks }, 'Test.docx').matchAll(/<(?:input|textarea)[^>]* aria-label=/g));
    assert.deepEqual(
      [heard.match(/\bedit\b/g)?.length ?? 0, names.length],
      [Array.from(boxes.values()).flat().length, Array.from(boxes.values()).flat().length],
    );
  });
  assert.ok(
    taken > RUNS / 2 && back > others * 0.9,
    `${taken} boxes were taken out, and ${back} of the ${others} others keep their answers`,
  );
});

test(`${RUNS} random equations: every one passes the page's gate unchanged and has words`, () => {
  each(({ worksheet }) => {
    for (const { block } of textBlocks(worksheet.blocks))
      for (const q of block.parts)
        if (q.type === 'math') {
          assert.equal(safeMathml(q.mathml), q.mathml.replace(/<!--.*?-->/g, ''));
          assert.ok(sayMath(q.mathml));
        }
  });
});

test(`${RUNS} random worksheets: a copy of the Word file with the fixes in it reads as the fixed worksheet, and nothing else in it changes`, () => {
  /** What a worksheet says. Ids and what only the student page has are not in the file. */
  const said = ({ lost: _, ...rest }: Worksheet) =>
    JSON.parse(
      JSON.stringify(rest, (key, value) =>
        ['id', 'n', 'checked', 'answer', 'part', 'sub', 'asks', 'about'].includes(key)
          ? undefined
          : Array.isArray(value)
            ? value.filter((part) => !part?.added)
            : value || undefined,
      ),
    );
  each(({ bytes, trace, worksheet, below, pick }) => {
    const after = (steps: ReturnType<typeof anyFix>[]) =>
      steps.reduce((now, { path, fix }) => applyFix(now, path, fix), worksheet);
    let steps: ReturnType<typeof anyFix>[] = [];
    for (let n = below(6); n >= 0; n--) steps.push(anyFix(after(steps), { below, pick }));
    if (below(2)) {
      // undo takes the last thing done to a line out of the list, wherever it is
      const [line] = pick(steps).path;
      steps = steps.toSpliced(
        steps.findLastIndex(({ path }) => path[0] === line),
        1,
      );
    }
    const copy = writeDocx(bytes, steps, DOMParser);
    assert.deepEqual(copy.left, []);
    const again = readDocx(copy.bytes, DOMParser);
    assert.deepEqual(said(again), said(after(steps)));

    const [was, now] = [bytes, copy.bytes].map((file) => unzipSync(file));
    const { lines, right, parts, same } = copy.proof;
    assert.deepEqual(
      [right, parts - same],
      [lines, Object.keys(now).filter((name) => Buffer.compare(now[name], was[name])).length],
    );
    // What cannot be read in an equation leaves the file only with that equation, and a dead link with its words.
    const [had, has] = [worksheet, again].map(({ lost }) => lost.filter((words) => !words.startsWith('link to ')));
    const missing = had.filter((words) => !has.includes(words));
    assert.ok(
      has.length + missing.length === had.length && missing.length <= steps.filter(({ fix }) => fix.kind === 'equation').length,
    );
    for (const words of missing) assert.ok(!strFromU8(now['word/document.xml']).includes(words));
    assert.deepEqual(Object.keys(now), Object.keys(was));
    for (const name of Object.keys(was))
      if (!/^word\/(?:document|styles)\.xml$/.test(name)) assert.deepEqual(now[name], was[name]);
    assert.ok(strFromU8(now['word/styles.xml']).startsWith(strFromU8(was['word/styles.xml']).replace('</w:styles>', '')));
    const touched = steps
      .filter(({ fix }) => fix.kind !== 'answer-space')
      .map(({ path }) => blockAt(worksheet, path))
      .map((b) => (b.kind === 'table' ? trace.tables.get(b.rows)!.t : trace.lines.get(b.parts)!.p));
    const roots = [
      trace.root,
      new DOMParser().parseFromString(strFromU8(now['word/document.xml']), 'text/xml').documentElement as unknown as Element,
    ];
    const [before, next] = roots.map((root) => Array.from(root.getElementsByTagName('w:p')));
    assert.equal(next.length, before.length);
    before.forEach((p, i) => {
      if (!touched.some((n) => n === p || inside(n, (up) => up === p))) assert.equal(String(next[i]), String(p));
    });
    for (const root of roots)
      for (const n of [...Array.from(root.getElementsByTagName('w:trPr')), ...Array.from(root.getElementsByTagName('w:p'))])
        n.parentNode?.removeChild(n);
    assert.equal(String(roots[1]), String(roots[0]));
  });
});

/** What stands on real worksheets and asks something, or stands next to that and changes what it means. */
const ASKING = [
  'Solve for x.',
  'x + 5 = 12',
  '2x = 14',
  '5(3) + 2',
  '12 + 7',
  'Subtract.',
  '45 - 17',
  'Draw an array.',
  'Compare the fractions.',
  'Observations:',
  'Write a story about a dragon.',
  'Look at the map. List three rivers.',
  'Unscramble the word.',
  'Who is the main character?',
  'Why did the Nile flood?',
  'Directions: Answer in complete sentences.',
  'Procedure',
  'Fill the cup with water.',
  'Read chapter 4.',
  'True or false?',
  'Iron is a metal.',
  'Word bank: river, lake',
  'Choose one:',
  'red',
  'blue',
  'The sky is ____.',
  'Name: ____',
  'Part B',
  'Which is larger, 5(3) or 3 × (4 + 1)?',
  'Write the past tense.',
  'go',
  'Profit = income – cost',
  'What is x^2 ÷ 4?',
];
/**
 * What the app does when the teacher takes the first answer to a spot. It is undefined for the answers that give a place, and for
 * the spots that need more than a press.
 */
function firstAnswer(block: Block, { code, suggest, part = 0, from = 0, found, ready }: Problem): Fix | undefined {
  if (code === 'table-no-header') return { kind: 'header-row' };
  if (block.kind === 'table') return;
  if (code === 'fake-heading') return { kind: 'heading', level: suggest ?? 2 };
  if (code === 'minus') return { kind: 'minus', part, from };
  if (code === 'typed-math') return { kind: 'equation', part, found, from, mathml: '<mfrac><mi>d</mi><mi>t</mi></mfrac>' };
  if (code === 'sign') return { kind: 'reword', part, text: ready?.[0]?.line ?? 'other words' };
}
test(`${RUNS} random worksheets: what asks for something without a place to answer does so after every fix, until there is a place`, () => {
  let kept = 0;
  each(({ random, below, pick }) => {
    const line = (k: number) =>
      p(run(`${pick(['', '', '', `${k + 1}. `, `${'abcdefgh'[k]}) `])}${pick(ASKING)}`, pick(['', '', '', '<w:b/>'])));
    const lines = Array.from({ length: 3 + below(6) }, (_, k) =>
      random() < 0.15 ? `<w:tbl><w:tr>${[0, 1, 2].map((c) => `<w:tc>${line(c)}</w:tc>`).join('')}</w:tr></w:tbl>` : line(k),
    );
    const worksheet = readDocx(makeDocx(lines.join('')), DOMParser);
    const listed = withoutSpace(worksheet.blocks);
    let now = worksheet;
    for (const { path, problem } of review(worksheet)
      .blocks.flatMap(({ path, problems }) => problems.map((problem) => ({ path: problem.at ?? path, problem })))
      .reverse()) {
      const fix = firstAnswer(blockAt(now, path), problem);
      if (!fix) continue;
      now = applyFix(now, path, fix);
      const left = new Set(withoutSpace(now.blocks));
      const settled = listed.filter((i) => !left.has(i) && !hasPlaceToAnswer(now.blocks.slice(i, i + 4)));
      assert.deepEqual(
        settled.map((i) => say(worksheet.blocks[i])),
        [],
        `${JSON.stringify(fix)} at ${path}: ${worksheet.blocks.map((b) => say(b)).join(' / ')}`,
      );
      kept += listed.length;
    }
  });
  assert.ok(kept > RUNS, `${kept}`);
});
