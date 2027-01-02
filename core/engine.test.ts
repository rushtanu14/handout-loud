// Reading, math, what is heard, what is flagged, and fixing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { applyFix, blockAt, sameBlocks } from './fix.ts';
import { boxesOf } from './boxes.ts';
import { hear, MOST, problems, review, say, sayMath, startSpeech } from './listen.ts';
import { safeMathml } from './mathml.ts';
import { toPage } from './page.ts';
import { withoutSpace } from './questions.ts';
import { MAX_FILE, NotReadable, readDocx, repack } from './read-docx.ts';
import { image, M, makeDocx, p, run } from './sample.ts';
import { flatText } from './text.ts';
import type { Block, Part, TableBlock, TextBlock, Worksheet } from './types.ts';

const { r, plain, text, frac, sup, sub, sqrt, root, nary, paren, matrix, lines, func, accent, math } = M;
const read = (...args: Parameters<typeof makeDocx>) => readDocx(makeDocx(...args), DOMParser);
const words = (w: Worksheet) => w.blocks.map((b) => say(b));
const onPage = (blocks: Block[]) => blocks.map((b) => say(b, { boxes: boxesOf(blocks) }));
const partsOf = (body: string) => (read(body).blocks[0] as TextBlock).parts;
const equation = (...parts: string[]) => partsOf(p(math(...parts)))[0] as Extract<Part, { type: 'math' }>;
const codes = (body: string) => review(read(body)).blocks.flatMap((b) => b.problems.map((q) => q.code));
const SUP = '<w:vertAlign w:val="superscript"/>';
const UNDERLINE = '<w:u w:val="single"/>';
const cell = (inner: string, pr = '') => `<w:tc>${pr && `<w:tcPr>${pr}</w:tcPr>`}${inner}</w:tc>`;
const tbl = (...rows: string[][]) => `<w:tbl>${rows.map((c) => `<w:tr>${c.join('')}</w:tr>`).join('')}</w:tbl>`;
/** How long this process has worked, in milliseconds. It stands still while a busy computer lets others go first. */
const worked = () => {
  const { user, system } = process.cpuUsage();
  return (user + system) / 1000;
};
before(() => startSpeech());

test('sample: every block comes back, in order, with the right kind and answer space', () => {
  const { blocks } = read();
  assert.deepEqual(
    blocks.map((b) => b.kind),
    [
      'heading',
      'paragraph',
      'heading',
      'list item',
      'equation',
      'paragraph',
      'list item',
      'paragraph',
      'picture',
      'list item',
      'paragraph',
      'paragraph',
      'picture',
      'list item',
      'table',
    ],
  );
  assert.deepEqual(
    blocks.flatMap((b, i) => (b.kind !== 'table' && b.answer ? [[i, b.answer]] : [])),
    [[6, 3]],
  );
});

test('sample: exactly the planted problems are found, each pointing at its part', () => {
  const found = review(read())
    .blocks.map((b, i) => [i + 1, ...b.problems.map((q) => q.code)])
    .filter((f) => f.length > 1);
  assert.deepEqual(found, [
    [2, 'blank'],
    [4, 'typed-math'],
    [6, 'blank'],
    [8, 'fake-heading'],
    [9, 'picture-no-description'],
    [10, 'needs-colour', 'needs-position'],
    [11, 'blank'],
    [13, 'equation-picture'],
  ]);
  const { blocks } = review(read());
  assert.deepEqual(
    [blocks[1], blocks[3], blocks[8], blocks[9]].map((b) => b.problems[0].part),
    [1, 0, 0, 0],
  );
  assert.equal(blocks[3].problems[0].found, 'x2 - 5x + 6 = 0');
});

const KNOWN: [name: string, omml: string[], heard: string][] = [
  [
    'fraction with an exponent',
    [frac(sup(r('x'), r('2')) + r('+1'), r('2x'))],
    'the fraction with numerator x squared plus 1 and denominator 2 x',
  ],
  ['square root', [sqrt(sup(r('b'), r('2')) + r('-4ac'))], 'the square root of b squared minus 4 a c'],
  ['cube root', [root(r('x'), r('3'))], 'the cube root of x'],
  ['sum with limits', [nary('∑', r('i=1'), r('n'), sup(r('i'), r('2')))], 'the sum from i equals 1 to n of i squared'],
  ['integral (Word leaves the sign out)', [nary('', r('0'), r('1'), r('x'))], 'the integral from 0 to 1 of x'],
  [
    'matrix',
    [
      paren(
        '[',
        ']',
        matrix([
          [r('1'), r('2')],
          [r('3'), r('4')],
        ]),
      ),
    ],
    'the 2 by 2 matrix Row 1: 1 2 Row 2: 3 4',
  ],
  [
    'system of equations',
    [paren('{', '', lines([r('x+y=5'), r('2x-y=1')]))],
    '2 cases Case 1: x plus y equals 5 Case 2: 2 x minus y equals 1',
  ],
  ['aligned steps: & is not content', [lines([r('2x&=10'), r('x&=5')])], '2 lines Line 1: 2 x equals 10 Line 2: x equals 5'],
  ['absolute value', [paren('|', '|', r('x-3'))], 'the absolute value of x minus 3'],
  ['n choose k', [paren('(', ')', frac(r('n'), r('k'), 'noBar'))], 'n choose k'],
  ['column vector is not "choose"', [paren('(', ')', matrix([[r('3')], [r('4')]]))], 'the 2 by 1 column matrix 3 4'],
  ['number split across two Word runs', [r('12'), plain('.5')], '12.5'],
  ['a point is two numbers', [paren('(', ')', r('3,4'))], 'open paren 3 comma 4 close paren'],
  ['delta, not triangle', [r('a='), frac(r('Δv'), r('Δt'))], 'a equals Delta v over Delta t'],
  [
    'subscript then square',
    [`<m:sSubSup><m:e>${r('x')}</m:e><m:sub>${r('1')}</m:sub><m:sup>${r('2')}</m:sup></m:sSubSup>`],
    'x sub 1 squared',
  ],
  ['function', [func(sub(plain('log'), r('2')), r('8'))], 'the log base 2 of 8'],
  ['vector', [accent('\u20D7', r('v'))], 'v right arrow'],
  ['units as text', [r('9.8'), text(' m/s')], '9.8 m slash s'],
  ['negative exponent', [r('3×'), sup(r('10'), r('-8'))], '3 times 10 to the negative 8 power'],
  ['typed ² inside an equation', [r('x²')], 'x squared'],
  ['a word and a product', [r('area=lw')], 'area equals l w'],
  ['short words teachers write', [r('sinθ='), frac(r('opp'), r('hyp'))], 'sine theta equals opp over hyp'],
  ['words in a fraction', [r('speed='), frac(r('distance'), r('time'))], 'speed equals distance over time'],
  ['a blank before a sign', [r('□+7=10')], 'blank plus 7 equals 10'],
  ['angles', [r('40°+25°=65°')], '40 degrees plus 25 degrees equals 65 degrees'],
  [
    'a sign after a factorial',
    [r('(n+1)!-2+3!-1')],
    'open paren n plus 1 close paren factorial minus 2 plus 3 factorial minus 1',
  ],
  ['percent', [r('50%-10%')], '50 percent minus 10 percent'],
];
test(`${KNOWN.length} equations: Word math -> MathML -> the exact words expected, and the page's gate lets each through`, () => {
  for (const [name, omml, heard] of KNOWN) {
    const eq = equation(...omml);
    assert.equal(sayMath(eq.mathml), heard, name);
    assert.deepEqual(eq.problems, [], name);
    assert.equal(safeMathml(eq.mathml), eq.mathml.replace(/<!--.*?-->/g, ''), name);
  }
  assert.equal(
    equation(...KNOWN[0][1]).mathml,
    '<math xmlns="http://www.w3.org/1998/Math/MathML"><mfrac><mrow><msup><mi>x</mi><mn>2</mn></msup><mo>+</mo><mn>1</mn></mrow><mrow><mn>2</mn><mi>x</mi></mrow></mfrac></math>',
  );
});

// Word 16 file from docxjs (github.com/VolodymyrBaydalka/docxjs, Apache-2.0): tests/render-test/equation
test('a file written by Word 16 itself: nothing unread, nothing unsure', () => {
  const doc = readDocx(new Uint8Array(readFileSync(new URL('fixtures/word16-equations.docx', import.meta.url))), DOMParser);
  assert.deepEqual(
    [doc.lost, (doc.blocks as TextBlock[]).flatMap((b) => b.parts.flatMap((i) => (i.type === 'math' ? i.problems : [])))],
    [[], []],
  );
  const heard = say(doc.blocks[0]);
  for (const part of [
    'the cube root of 7 equals w',
    'the fraction with numerator negative b plus or minus the square root of b squared minus 4 a c and denominator 2 a',
    'the sum over k of n choose k',
    'the 3 by 3 matrix',
  ])
    assert.ok(heard.includes(part), part);
});

test('nothing is dropped quietly: whatever cannot be read is reported', () => {
  assert.deepEqual(equation(r('x+'), `<m:future><m:e>${r('9')}</m:e></m:future>`).problems, ['a part that cannot be read']);
  assert.deepEqual(
    equation(
      `<m:nary><m:naryPr><m:chr m:val="∑"/><m:supHide m:val="1"/></m:naryPr><m:sub>${r('i')}</m:sub><m:sup>${r('9')}</m:sup><m:e>${r('i')}</m:e></m:nary>`,
    ).problems,
    ['a hidden part that has text in it'],
  );
  assert.deepEqual(equation(frac(r('1'), '')).problems, ['an empty box']);
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const doc = read(
    p('<w:r><w:sym w:font="Webdings" w:char="F070"/></w:r>') +
      p('<w:r><w:instrText> EQ \\f(1,2) </w:instrText></w:r>') +
      p(run('Answer: 42', '<w:vanish/>')) +
      p(
        '<w:sdt><w:sdtPr><w:dropDownList><w:listItem w:displayText="mitosis"/><w:listItem w:displayText="meiosis"/></w:dropDownList></w:sdtPr><w:sdtContent>' +
          run('Pick') +
          '</w:sdtContent></w:sdt>',
      ),
    [
      ['rId9', 'header', 'header1.xml'],
      ['rId10', 'chart', 'charts/chart1.xml'],
    ],
    {
      'word/header1.xml': `<w:hdr ${W}><w:p><w:r><w:t>Per</w:t></w:r><w:r><w:t>iod 3</w:t></w:r></w:p></w:hdr>`,
      'word/charts/chart1.xml': '<c xmlns="x"><t>Rain by month</t><v>12</v></c>',
    },
  );
  assert.deepEqual(doc.lost, [
    'an old kind of equation: \\f(1,2)',
    'symbol F070 in font Webdings',
    'drop-down choices: mitosis, meiosis',
    'chart: Rain by month 12',
  ]);
  assert.deepEqual(doc.elsewhere, [
    ['header', 'Period 3'],
    ['hidden text', 'Answer: 42'],
  ]);
  assert.deepEqual(words(doc), ['Pick']);
  assert.deepEqual(
    review(doc).file.map((f) => f.code),
    ['not-read', 'not-read', 'not-read', 'not-read', 'outside-page', 'outside-page'],
  );
});

test('the empty lines under a line are counted, also in a cell and above a list, and a new page is none', () => {
  const item = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>';
  const br = (type = '') => `<w:r><w:br${type && ` w:type="${type}"`}/></w:r>`;
  const under = (...blocks: Block[]) => blocks.map((b) => (b.kind === 'table' ? undefined : b.space));
  const { blocks } = read(
    p('') +
      p(run('What do you know about rivers?')) +
      p('').repeat(4) +
      p(run('Name a river.'), item) +
      p(br() + br()) +
      p(run('Where does it end?'), item) +
      p(br('page')) +
      tbl([cell(p(run('Why?')) + p('') + p(''))]) +
      p(''),
  );
  assert.deepEqual([under(...blocks), under(...(blocks[3] as TableBlock).rows[0][0])], [[4, 3, undefined, undefined], [2]]);
});

test('the worksheet says whether comments and tracked changes are still in the Word copy', () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const comments = (inner: string): Parameters<typeof makeDocx> => [
    p(run('Why?')),
    [['rId9', 'comments', 'comments.xml']],
    { 'word/comments.xml': `<w:comments ${W}>${inner}</w:comments>` },
  ];
  const deleted = '<w:del w:id="1" w:author="A"><w:r><w:delText>three quarters</w:delText></w:r></w:del>';
  assert.deepEqual(read(...comments(`<w:comment w:id="0">${p(run('three quarters'))}</w:comment>`)).keeps, ['comments']);
  assert.deepEqual(read(p(run('Why?') + deleted)).keeps, ['tracked changes']);
  assert.deepEqual(
    read(p(run('Why?')), [['rId9', 'footer', 'footer1.xml']], { 'word/footer1.xml': `<w:ftr ${W}>${p(deleted)}</w:ftr>` }).keeps,
    ['tracked changes'],
  );
  for (const none of [read(...comments('')), read(p(run('Why?')))]) assert.equal('keeps' in none, false);
});

test('what is heard comes in pieces, each with the letters it stands for, and what is lost on the listener is a silent piece', () => {
  const link = (inner: string) => `<w:hyperlink r:id="rId9">${inner}</w:hyperlink>`;
  const doc = readDocx(
    makeDocx(
      p(run('Is ~p true? ') + link(run('Help')) + run(' x = ________ or |y|')) +
        p(image(1, 'Picture 1', 4, 3) + math(frac(r('1'), r('2')))) +
        p(run('Part [B]'), '<w:pStyle w:val="Heading2"/>') +
        tbl(
          [cell(p(run('Day'))), cell(p(run('Rain')))],
          [cell(p(run('~5'))), cell(p(''))],
          [cell(p(run('____'))), cell(p(run('7')))],
        ),
      [['rId9', 'hyperlink', 'https://example.org', 'External']],
    ),
    DOMParser,
  );
  const [line, picture, heading, table] = doc.blocks;
  const silent = { text: '', silent: true };
  assert.deepEqual(hear(line), [
    { text: 'Is', part: 0, from: 0, to: 3 },
    { ...silent, part: 0, from: 3, to: 4 },
    { text: ' p true?', part: 0, from: 4, to: 12 },
    { text: ' link' },
    { text: ' Help', part: 1, from: 0, to: 4 },
    { text: ' x equals', part: 2, from: 0, to: 5 },
    { ...silent, part: 3 },
    { text: ' or', part: 4, from: 0, to: 4 },
    { ...silent, part: 4, from: 4, to: 5 },
    { text: ' y', part: 4, from: 5, to: 6 },
    { ...silent, part: 4, from: 6, to: 7 },
  ]);
  assert.deepEqual(hear(picture), [
    { text: 'graphic', part: 0 },
    { text: ' one half', part: 1 },
  ]);
  assert.deepEqual(hear(heading), [{ text: 'heading level 2,' }, { text: ' Part B', part: 0, from: 0, to: 8 }]); // nothing is lost with these brackets
  // Inside a table every piece has the way to it: row, column and block. An empty cell has no block.
  assert.deepEqual(hear(table).slice(-11), [
    { text: '\nrow 2' },
    { text: ', Day, column 1,' },
    { ...silent, at: [1, 0, 0], part: 0, from: 0, to: 1 },
    { text: ' 5', at: [1, 0, 0], part: 0, from: 1, to: 2 },
    { text: ', Rain, column 2,' },
    { text: ' blank', at: [1, 1] },
    { text: '\nrow 3' },
    { text: ', Day, column 1,' },
    { ...silent, at: [2, 0, 0], part: 0 },
    { text: ', Rain, column 2,' },
    { text: ' 7', at: [2, 1, 0], part: 0, from: 0, to: 1 },
  ]);
  // On the student page the boxes stand where the blanks were.
  const boxes = boxesOf(doc.blocks);
  assert.deepEqual(
    hear(line, { boxes }).filter(({ box }) => box),
    [{ text: ' Blank, after Help x equals, edit', part: 3, box: { name: 'Blank, after Help x =', rows: 0 } }],
  );
  assert.deepEqual(
    hear(table, { boxes })
      .filter(({ box }) => box)
      .map(({ at }) => at),
    [
      [1, 1],
      [2, 0, 0],
    ],
  );
  for (const sheet of [doc, read()])
    for (const block of sheet.blocks)
      for (const hearing of [{}, { boxes: boxesOf(sheet.blocks) }])
        assert.equal(
          hear(block, hearing)
            .map(({ text }) => text)
            .join(''),
          say(block, hearing),
        );
});

test('blanks: silent at NVDA defaults, counted at "most", a labelled box once fixed', () => {
  const [block] = read(p(run('x = ________'))).blocks;
  assert.equal(say(block), 'x equals');
  assert.equal(say(block, { level: MOST }), 'x equals 8 line');
  assert.deepEqual(onPage([block]), ['x equals Blank, after x equals, edit']);
});

test('every way teachers make a blank is one blank, and look-alikes are none', () => {
  const tabs = (leader: string, ...at: number[]) =>
    `<w:tabs>${at.map((pos) => `<w:tab w:val="left" w:leader="${leader}" w:pos="${pos}"/>`).join('')}</w:tabs>`;
  const count = (body: string) => partsOf(body).filter((i) => i.type === 'blank').length;
  const one: [name: string, body: string, heard?: string][] = [
    ['underlined tabs', p(run('Speed: ') + run('\t\t', UNDERLINE))],
    ['underlined with its label', p(run('Speed:      ', UNDERLINE))],
    ['underlined spaces around underscores', p(run('Speed: ') + run('    ____    ', UNDERLINE))],
    ['spaced underscores', p(run('Speed: _ _ _ _'))],
    ['dots', p(run('Speed: ..........'))],
    ['ellipsis characters', p(run('Speed: …………'))],
    ['spaced dots', p(run('Speed: . . . . . . . .')), 'Speed: dot dot dot dot dot dot dot dot'],
    ['spaced dashes', p(run('Speed: – – – – –'))],
    ['two underscores alone', p(run('Speed: __ m')), 'Speed: m'],
    ['split over runs', p(run('Speed: __') + run('__', '<w:b/>') + run('_____ m')), 'Speed: m'],
    ['dotted tab', p(run('Speed:\t'), tabs('dot', 9000))],
    ['underscore tab, then a unit', p(run('Speed:\t m'), tabs('underscore', 5000)), 'Speed: m'],
    [
      'second stop has the leader',
      p(
        run('a)\tSpeed:\t'),
        '<w:tabs><w:tab w:val="left" w:pos="400"/><w:tab w:val="right" w:leader="dot" w:pos="9000"/></w:tabs>',
      ),
      'a) Speed:',
    ],
    [
      'Word placeholder',
      p(
        `${run('Speed: ')}<w:sdt><w:sdtPr><w:showingPlcHdr/></w:sdtPr><w:sdtContent>${run('Click or tap here to enter text.')}</w:sdtContent></w:sdt>`,
      ),
      'Speed: Click or tap here to enter text.',
    ],
    [
      'old form field',
      p(`${run('Speed: ')}<w:r><w:fldChar w:fldCharType="begin"><w:ffData><w:textInput/></w:ffData></w:fldChar></w:r>`),
    ],
  ];
  for (const [name, body, heard = 'Speed:'] of one) {
    assert.equal(count(body), 1, name);
    const sounds = hear(read(body).blocks[0]);
    assert.deepEqual(
      [sounds.map(({ text }) => text).join(''), sounds.some(({ silent }) => silent)],
      [heard, !/dot|text/.test(heard)],
      name,
    );
  }
  assert.equal(count(p(run('The ____ ____ sat'))), 2);
  assert.equal(count(p(run('Name\tDate\t'), tabs('underscore', 4000, 9000))), 2);
  for (const [name, body] of [
    ['snake_case', p(run('Call my_function in Python'))],
    ['dunder', p(run('Write __init__ first'))],
    ['a pause...', p(run('Wait... what....'))],
    ['a longer pause', p(run('He said . . . . and left.'))],
    ['contents line', p(run('Chapter one\t12'), tabs('dot', 9000))],
    ['underlined words', p(run('the big cat', UNDERLINE))],
    ['plain tab', p(run('A. 3\tB. 4'))],
  ])
    assert.equal(count(body), 0, name);
});

test('a gap of one underscore, the dots of Word and "( )" in front of a line are blanks, and dots before a price or a page are none', () => {
  const cut = (body: string) =>
    partsOf(body)
      .map((part) => (part.type === 'text' ? part.text : `‹${part.type}›`))
      .join('');
  const typed = (line: string) => cut(p(run(line)));
  for (const [line, shown] of [
    ['5 + _ = 12', '5 + ‹blank› = 12'],
    ['20, _, 40, _, 60', '20, ‹blank›, 40, ‹blank›, 60'],
    ['_ + 3 = 9', '‹blank› + 3 = 9'],
    ['12 - _ = 4', '12 - ‹blank› = 4'],
    ['1/_ = 2/4', '1/‹blank› = 2/4'],
    ['b _ _ k', 'b ‹blank› k'],
    ['Tom is …… than me. (tall)', 'Tom is ‹blank› than me. (tall)'],
    ['The capital of France is …….', 'The capital of France is ‹blank›'],
    ['( ) The sun is a star.', '‹blank› The sun is a star.'],
    ['1. ( ) The sun is a star.', '1. ‹blank› The sun is a star.'],
    ['5 + ( ) = 12', '5 + ‹blank› = 12'],
    ['5 ◯ 7     3 cm ○ 9 cm', '5 ‹blank› 7     3 cm ‹blank› 9 cm'],
    ['5 + ...... = 12', '5 + ‹blank› = 12'],
    ['5 ...... 7', '5 ‹blank› 7'],
    ['Date ...... 2026', 'Date ‹blank› 2026'],
    ['Tom has ...... 12 apples', 'Tom has ‹blank› 12 apples'],
  ])
    assert.equal(typed(line), shown);
  for (const line of [
    'c_t',
    'a_n = 3n + 1',
    'Names may hold "_" too.',
    'He left….',
    'Well … I know.',
    '( ) True ( ) False',
    'Put T or F in each ( ).',
    'f( )',
    '○ 5 ○ 7',
    '1 ○ 2 ○ 3',
    '4 ○ 5 ○',
    'Find (f ○ g)(2).',
    'Hamburger ....... $4.50',
    'Tea ...... 1.50     Milk ...... 1.25',
    'What is a cell? ........ 4',
    'Chapter 1 ............ 12',
  ])
    assert.equal(typed(line), line);
  const dotted = '<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9000"/></w:tabs>';
  assert.deepEqual(
    [cut(p(run('Hamburger\t$4.50'), dotted)), cut(p(run('Date\t2026'), dotted))],
    ['Hamburger\t$4.50', 'Date‹blank›2026'],
  );
});

test('signs that are left out without a word: found, with the line in words, and left alone where they do no work', () => {
  const lost = (line: string) => review(read(p(run(line)))).blocks[0].problems.filter(({ code }) => code === 'sign');
  const lines: [line: string, signs: string, ...ready: string[]][] = [
    ['Is ~p true?', '~', 'Is not p true?', 'Is is similar to p true?'],
    ['p → ~(q ∨ r)', '~', 'p → not (q ∨ r)', 'p → is similar to (q ∨ r)'],
    [
      'Triangle ABC ~ triangle DEF. Explain what this means.',
      '~',
      'Triangle ABC is similar to triangle DEF. Explain what this means.',
      'Triangle ABC not triangle DEF. Explain what this means.',
    ],
    ["△ABC~△A'B'C'", "~ '", '△ABC is similar to △A prime B prime C prime', '△ABC not △A prime B prime C prime'],
    ['It is ~5 km away.', '~', 'It is about 5 km away.'],
    ['Write [2, 5) as an inequality.', '[ )', 'Write left bracket 2, 5 right parenthesis as an inequality.'],
    ['(-∞, 4]', '( - ]', 'left parenthesis −∞, 4 right bracket'],
    ['4 · 3 =', '·', '4 times 3 ='],
    ['What is (-2)·(-3)?', '·', 'What is (-2) times (-3)?'],
    ['Is {2} a subset of {1, 2, 3}?', '{ }', 'Is the set 2 a subset of the set 1, 2, 3?'],
    ['A = {x | x > 3}', '{ | }', 'A = the set of x such that x > 3'],
    ['P(A|B) = 0.5', '|', 'P(A given B) = 0.5'],
    ['5! =', '!', '5 factorial ='],
    ['Write 5! as a product.', '!', 'Write 5 factorial as a product.'],
    ['Evaluate 6!/4!', '!', 'Evaluate 6 factorial /4 factorial'],
    ["Find f'(2).", "'", 'Find f prime (2).'],
    ["Where is the point A'?", "'", 'Where is the point A prime?'],
    ['Is y’’ = 4?', '’', 'Is y double prime = 4?'],
    [`He is 6' 2" tall.`, `' "`, 'He is 6 feet 2 inches tall.', 'He is 6 minutes 2 seconds tall.'],
    ['A 12” ruler', '”', 'A 12 inches ruler', 'A 12 seconds ruler'],
    ["The angle is 35°20'.", "'", 'The angle is 35°20 minutes.', 'The angle is 35°20 feet.'],
    ["From the 5' end to the 3' end", "'", 'From the 5 prime end to the 3 prime end', 'From the 5 feet end to the 3 feet end'],
    ['∆ABC has a 90˚ angle.', '∆ ˚', 'triangle ABC has a 90 degrees angle.', 'change in ABC has a 90 degrees angle.'],
    ['Find ∆x.', '∆', 'Find change in x.', 'Find triangle x.'],
    ['What is A \\ B?', '\\', 'What is A without B?'],
    ['If AB || CD, find x.', '|', 'If AB parallel to CD, find x.'],
    ['Is line m || line n?', '|', 'Is line m parallel to line n?'],
    ['N₂ + 3H₂ ⇌ 2NH₃', '⇌', 'N₂ + 3H₂ is in equilibrium with 2NH₃'],
    ['Draw ⊙O in ▱ABCD.', '⊙ ▱', 'Draw circle O in parallelogram ABCD.'],
    ['If x != 0, find y.', '!', 'If x not equal to 0, find y.'],
    ['ABC ~= DEF', '~', 'ABC congruent to DEF', 'ABC about equal to DEF'],
    ['x = 3 +/- 2', '-', 'x = 3 plus or minus 2'],
    ['2H₂ + O₂ -> 2H₂O', '-', '2H₂ + O₂ right arrow 2H₂O'],
    ['Rain --> river <-> sea', '-', 'Rain right arrow river left right arrow sea'],
    ['x <- 3', '-', 'x left arrow 3', 'x less than minus 3'],
    ['x ↦ 2x', '↦', 'x maps to 2x'],
  ];
  for (const [line, signs, ...ready] of lines) {
    const [spot, ...more] = lost(line);
    assert.deepEqual([more.length, spot?.ready!.map((one) => one.line)], [0, ready], line);
    assert.match(
      spot.why,
      new RegExp(
        `The signs? ${signs
          .split(' ')
          .map((sign) => `\\${sign}`)
          .join('(?:,| and) ')} (?:is|are) not said\\.$`,
      ),
      line,
    );
    for (const text of ready)
      assert.deepEqual(
        review(applyFix(read(p(run(line))), [0], { kind: 'reword', part: spot.part!, text })).blocks[0].problems,
        [],
        text,
      );
  }
  assert.equal(
    lost('Triangle ABC ~ triangle DEF. Explain what this means.')[0].why,
    'The student hears "Triangle ABC triangle DEF." The sign ~ is not said.',
  );
  assert.equal(
    lost(`Use what you know about lines and angles to show why it is true that ABC ~ DEF and say so.`)[0].why,
    'The student hears "... it is true that ABC DEF and say so." The sign ~ is not said.',
  );
  assert.equal(lost('Water boils at 100 ℃.')[0].why, 'The student hears "Water boils at 100." The sign ℃ is not said.');
  assert.equal(lost('Rain -> river')[0].why, 'The student hears "Rain greater river". The sign - is not said.');
  assert.deepEqual(
    lost('Is ~p true?')[0].ready!.map((one) => one.means),
    ['not', 'is similar to'],
  );
  // A blank cuts the line into words that are replaced one at a time, and what stands beside it still counts.
  const both = lost('4 · ____ = 12 and {1, 2} has ____ parts');
  assert.deepEqual(
    both.map(({ part, ready }) => [part, ready![0].line]),
    [
      [0, '4 times '],
      [2, ' = 12 and the set 1, 2 has '],
    ],
  );
  for (const line of [
    'Name | Date | Period',
    'Ana || May 3',
    'Group A || Group B',
    'x = +/-3',
    '3 < 5 and 5 > 2',
    '1 --- 2 --- 3',
    '--> Start here',
    '<-- Start here',
    '|Element|Symbol|',
    'a) 12|b) 14',
    'my_function',
    'Unit 3 ~ Motion',
    '~ Good luck! ~',
    '~ 3 ~',
    'WARM UP ~ DAY 3',
    'See school.edu/~smith.',
    '[3 points]',
    '[3]',
    '[+2]',
    'Part [B]',
    'She said it [sic].',
    '[p. 5-7]',
    'Pick one [A-D].',
    'Quiz 3 · 20 points',
    'Monday · 8:00',
    '8:00 · 9:30',
    '5 N·m',
    '3 · x = 12',
    'Name · Date',
    '{your name}',
    '\\frac{1}{2}',
    'Mr. K · 2026',
    'Room B · 3 pm',
    'Water freezes at 0 °C · 32 °F',
    'As shown in [1, 2], cells divide.',
    'Love, ~K',
    'Room 5^',
    'I am 5!',
    '2 + 3 = 5!',
    "Straight A's",
    "the 1990's",
    "the '90s",
    "Say 'Room 5'.",
    'Say "Room 5".',
    "rock 'n' roll",
    "the students' books",
    'C:\\Users',
  ])
    assert.deepEqual([lost(line), hear(read(p(run(line))).blocks[0]).filter((sound) => sound.silent)], [[], []], line);
});

/** What the dashes and brackets of a line are: "sure" for a minus, an equation, or the meanings the teacher picks from. */
const unsaid = (line: string) =>
  review(read(p(run(line)))).blocks[0].problems.flatMap(({ code, found, ready }) =>
    code === 'minus'
      ? 'sure'
      : code === 'typed-math'
        ? found!
        : code === 'sign'
          ? ready!.map(({ means }) => means).join(' or ')
          : [],
  );
const silent = (line: string) =>
  hear(read(p(run(line))).blocks[0]).filter((sound) => sound.silent && sound.from !== undefined).length;

test('a dash that is not said: a minus for certain, a question where it may be something else, and nothing where nobody misses it', () => {
  for (const line of [
    '1. 9 - 4 = ____',
    '12 – 5 = ____',
    '5 — 3 = ____',
    '9-4 = ____',
    '3 - 5 = ____',
    'Solve 2x - 1 = 9',
    '7 - ____ = 3',
    '____ - 2 = 6',
    'x – 3 > 2',
    '–5 + 3 = ____',
    '-x + 3 = 5',
    'x = - 5',
    'y = 3x - 2',
    '$5.00 - $2.50 = ____',
    '90% - 10% = ____',
    '8 tens - 5 tens = ____ tens',
    '1/2 - 1/4 = ____',
    '¾ - ½ = ____',
    'What is 9 - 4?',
    '9 - 4 ____',
    'Subtract: 45 - 17',
    'Factor x - 3.',
    'b) 7y - y',
    '8 - 3 = ?',
    '8 - △ = 3',
    '🍎 - 3 = 4',
    '12 – 🍌 = 7',
    '8 ft 3 in. - 5 ft 9 in. = ____',
    '50¢ - 20¢ = ____',
    '88 - 29 ≈ ____',
    'x⁴ - 1 = 0',
    'x squared - 9 = 0',
    '"8 - 3 = 5"',
    'Maya says "8 - 3 = 4." Is she right?',
    '∠A - 30 = 60',
  ])
    assert.deepEqual([unsaid(line), silent(line)], [['sure'], 1], line);
  assert.deepEqual(
    [unsaid('a) 8 - 3 = ____ b) 10 - 3 - 2 = ____'), unsaid('5! - 3 = ____'), unsaid('8 - ▲ = 3')],
    [
      ['sure', 'sure', 'sure'],
      ['sure', 'factorial'],
      ['sure', 'black triangle'],
    ],
  );
  // Two sums on one line, with nothing but room behind each "=", and what the student hears of each.
  for (const line of ['1. 8 - 3 =\t2. 15 - 7 =', '8 - 3 =    15 - 7 =', 'a) 8 - 3 =    b) 15 - 7 ='])
    assert.deepEqual(unsaid(line), ['sure', 'sure'], line);
  assert.deepEqual(
    problems(read(p(run('1. 8 - 3 = ____    2. 15 - 7 = ____'))).blocks[0]).flatMap(({ code, why }) =>
      code === 'minus' ? [why] : [],
    ),
    ['The student hears "8 3 equals". The sign - is not said.', 'The student hears "15 7 equals". The sign - is not said.'],
  );
  for (const [line, means] of [
    ['Maya has 12 – 5 apples.', 'minus or to'],
    ['Read pages 5 - 7.', 'to or minus'],
    ['Read pages 5–7.', 'to or minus'],
    ['It grew 3 in. - 5 in. in May.', 'to or minus'],
    ['A = 90 – 100', 'to or minus'],
    ['3 - 5 = 2 points', 'to or minus'],
    ['Do parts a-d.', 'to or minus'],
    ['Do parts A-D.', 'to or minus'],
    ['It was –5 degrees.', 'minus'],
    ['What is -x?', 'minus'],
    ['52 - 19', 'minus or to'],
    ['5a - 5c', 'minus or to'],
    ['- 5 + 3 = ____', 'minus'],
    ['C-14 = ____', 'minus'], // a score, parts of a question, a line with a bullet, and carbon
  ])
    assert.deepEqual([unsaid(line), silent(line)], [[means], 1], line);
  for (const line of [
    '-5 + 3 = ____',
    '8 -3 = ____',
    'Read pages 5-7.', // a voice says "minus" or "dash" there
    'World War I (1914–1918)',
    '1861–65',
    '8:00–9:30',
    '9 am – 5 pm',
    'the 1990s - 2000s',
    'Call 555-1234',
    'Call 555–1234',
    '(555) 555 - 1234',
    '12-5-26',
    'Lesson 4–1',
    'Lesson 4 - 1',
    'Part A – 5 points',
    'Question 3 – 5 points',
    'Exam 2 - 40 points',
    '- 2 -',
    '1 – 2 – 3 – 4',
    'a self-made T-shirt',
    'the x-axis',
    'the x–y plane',
    'a 3-d shape',
    'the A-B honor roll',
    'Grades K-12',
    'vitamin B-12',
    'add -s or -es',
    'A–T pairs',
    'H - hydrogen',
    '- 5 apples',
    '-a pencil',
    '- Mr. Smith',
    '1 - Name three rivers.',
    'Step 2 - look at x',
    'Room 12 – 2nd floor',
    '555-____',
    '____ - ____',
  ])
    assert.deepEqual([unsaid(line), silent(line)], [[], 0], line);
  const why = (line: string) => review(read(p(run(line)))).blocks[0].problems[0].why;
  assert.equal(why('8 - 3 ='), 'The student hears "8 3 equals". The sign - is not said.');
  assert.equal(why('Read pages 5 – 7. Then stop.'), 'The student hears "Read pages 5 7." The sign - is not said.');
  assert.equal(
    why('It is 9 ft. long. It grew 3 in. - 5 in. in May.'),
    'The student hears "It grew 3 in. 5 in. in May." The sign - is not said.',
  );
});

test('the ready words leave a dash alone that may stand after the number of the question', () => {
  const [{ ready }] = review(read(p(run('4 - 3 · 2 = ____')) + p(run('5 - 4 · 2 = ____')))).blocks[0].problems.filter(
    ({ code }) => code === 'sign',
  );
  assert.equal(ready![0].line.trim(), '4 - 3 times 2 =');
});

test('brackets without which the words say another sum: the line gets its equation, or words where a blank is in the way', () => {
  for (const [line, ...math] of [
    ['2. 2 × (4 + 3) = ____', '2 × (4 + 3) ='],
    ['14 - (3 + 2) = ____', '14 - (3 + 2) ='],
    ['(8 - 3) × 2 = ____', '(8 - 3) × 2 ='],
    ['24 ÷ (4 × 2) = ____', '24 ÷ (4 × 2) ='],
    ['2 x (4 + 3) = ____', '2 x (4 + 3) ='],
    ['(-2)(-3) = ____', '(-2)(-3) ='],
    ['5(3) = ____', '5(3) ='],
    ['Expand 3(x + 2).', '3(x + 2)'],
    ['Solve 4(x - 1) = 12.', '4(x - 1) = 12'],
    ['(4 + 3)/7 = ____', '(4 + 3)/7 ='],
    ['Find f(-3).', 'f(-3)'],
    ['5 × (10 + 3) = (5 × ____) + (5 × 3)', '5 × (10 + 3) ='],
    ['2 × [3 + (4 - 1)] = ____', '2 × [3 + (4 - 1)] ='],
    ['3 × (4 + (6 – 2)) = ____', '3 × (4 + (6 – 2)) ='],
    ['[(5 + 3) × 2] – 4 = ____', '[(5 + 3) × 2] – 4 ='],
    ['1. {[6 × 3] – 4} ÷ 7 = ____', '{[6 × 3] – 4} ÷ 7 ='],
    ['Solve 2[x + 3] = 10.', '2[x + 3] = 10'],
    ['3 × (____ + 2) = 15', 'left parenthesis', 'right parenthesis'],
    ['3 × [4 + ____] = 30', 'left bracket', 'right bracket'],
  ])
    assert.deepEqual([unsaid(line), silent(line) > 1], [math, true], line);
  for (const line of [
    '(4 + 3) = ____',
    '[4 + 3] = ____',
    '(a) (3 + 4) = 7',
    '(5 × 3) + (5 × 2) = ____',
    '{5 × 3} + 2 = ____',
    'f(x) = 3',
    'The point is (2, 3).',
    'P(3, 4)',
    'v(m/s)',
    'A (page 4)',
    'Problem 2(a)',
    '(3 + 2 points)',
    'Name(s)',
    'See Smith 12(3), 45-50.',
    'CO2(g) + H2O(l)',
  ])
    assert.deepEqual([unsaid(line), silent(line)], [[], 0], line);
  assert.equal(
    review(read(p(run('2 × (4 + 3) =')))).blocks[0].problems[0].why,
    'The student hears "2 times 4 plus 3 equals", because this math is typed as plain text and its brackets are silent.',
  );
});

test('shapes to count or to work with: each row in words, and left alone where they are only to look at or to tick', () => {
  for (const [line, first, second] of [
    ['How many dots are there? ● ● ● ● ●', 'How many dots are there? 5 dots', 'How many dots are there? dot dot dot dot dot'],
    ['Compare. ●●● and ○○', 'Compare. 3 dots and 2 circles', 'Compare. dot dot dot and circle circle'],
    ['●●● + ●● =', '3 dots + 2 dots =', 'dot dot dot + dot dot ='],
    ['★ + 5 = 12', 'star + 5 = 12'],
    ['Each ★ = 5 books', 'Each star = 5 books'],
    ['What comes next? ○ ● ○ ●', 'What comes next? circle dot circle dot'],
    ['What comes next? ▲ △ ▲ △', 'What comes next? black triangle △ black triangle △'],
    ['Which comes next? ● ●● ●●●', 'Which comes next? 1 dot, 2 dots, 3 dots', 'Which comes next? dot, dot dot, dot dot dot'],
    ['How many dots? ●●', 'How many dots? 2 dots', 'How many dots? dot dot'],
    ['Add: ●● | ●●●', 'Add: 2 dots | 3 dots', 'Add: dot dot | dot dot dot'],
    ['● How many dots? ● ● ●', '● How many dots? 3 dots', '● How many dots? dot dot dot'],
    ['Red: |||| |', 'Red: 4 tally marks, 1 tally mark', 'Red: tally mark tally mark tally mark tally mark, tally mark'],
  ]) {
    const [spot, ...more] = review(read(p(run(line)))).blocks[0].problems;
    assert.deepEqual(
      [spot?.code, spot?.ready!.map((one) => one.line), more],
      ['sign', second ? [first, second] : [first], []],
      line,
    );
    assert.deepEqual(
      review(applyFix(read(p(run(line))), [0], { kind: 'reword', part: 0, text: first })).blocks[0].problems,
      [],
      first,
    );
  }
  // A row with no words beside it counts when the words next to its line say so.
  const ready = (body: string) =>
    review(read(body)).blocks.map(({ problems }) =>
      problems.flatMap(({ code, ready }) => (code === 'sign' ? ready![0].line : [])),
    );
  assert.deepEqual(
    ready(
      [
        'Count the stars.',
        '1. ★★★★ ____',
        '2. ★★ ____ stars',
        'Name a river.',
        '★ ★ ★',
        'Write about it.',
        '○○○',
        'How many circles?',
      ]
        .map((line) => p(run(line)))
        .join(''),
    ),
    [[], ['1. 4 stars '], ['2. 2 stars '], [], [], [], ['3 circles'], []],
  );
  const table = (...texts: string[]) => tbl(texts.map((text) => cell(p(run(text)))));
  assert.deepEqual(
    ready(
      p(run('Count and write the number.')) +
        table('●●●', '____', '●', '● ____') +
        p(run('Rate your work.')) +
        table('Reading', '★★★'),
    ),
    [[], ['3 dots', 'dot'], [], []],
  );
  assert.deepEqual(ready(table('Color', '|||| ||', '||', '|') + table('I can add fractions', '○', '○')), [
    ['4 tally marks, 2 tally marks', '2 tally marks', 'tally mark'],
    [],
  ]);
  for (const line of [
    '★★★ Bonus ★★★',
    'Difficulty: ★★★☆☆',
    '★ ★ ★',
    '○ True ○ False',
    'How many legs? ○ 6 ○ 8',
    'How many? 3 | 4 | 5',
    '| Number | | |',
    'Total: 5 |',
    '● How many cells are there?',
    'Did you count them all? ○',
    '★ Challenge: 3 + 4 = 7',
    '5 ○ 7',
  ])
    assert.deepEqual(ready(p(run(line))), [[]], line);
  assert.equal(
    review(read(p(run('Count.')) + p(run('●●●')))).blocks[1].problems[0].why,
    'The student hears nothing here. The sign ● is not said.',
  );
});

test('the signs of a school worksheet are heard by the names NVDA has for them', () => {
  for (const [line, heard] of [
    ['In △ABC, AB ⊥ BC and m∠A = 40°.', 'In triangle ABC, AB perpendicular to BC and m angle A equals 40 degrees.'],
    ['Shade ⅔ of 1¼ bars.', 'Shade two thirds of 1 one quarter bars.'],
    ['5 × 10⁴ and H₂O', '5 times 10 superscript 4 and H subscript 2 O'],
    ['A ∩ B = {3}', 'A intersection B equals 3'],
    ['4 · 3', '4 3'],
    ['3.5 + .5 = 4.', '3.5 plus .5 equals 4.'],
    ['It is 4 .', 'It is 4 dot'],
    ['See p.5 of school.edu by 9 a.m. on 3.5.', 'See p dot 5 of school dot edu by 9 a dot m. on 3.5.'],
  ])
    assert.equal(words(read(p(run(line))))[0], heard);
});

test('typed math: flagged, the exact words to replace are found, and the dash is still heard', () => {
  const body = p(run('Solve x') + run('2', SUP) + run(' - 5x = 0.'));
  assert.equal(say(read(body).blocks[0]), 'Solve x2 - 5x equals 0.');
  assert.deepEqual(codes(body), ['typed-math']);
  const all = (body: string) => review(read(body)).blocks[0].problems.flatMap((q) => (q.code === 'typed-math' ? [q.found] : []));
  const found = (body: string) => all(body)[0];
  assert.equal(found(body), 'x2 - 5x = 0');
  assert.equal(found(p(run('Find the value of 3x^2 + 2 when x is 4.'))), '3x^2 + 2');
  assert.equal(found(p(run('What is sqrt(16)?'))), 'sqrt(16)');
  assert.equal(found(p(run('What is x^2 + 4?'))), 'x^2 + 4');
  // Word makes a long dash of the minus sign. A letter in front of a part is no math, and a dash between two sentences is no
  // minus.
  for (const [line, ...math] of [
    ['Solve x^2 – 5x = 0.', 'x^2 – 5x = 0'],
    ['Is 2^3 · 2^4 = 2^7?', '2^3 · 2^4 = 2^7'],
    ['a) x^2 + 1 b) (x + 3)^2 c) 7', 'x^2 + 1', '(x + 3)^2'],
    ['Step 2 - x^2 + 1', 'x^2 + 1'],
    ['Find 10 - x^2.', '10 - x^2'],
    ['Solve x^2 = 4 - see page 5', 'x^2 = 4'],
    ['Area = 6s^2 = ____ cm^2', '6s^2 =', 'cm^2'],
  ])
    assert.deepEqual(all(p(run(line))), math, line);
  assert.equal(found(p(run('2. |-5| = ____'))), '|-5| =');
  assert.equal(found(p(run('Solve 2|x - 1| < 5.'))), '2|x - 1| < 5');
  assert.equal(found(p(run('Solve ||x - 3| - 5| = 2.'))), '||x - 3| - 5| = 2');
  assert.equal(found(p(run('Simplify √(16 + 9).'))), '√(16 + 9)');
  for (const bars of ['Name | Date | Period', '|Element|Symbol|', 'Yes|No', '|a|b|c|', 'p(x|y)'])
    assert.equal(found(p(run(bars))), undefined, bars);
  assert.match(
    review(read(p(run('|-5| = ____')))).blocks[0].problems.find((q) => q.code === 'typed-math')!.why,
    /hears "minus 5 equals", .* its bars are silent/,
  );
  assert.equal(found(p(run('It is a 5 m') + run('2', SUP) + run(' room.'))), '5 m2');
  for (const fine of [
    run('Due Friday the 9') + run('th', SUP),
    run('The Ca') + run('2+', SUP) + run(' ion'),
    run('as Smith said') + run('4', SUP),
    run('le 1') + run('er', SUP) + run(' mai'),
  ])
    assert.equal(found(p(fine)), undefined);
});

test('colour and position: some instructions are flagged, ordinary physics is not', () => {
  const flagged = [
    'Use the red line to find the slope.',
    'Find the area of the shaded region.',
    'The points shown in blue are data.',
    'Look at the figure on the right.',
    'Use the left-hand diagram.',
    'Read the graph at the top of the page.',
    'Find the words in red and write what they mean.',
    'Which country is shaded in green?',
    'Then colour the nucleus blue.',
    'Read the sentence highlighted in yellow.',
    'What does the red one show?',
    'Look at the green triangle.',
    'Color the even numbers red.',
    'Use the diagram opposite.',
    'Read the box on the right.',
    'Use the table overleaf.',
    'Look at the triangle to the right.',
    'The ramp shown to the right is 5 m tall.',
    'Use the word bank at right.',
    'Use the word bank in the box at the top of the page.',
    'Refer to the diagram at the right.',
    'Look at the circuit on the left. Which bulb is brightest?',
    'Match the words on the left with their meanings.',
    'Look at the top left corner. What is there?',
    'What does the arrow point to?',
    'Use the dashed line to find the y-intercept.',
    'What is the angle marked with an arc?',
    'Name the part labeled with an arrow.',
    'Count the shaded boxes.',
    'Look at the maroon triangle.',
  ];
  const fine = [
    'A red ball is thrown upward at 12 m/s.',
    'A force of 5 N acts to the right.',
    'Find the missing side of the right triangle.',
    'What is on the right side of the equation?',
    'Is the green car faster than the blue car?',
    'The ball starts at the top of the ramp.',
    'Show your work in the box below.',
    'Iron is found in red blood cells.',
    'Which parts in green plants make food?',
    'What color is the sky?',
    'A bag holds red ones and blue ones.',
    'Push the box to the right.',
    'Write your name at the top of the page.',
    'Sign on the dotted line.',
    'A cart moves to the right at 3 m/s.',
    'Is the answer right or wrong?',
    'What does the graph show?',
  ];
  for (const s of flagged) assert.equal(codes(p(run(s))).length, 1, s);
  for (const s of fine) assert.deepEqual(codes(p(run(s))), [], s);
  const [colour] = review(read(p(run('Now use the ', '<w:i/>') + run('red', '<w:b/>') + run(' line here.')))).blocks[0].problems;
  assert.deepEqual([colour.part, colour.found], [1, 'red line']);
  // Whoever can see looks for the picture as well, and there is none.
  const above = p(run('Look at the picture above.'));
  assert.deepEqual(
    [
      codes(above),
      codes(p(run('Which clock shows 3:15?'))),
      codes(p(image(1, 'Photo', 4, 3, 'A man at work')) + above),
      codes(tbl([cell(p(run('3:15')))]) + p(run('See the table above.'))),
    ],
    [['needs-position'], ['needs-position'], [], []],
  );
});

test('a table is no map: a missing picture is also found in a file that has a table', () => {
  const rows = (...cells: string[][]) => tbl(...cells.map((row) => row.map((inner) => cell(p(inner && run(inner))))));
  const terms = rows(['Colony', 'A place ruled from far away']);
  const gone = (...file: Parameters<typeof read>) =>
    review(read(...file)).blocks.flatMap((b) =>
      b.problems.flatMap(({ code, found, why }) => (code === 'needs-position' ? [`${found}: ${/no picture.*/.exec(why)}`] : [])),
    );
  for (const [line, found] of [
    ['Use the graph below to fill in the table.', 'graph below'],
    ['Use the bar graph below.', 'bar graph below'],
    ['Look at the weather map shown above.', 'weather map shown above'],
    ['Study the photograph above.', 'photograph above'],
    ['Name each figure below.', 'figure below'],
    ['Find the missing angle in the triangle below.', 'triangle below'],
    ['Make a copy of the map below.', 'map below'],
    ['Draw an arrow on the map below.', 'map below'],
    ['Make a prediction using the graph below.', 'graph below'],
    ['Put each picture below in order.', 'picture below'],
    ['Is the graph below a function?', 'graph below'],
    ['Are the maps below the same?', 'maps below'],
    ['In the picture below the boy is running.', 'picture below'],
    ['Use the following map to answer questions 1-3.', 'following map'],
    ['The graph of f is shown below.', 'graph of f is shown below'],
    ['Use the map of the Louisiana Purchase below.', 'map of the Louisiana Purchase below'],
    ['In the above picture, who is the king?', 'above picture'],
    ['Use Figure 1 below.', 'Figure 1 below'],
    ['Below is a diagram of the heart.', 'Below is a diagram'],
    ['Which picture shows a solid?', 'Which picture shows'],
  ]) {
    assert.deepEqual(gone(p(run(line)) + terms), [`${found}: no picture or drawing.`], line);
    assert.match(gone(p(run(line))).join(), /^[^:]+: no picture, drawing, or table\.$/, line);
  }
  assert.deepEqual(gone(p(run('Use the chart above and the map below.')) + terms), ['map below: no picture or drawing.']);
  // The student makes the picture, or something else is below.
  for (const line of [
    'Draw a picture of your rock below.',
    'Draw and label your own map below.',
    'Draw the Bohr diagram of carbon below.',
    'Draw the following picture: a cat on a mat.',
    'Describe the picture of your family below.',
    'Label the diagram of the heart with the words below.',
    'Describe the graph of the function below.',
    'Find the figure of speech in each sentence below.',
    'Is the graph above or below the x-axis?',
    'Marcus looked at the clock above his desk.',
    'A map is a picture of a place from above.',
    'Use the table of contents below.',
    'Choose one of the historical figures below.',
  ])
    assert.deepEqual([...gone(p(run(line))), ...gone(p(run(line)) + terms)], [], line);
  // A table can be a chart, or one of these maps and diagrams to fill in.
  for (const line of [
    'See the table below.',
    'Use the chart below.',
    'Use the number line below.',
    'Fill in the story map below.',
    'Use the tape diagram below.',
    'Complete the diagram below.',
    'Complete the above diagram.',
    'Use the picture graph below.',
    'Use the figures below to find the total.',
    'Which graph shows change over time?',
  ]) {
    assert.deepEqual(gone(p(run(line)) + terms), [], line);
    assert.match(gone(p(run(line))).join(), /no picture, drawing, or table/, line);
  }

  const map = p(run('6. Look at the map above. Which colony is largest?'));
  const empty = (n: number) => Array<string>(n).fill('');
  for (const body of [
    terms + map,
    tbl([cell(p(run('Colony')) + map)]), // some worksheets are one big table
    rows(['']) + map, // a box to write in
    rows(['1.', ''], ['2.', ''], ['3.', '']) + map,
    rows(['1. ____', '2. ____', '3. ____']) + map,
    rows(['x', '-1', '0', '1', '2'], ['y', ...empty(4)]) + map,
    rows(['Date', 'Book', 'Pages', 'Time', 'Name'], ...Array(8).fill(empty(5))) + map,
    rows(['Who', ...empty(3)], ['Where', ...empty(3)]) + map,
    p(run('⭐ Two points → page 2')) + terms + map, // only decorates
  ])
    assert.deepEqual(gone(body), ['map above: no picture or drawing.'], body);
  // These are the picture: graph paper, a number line, bars to color, and what is typed.
  for (const body of [
    rows(...Array(6).fill(empty(6))),
    rows(['y', ...empty(5)], ...Array(4).fill(empty(6)), [...empty(5), 'x']),
    rows(['Apple', ...empty(8)], ['Grape', ...empty(8)]),
    rows(['4', '', ''], ['3', '', ''], ['2', '', ''], ['1', '', ''], ['', 'Cats', 'Dogs']),
    rows(['0', '5', '', '15', '']),
    rows(['0', '1']),
    tbl([cell(p(''), '<w:shd w:val="clear" w:fill="FFC000"/>'), cell(p(''))]),
    rows(['A.', '🍎 🍎 🍎'], ['B.', '🍎 🍎']),
    terms + p(run('grass → mouse → owl')),
  ])
    assert.deepEqual(gone(body + map), [], body);
  assert.deepEqual(gone(p(image(1, 'Map', 4, 3, 'The colonies in 1750')) + terms + map), []);
  // A chart that the tool cannot show can be what the line means. The logo of the school in the header is not.
  assert.deepEqual(gone(terms + map, [['c', 'chart', 'chart1.xml']], { 'word/chart1.xml': '<c/>' }), []);
  const w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="wp" xmlns:r="r"';
  const logo = {
    'word/header1.xml': `<w:hdr ${w}>${p(image(1, 'Logo', 1, 1))}</w:hdr>`,
    'word/_rels/header1.xml.rels': '<Relationships/>',
  };
  assert.deepEqual(gone(terms + map, [['h', 'header', 'header1.xml']], logo), ['map above: no picture or drawing.']);
});

test('directions that need a pen are flagged, the same words in other uses are not', () => {
  const flagged = [
    ['Cut out the words and glue them in place.', 'Cut out'],
    ['Cut and paste the pictures in order.', 'Cut and paste'],
    ['Mark 5 on the number line.', 'Mark'],
    ['Show the rivers on the map.', 'Show'],
    ['Copy the sentence in cursive.', 'Copy'],
    ['Circle the correct answer.', 'Circle'],
    ['2. Underline the hypothesis.', 'Underline'],
    ['Read the story. Then cross out the word that does not belong.', 'cross out'],
    ['Draw a line from each word to its meaning.', 'Draw'],
    ['Match each word to its meaning by drawing a line.', 'drawing'],
    ['Color the box that shows one half.', 'Color'],
    ['Shade 3/4 of the circle.', 'Shade'],
    ['Fill in the bubble next to the best answer.', 'Fill in the bubble'],
    ['Connect the dots in order.', 'Connect the dots'],
    ['Trace the shape and cut it out.', 'Trace'],
    ['Plot the points on the axes below.', 'Plot'],
    ['Graph y = 2x + 1.', 'Graph'],
    ['Sketch the graph.', 'Sketch'],
    ['On the map below, label the rivers.', 'label'],
    ['Put a check mark next to each true statement.', 'Put a check mark next'],
    ['Directions: Circle T for true or F for false.', 'Circle'],
    ['SHOW YOUR WORK. CIRCLE THE ANSWER.', 'CIRCLE'],
  ];
  const fine = [
    'Copy and paste the link into your browser.',
    'Should schools teach cursive? Write a paragraph.',
    'Put the words in order.',
    'Place the book on the shelf.',
    'Show that x = 2.',
    'The circle has a radius of 5 cm.',
    'Circle A touches circle B.',
    'Draw a conclusion from the data.',
    'Draw two conclusions from the table.',
    'What can you draw from this?',
    'Explain how to draw a tangent.',
    'Color is a property of light.',
    'Stand in the shade.',
    'Trace the path of blood through the heart.',
    'Connect the ideas in both texts.',
    'Graph theory is a part of math.',
    'The plot of the story is simple.',
    'Highlights of the year',
    'Circle the noun and type it here: ____',
  ];
  const eyes = (s: string) =>
    review(read(p(run(s))))
      .blocks[0].problems.filter((q) => q.code === 'needs-look')
      .map((q) => q.found);
  for (const [line, found] of [
    ['Find the hidden words in the puzzle.', 'hidden words'],
    ['Complete the crossword.', 'crossword'],
    ['Do the word search below.', 'word search'],
    ['Help the mouse find its way through the maze.', 'maze'],
    ['Color by number. 1 = red', 'Color by number'],
    ['Follow the arrows.', 'Follow the arrows'],
  ])
    assert.deepEqual(eyes(line), [found]);
  for (const line of [
    'When was the first crossword printed?',
    'A corn maze is a maze in a field.',
    'Search for each word in the text.',
    'Follow the steps.',
  ])
    assert.deepEqual(eyes(line), [], line);
  const pens = (s: string) =>
    review(read(p(run(s))))
      .blocks[0].problems.filter((q) => q.code === 'needs-pen')
      .map((q) => q.found);
  for (const [line, word] of [
    ['Draw what the lighthouse looked like.', 'Draw'],
    ['Draw and label a plant cell.', 'Draw'],
    ['Sketch how the graph changes.', 'Sketch'],
    ['Draw some of the animals.', 'Draw'],
    ['Label parts A, B and C.', 'Label'],
    ['Label A, B and C.', 'Label'],
  ])
    assert.deepEqual(pens(line), [word], line);
  for (const line of [
    'Draw up a list of causes.',
    'Draw on your knowledge of rivers.',
    'Draw some conclusions.',
    'Label the file with your name.',
    'Label A is on the left.',
  ])
    assert.deepEqual(pens(line), [], line);
  for (const [s, found] of flagged) assert.deepEqual(pens(s), [found], s);
  for (const s of fine) assert.deepEqual(pens(s), [], s);
  assert.deepEqual(codes(p(run('Color the even numbers red.'))), ['needs-colour']); // one spot, not two about the same words
  const doc = read(p(run('Circle the verb.')));
  assert.equal(review(doc).blocks[0].problems[0].why, '"Circle" needs a pen, and on the student page the student can only type.');
  assert.deepEqual(review(applyFix(doc, [0], { kind: 'reword', part: 0, text: 'Type the verb.' })).blocks[0].problems, []);
});

test('coloured and highlighted words keep their colour, and then a line that names the colour is flagged', () => {
  const line = p(run('The big red dog.'));
  assert.deepEqual(codes(line), []);
  const doc = read(
    p(
      run('Stop', '<w:color w:val="C00000"/>') +
        run(' and ') +
        run('go', '<w:highlight w:val="green"/>') +
        run(' now', '<w:color w:val="1F1F1F"/>'),
    ) + line,
  );
  assert.deepEqual(
    review(doc).blocks[1].problems.map((q) => [q.code, q.found]),
    [['needs-colour', 'red']],
  );
  assert.match(toPage(doc, 'Test.docx'), /<p><span class="ink red">Stop<\/span> and <mark class="green">go<\/mark> now<\/p>/);
});

test('the student page says the names of the columns like Word where the first row must hold them, and nowhere else', () => {
  const row = (line: string) => line.split('|').map((t) => cell(t && p(/^\*/.test(t) ? run(t.slice(1), '<w:b/>') : run(t))));
  const table = (...rows: string[]) => tbl(...rows.map(row));
  const joined = tbl([cell(p(run('Summer 1914')), '<w:gridSpan w:val="2"/>')], row('Month|Event'), row('June|'));
  const named = (body: string) => /<th scope="col">/.test(toPage(read(body), 'Test.docx'));
  for (const body of [
    table('Time|Speed', '1|5'),
    table('Time (s)|Distance (m)', '0|0', '1|', '2|'),
    table('Word|Meaning', 'atom|____'),
    table('*Animal|*Home', 'frog|pond'),
    table('|Mass|Price', 'iron|12 g|$4.50'),
  ])
    assert.ok(named(body), body);
  for (const [why, body] of [
    ['a word bank', table('velocity|inertia', 'force|mass')],
    ['a bold word bank', table('*velocity|*inertia', '*force|*mass')],
    ['two columns to match', table('velocity|how fast an object moves', 'inertia|an object keeps doing what it is doing')],
    ['a title', joined],
    ['a form', table('Name:|', 'Date:|')],
    ['questions', table('1. What is force?|', '2. What is mass?|')],
    ['one row', table('Time|Speed')],
    ['numbers to sort', table('12|15', '9|4')],
  ])
    assert.ok(!named(body), why);
  // Word names the columns by itself, so that is no spot, and the preview of the page says what is on the page.
  const doc = read(table('Time|Speed', '1|5'));
  assert.deepEqual(review(doc).blocks[0].problems, []);
  assert.match(say(doc.blocks[0]), /row 2, Time, column 1, 1, Speed, column 2, 5/);
  assert.match(onPage(doc.blocks)[0], /row 2, Time, column 1, 1, Speed, column 2, 5/);
  assert.match(onPage(read(table('velocity|inertia', 'force|mass')).blocks)[0], /row 2, column 1, force, column 2, mass/);
});

test('column names under a title row, or in the row the teacher picks, and joined cells do not shift them', () => {
  const row = (...cells: string[]) => cells.map((t) => cell(t && p(run(t))));
  const joined = (text: string, wide: number) => cell(p(run(text)), `<w:gridSpan w:val="${wide}"/>`);
  const doc = read(
    tbl([joined('Summer 1914', 3)], row('Month', 'Event', 'Country'), row('June', '', 'Austria'), [
      joined('July and August', 2),
      cell(p(run('France'))),
    ]),
  );
  const [
    {
      block,
      problems: [problem],
    },
  ] = review(doc).blocks;
  assert.equal(
    problem.why,
    'The student hears the title "Summer 1914" as the name of every column, because it stands in the first row.',
  );
  assert.equal(problem.at, undefined); // it is the table's own, and what is wrong in a cell says where
  const after = applyFix(doc, [0], { kind: 'header-row' });
  assert.match(
    onPage(after.blocks)[0],
    /row 3, Month, column 1, June, Event, column 2, Event where Month is June, table 1, row 3, edit, multi line, Country, column 3, Austria\nrow 4, Month, column 1, July and August, Country, column 3, France$/,
  );
  const html = toPage(after, 'Test.docx');
  assert.match(html, /<thead><tr><td colspan="3"><p>Summer 1914<\/p><\/td><\/tr><tr><th scope="col"><p>Month/);
  assert.match(onPage(applyFix(doc, [0], { kind: 'header-row', row: 0 }).blocks)[0], /row 2, Summer 1914, column 1, Month/);
  assert.match(say(block), /row 2, Summer 1914, column 1, Month/); // Word itself goes by the first row
  const marked = (r: string[]) => `<w:tr><w:trPr><w:tblHeader/></w:trPr>${r.join('')}</w:tr>`;
  const [two] = read(`<w:tbl>${marked(row('A', 'B'))}${marked(row('C', 'D'))}<w:tr>${row('1', '2').join('')}</w:tr></w:tbl>`)
    .blocks as TableBlock[];
  assert.deepEqual([two.header, two.names], [true, 1]);
});

test('with no title the first line that looks like a heading is taken for it, also beside a logo, and else the page is named after the file', () => {
  const bold = (text: string) => run(text, '<w:b/>');
  const doc = read(
    p(image(1, 'Logo', 1, 1, 'School logo') + bold('Unit 3: Causes of the war')) +
      p(bold('Read the passage')) +
      p(run('It began in 1914.')),
  );
  assert.deepEqual(
    review(doc).blocks.map((b) => b.problems[0]?.suggest),
    [1, 2, undefined],
  );
  const title = (w: Worksheet) => /<title>(.*)<\/title>[^]*<h1>(.*)<\/h1>/.exec(toPage(w, 'WW1 causes.docx'))!.slice(1);
  assert.deepEqual(title(applyFix(doc, [1], { kind: 'heading', level: 2 })), ['WW1 causes', 'WW1 causes']);
  assert.equal(title(applyFix(doc, [0], { kind: 'heading', level: 1 }))[0], 'Unit 3: Causes of the war');
  const under = read(p(run('Rivers'), '<w:pStyle w:val="Heading1"/>') + p(bold('Part A')));
  assert.equal(review(under).blocks[1].problems[0].suggest, 2);
});

test('problems inside a table cell say where they are', () => {
  const inner = tbl([cell(p(run('deep ____')))]);
  const doc = read(
    p(run('Intro')) + tbl([cell(p(run('A'))), cell(p(run('B')))], [cell(p(run('ok')) + p(run('x = ____'))), cell(inner)]),
  );
  const found = review(doc).blocks[1].problems.filter((q) => q.code === 'blank');
  assert.deepEqual(
    found.map((q) => [q.at, q.part]),
    [
      [[1, 1, 0, 1], 1],
      [[1, 1, 1, 0, 0, 0, 0], 1],
    ],
  );
  for (const q of found) assert.match(say(blockAt(doc, q.at!)), /^(x equals|deep)$/);
});

test('every reason is short and plain, with no false claim', () => {
  const long = 'word '.repeat(60);
  const doc = read(
    [
      p(run(`${long} ____ ____`)),
      p(run('Bold title', '<w:b/>')),
      p(image(1, 'Picture 1', 4, 3)),
      p(image(2, 'Picture 2', 1.75, 0.6)),
      p(image(2, 'Equation', 1.75, 0.6, long)),
      p(math(frac(r('1'), ''))),
      p(run(`${long} x^2 + 2x + 1 + 3 + 4 + 5 + 6 + 7 + 8 + 9`)),
      p(run('Use the red line in the graph on the right.')),
      tbl(
        [cell(p(run(long)), '<w:gridSpan w:val="3"/>')],
        [cell(p(run(long))), cell(p(run(long)), '<w:gridSpan w:val="2"/>')],
        [cell(p(run(long))), cell(p('')), cell(p(''))],
      ),
      p('<w:r><w:sym w:font="Webdings" w:char="F070"/></w:r>'),
      p(run(long, '<w:vanish/>')),
      ...[
        '1. Find the area.',
        'a) 12',
        'b) 14',
        '8 - 3 = ____',
        '2. Circle the verb.',
        'a) She sings.',
        'b) They ran.',
        `${long} {1, 2} ~ [0, 5) and ${long}`,
        `${long} c_t ${long}`,
      ].map((l) => p(run(l))),
      p(`<w:hyperlink r:id="rTo">${run('https://example.org')}</w:hyperlink>`),
      p(run('Answer key')),
      p(run('1. The area is 12.')),
      p(`${run('Main')}<w:r><w:drawing><wps:txbx><w:txbxContent>${p(run('Hint'))}</w:txbxContent></wps:txbx></w:drawing></w:r>`),
    ].join(''),
    [['rTo', 'hyperlink', 'https://example.com', 'External']],
  );
  const { blocks, file } = review(doc);
  const all = [...blocks.flatMap((b) => b.problems), ...file];
  assert.equal(new Set(all.map((q) => q.code)).size, 20);
  for (const { why } of all) {
    assert.ok(why.split(/\s+/).length <= 30, `${why.split(/\s+/).length} words: ${why}`);
    assert.ok(
      !/[.?!] (?!The signs? .{1,20} not said\.$)[A-Z]/.test(why.replace(/"[^"]*"/g, '""')),
      `one sentence, and one more for a sign: ${why}`,
    );
    assert.ok(!/[–—·]|minus|underscore|exactly|bare number/i.test(why), why);
  }
});

test('Google-Docs-style wrappers (w:sdt, three deep) around paragraphs, runs, cells and math', () => {
  const box = (inner: string) =>
    `<w:sdt><w:sdtPr><w:tag w:val="goog_rdk_0"/></w:sdtPr><w:sdtContent>${inner}</w:sdtContent></w:sdt>`;
  const three = (inner: string) => box(box(box(inner)));
  const doc = read(
    three(p(three(run('Solve ')) + three(math(frac(r('1'), r('2')))))) +
      `<w:tbl>${box(`<w:tr>${box(cell(p(run('cell'))))}</w:tr>`)}</w:tbl>`,
  );
  assert.deepEqual(words(doc), ['Solve one half', 'table with 1 rows and 1 columns\nrow 1, column 1, cell']);
  assert.deepEqual(doc.lost, []);
});

test('text boxes are read once, and pictures in a group each count', () => {
  const inBox = `<w:txbxContent>${p(run('Hint: use v'))}</w:txbxContent>`;
  const doc = read(
    p(
      `${run('Main')}<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wps:txbx>${inBox}</wps:txbx></w:drawing></mc:Choice><mc:Fallback><w:pict><v:shape><v:textbox>${inBox}</v:textbox></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r>`,
    ),
  );
  assert.deepEqual(words(doc), ['Main', 'Hint: use v']);
  assert.deepEqual(
    problems(doc.blocks[1]).map((q) => q.code),
    ['text-box'],
  );
  assert.deepEqual(doc.lost, []);
  const pic = (n: number) =>
    `<pic:pic xmlns:pic="p"><pic:cNvPr id="${n}" name="P${n}" descr="Photo ${n}"/><a:blip xmlns:a="a" r:embed="rIdImg${n}"/></pic:pic>`;
  assert.deepEqual(
    partsOf(p(`<w:r><w:drawing><wp:docPr id="9" name="Group"/>${pic(1)}${pic(2)}</w:drawing></w:r>${run('Look')}`))
      .filter((i) => i.type === 'image')
      .map((i) => i.alt),
    ['Photo 1', 'Photo 2'],
  );
});

test('a picture in a text box counts once, and rows that Word does not show are not on the page', () => {
  const inBox = `<w:r><w:drawing><wp:anchor><wp:docPr id="7" name="Text Box 7"/><wps:wsp><wps:txbx><w:txbxContent>${p(run('Look:') + image(1, 'Graph', 4, 3))}</w:txbxContent></wps:txbx></wps:wsp></wp:anchor></w:drawing></w:r>`;
  assert.equal(
    read(p(inBox))
      .blocks.flatMap((b) => (b as TextBlock).parts)
      .filter((i) => i.type === 'image').length,
    1,
  );
  const row = (text: string, pr = '') =>
    `<w:tr>${pr && `<w:trPr>${pr}</w:trPr>`}${cell(p(text && run(text)))}${cell(p(''))}</w:tr>`;
  const w = read(
    `<w:tbl>${row('Metal')}${row('Iron')}${row('', '<w:del w:id="1" w:author="T"/>')}${row('', '<w:hidden/>')}</w:tbl>`,
  );
  assert.equal((w.blocks[0] as TableBlock).rows.length, 2);
});

test('joined cells: each remembers what it covers', () => {
  const [t] = read(
    tbl(
      [cell(p(run('Metal')), '<w:vMerge w:val="restart"/>'), cell(p(run('Tests')), '<w:gridSpan w:val="2"/>')],
      [cell(p(''), '<w:vMerge/>'), cell(p(run('Acid'))), cell(p(run('Water')))],
    ),
  ).blocks as TableBlock[];
  assert.deepEqual(t.spans, [
    [
      [1, 2],
      [2, 1],
    ],
    [
      [1, 0],
      [1, 1],
      [1, 1],
    ],
  ]);
  assert.deepEqual(
    problems(t).map((q) => q.code),
    ['table-merged'],
  );
  const page = toPage({ lang: 'en', blocks: [t], lost: [], elsewhere: [] }, 'Test.docx');
  assert.match(page, /<tr><td rowspan="2"><p>Metal<\/p><\/td><td colspan="2"><p>Tests<\/p><\/td><\/tr><tr><td><p>Acid/);
  assert.ok(!page.includes('table 1'));
});

test('a table with one cell is a box around something, not a table of its own', () => {
  const rivers = tbl([cell(p(run('River'))), cell(p(run('Length')))], [cell(p(run('Nile'))), cell(p(''))]);
  const w = read(
    tbl([cell(p(run('Word bank: delta, spring')))]) +
      p(run('1. Explain why rivers bend.')) +
      tbl([cell(p(''))]) +
      p(run('Fill in Table 1.')) +
      rivers,
  );
  const boxes = Array.from(boxesOf(w.blocks).values()).flat();
  assert.deepEqual(
    boxes.map(({ name, rows }) => [name, rows]),
    [
      ['Answer to 1. Explain why rivers bend.', 3],
      ['Length where River is Nile, table 1, row 2', 1],
    ],
  );
  assert.deepEqual(onPage(w.blocks).slice(0, 3), [
    'Word bank: delta, spring',
    '1. Explain why rivers bend.',
    'Answer to 1. Explain why rivers bend. edit, multi line',
  ]);
  const html = toPage(w, 'Test.docx');
  assert.match(html, /<div class="frame"><p>Word bank: delta, spring<\/p><\/div>/);
  assert.equal(html.match(/role="region"/g)?.length, 1);
  assert.equal(words(w)[0], 'table with 1 rows and 1 columns\nrow 1, column 1, Word bank: delta, spring'); // in Word it is a table
});

test('signs from the old symbol fonts become what the teacher sees, and a box to tick is one', () => {
  const symbol = '<w:rFonts w:ascii="Symbol" w:hAnsi="Symbol"/>';
  const text = (body: string) =>
    read(p(body))
      .blocks.map((b) => flatText((b as TextBlock).parts))
      .join();
  assert.equal(text(run('A = ') + run('p', symbol) + run('r')), 'A = πr');
  assert.equal(
    text(run('Is 3 ') + run('\uf0a3\uf020', symbol) + run('4, or 12 ') + run('\uf0b8 (2', symbol) + run(')')),
    'Is 3 ≤ 4, or 12 ÷ (2)',
  );
  assert.equal(text(run('π', symbol) + run(' is a number')), 'π is a number');
  assert.equal(text(run('Water') + '<w:r><w:sym w:font="Wingdings" w:char="F0E0"/></w:r>' + run('steam')), 'Water→steam');
  const tick = '<w:r><w:sym w:font="Wingdings" w:char="F0A8"/></w:r>';
  const old = '<w:r><w:fldChar w:fldCharType="begin"><w:ffData><w:checkBox/></w:ffData></w:fldChar></w:r>';
  for (const square of [tick, old])
    assert.match(
      onPage(read(p(run('Is the sun a star? ') + square + run(' Yes ') + square + run(' No'))).blocks)[0],
      /(white square|☐) Yes \1 No Answer to Is the sun a star\? edit, multi line$/,
    );
});

test('names from the file never reach inherited properties', () => {
  const doc = read(
    p(run('hi', '<w:vertAlign w:val="constructor"/><w:rStyle w:val="__proto__"/>'), '<w:pStyle w:val="constructor"/>') +
      p(
        math(
          accent('constructor', r('v')),
          '<constructor/>',
          `<m:r><m:rPr><m:scr m:val="&quot;&gt;&lt;img src=x&gt;"/></m:rPr><m:t>x</m:t></m:r>`,
        ),
      ) +
      p('<w:r><w:drawing><a:blip xmlns:a="a" r:embed="k"/></w:drawing></w:r>'),
    [['k', 'image', 'media/x.constructor']],
    { 'word/media/x.constructor': 'x' },
  );
  assert.equal((doc.blocks[0] as TextBlock).parts[0].type === 'text' && (doc.blocks[0] as any).parts[0].script, undefined);
  assert.equal((doc.blocks[2] as any).parts[0].src, null);
  assert.ok(!(doc.blocks[1] as any).parts[0].mathml.includes('<img'));
});

test('old equation-editor objects are flagged, and a described picture is not asked about again', () => {
  const old = (alt = '') =>
    read(
      p(
        `<w:r><w:object><v:shape style="width:60pt;height:30pt"${alt}><v:imagedata r:id="rIdImg2"/></v:shape><o:OLEObject ProgID="Equation.DSMT4" r:id="rId7"/></w:object></w:r>`,
      ) + p(run('Look')),
    );
  const doc = old();
  assert.deepEqual(
    problems(doc.blocks[0]).map((q) => q.code),
    ['equation-picture'],
  );
  const after = applyFix(doc, [0], { kind: 'describe', part: 0, text: 'v equals d over t' });
  assert.deepEqual(problems(after.blocks[0]), []);
  // Nor when the description comes out of the file. A name and code say none of the math.
  assert.deepEqual(problems(old(' alt="v equals d over t"').blocks[0]), []);
  for (const alt of ['Newton', 'E=mc^2'])
    assert.deepEqual(
      problems(old(` alt="${alt}"`).blocks[0]).map((q) => q.code),
      ['equation-picture'],
      alt,
    );
});

test('a description that Word wrote by itself is asked about, one that a teacher wrote is not', () => {
  const asked = (alt: string) =>
    problems(read(p(image(1, 'Picture 1', 4, 3, alt)) + p(run('Look'))).blocks[0]).map((q) => q.why)[0];
  for (const alt of [
    'image1.png',
    'IMG_2041.jpeg',
    'C:\\Users\\Kim Lee\\Pictures\\IMG_2031.jpg',
    'plant cell.png',
    'https://example.org/cell?w=300',
    'Image result for water cycle',
    'See the source image',
    'Picture 3',
    'Description automatically generated',
  ])
    assert.match(asked(alt), /which does not say what the picture shows/, alt);
  for (const tail of [
    'Description automatically generated',
    'Description automatically generated with medium confidence',
    'AI-generated content may be incorrect.',
  ])
    assert.match(asked(`A graph of a line\n\n${tail}`), /"A graph of a line", which Word guessed by itself/, tail);
  for (const alt of [
    'A graph of a line',
    'Picture of a cell with five arrows',
    'Map',
    'A folder with the file cat.png in it',
    'The logo of www.example.org',
    'Graph of the equation y = 2x + 1',
    'The formula for water on a card: two hydrogen atoms and one oxygen atom.',
  ])
    assert.equal(asked(alt), undefined, alt);
  // The name of an equation, its code and a guess at it say none of the math.
  for (const alt of [
    'Equation 3',
    'Formula for the area of a circle',
    'v=\\frac{d}{t}',
    'formula.png',
    'A math equation on a white background. AI-generated content may be incorrect.',
  ])
    assert.match(asked(alt), /^If this picture is an equation, the student hears only the description/, alt);
});

test('a link that says one address and opens another is asked about, with both names', () => {
  const asked = (inner: string, target: string) =>
    review(
      read(p(`${run('Go to ')}<w:hyperlink r:id="rTo">${inner}</w:hyperlink>${run(' first.')}`), [
        ['rTo', 'hyperlink', target, 'External'],
      ]),
    ).blocks[0].problems.map(({ code, why }) => `${code}: ${why}`);
  const evil = ['link: The student hears the address classroom.google.com, but this link opens evil.example.'];
  for (const words of ['https://classroom.google.com', 'classroom.google.com/c/1', 'Hand it in at “www.classroom.google.com”.'])
    assert.deepEqual(asked(run(words), 'https://evil.example/login'), evil, words);
  assert.deepEqual(asked(run('https://classroom.') + run('google.com', '<w:b/>'), 'https://evil.example'), evil); // one link in two looks
  for (const [words, target] of [
    ['https://classroom.google.com', 'https://classroom.google.com/c/1'],
    ['google.com', 'https://docs.google.com/document/d/1'],
    ['www.nasa.gov', 'https://nasa.gov/kids'],
    ['the menu', 'https://school.edu/menu'],
    ['notes.pdf', 'https://school.edu/notes.pdf'],
    ['Node.js', 'https://nodejs.org'],
    ['kim@school.edu', 'mailto:kim@school.edu'],
    ['Mail kim@school.edu', 'https://example.org'],
    ['https://%', 'https://school.edu'],
  ])
    assert.deepEqual(asked(run(words), target), [], words);
});

test('a line that only names the part for the teacher is asked about, because all below it goes to the student', () => {
  const quiz = ['# Fractions', 'Name: ____', '1. One half plus one quarter: ____', '2. One third of 12: ____'];
  const asked = (lines: string[]) =>
    review(
      read(
        lines
          .map((line) => (line.startsWith('# ') ? p(run(line.slice(2)), '<w:pStyle w:val="Heading1"/>') : p(run(line))))
          .join(''),
      ),
    ).blocks.flatMap(({ block, problems }) =>
      problems.some(({ code }) => code === 'answer-key') ? [flatText((block as TextBlock).parts)] : [],
    );
  for (const line of [
    '# Answer Key',
    'ANSWER KEY:',
    '# Fractions Quiz: Answer Key',
    'Answers',
    'Quiz 3 Key',
    '# Solutions',
    "Teacher's notes",
  ])
    assert.deepEqual(asked([...quiz, line, '1. three quarters', '2. four']), [line.replace('# ', '')], line);
  assert.deepEqual(asked(['# The Water Cycle Answer Key', '1. What is rain? Water that falls.']), ['The Water Cycle Answer Key']);
  for (const lines of [
    ['Answer Key', '1. ____', '2. ____'],
    ['Answers', '1. ____', '2. ____'],
    ['Answers', 'a) one', 'b) two'],
    ['Write your answers here.', '1. ____'],
    ['Check your work with the answer key', 'Then hand it in.'],
    ['Read page 4 and answer key questions.', '1. What is a half?'],
    ['# Key terms', '1. numerator'],
    ['Key', 'red line = river'],
    ['# Solutions', 'Salt water is a solution.', '1. What is a solute?'],
    ['# Solutions', '1. Define solute.'],
    ['Teacher: ____', 'Notes: ____'],
    ['Answer Key'],
  ])
    assert.deepEqual(asked([...quiz, ...lines]), [], lines.join(' / '));
});

test('a picture keeps its size in Word, never shows what Word hides, and is reported when a page cannot show it', () => {
  const page = (w: Worksheet) => toPage(w, 'Test.docx');
  const doc = read(p(image(1, 'Graph', 4, 3)) + p(run('Look')));
  assert.match(page(doc), /<img src="data:image\/png;base64,[^"]+" alt="Picture with no description" width="384">/);
  assert.deepEqual(onPage(doc.blocks)[0], 'graphic, Picture with no description');
  const cut = read(
    p(image(1, 'Graph', 4, 3).replace('<a:stretch>', '<a:srcRect b="25000" l="-500"/><a:stretch>')) + p(run('Look')),
  );
  assert.deepEqual((cut.blocks[0] as any).parts[0].crop, [0, 0, 0, 0.25]);
  assert.ok(!page(cut).includes('<img')); // the page cuts it first, see web/lib/pictures.ts
  const old = read(
    p('<w:r><w:pict><v:shape><v:imagedata r:id="rIdImg1" croptop="16384f" cropright=".5"/></v:shape></w:pict></w:r>') +
      p(run('Look')),
  );
  assert.deepEqual((old.blocks[0] as any).parts[0].crop, [0, 0.25, 0.5, 0]);
  // The picture can also fill a shape, and reach past the edges of it.
  const filled = (fill: string) =>
    (
      read(
        p(
          `<w:r><w:drawing><wp:docPr id="5" name="Shape"/><wps:wsp><wps:spPr><a:blipFill xmlns:a="a"><a:blip r:embed="rIdImg1"/>${fill}</a:blipFill></wps:spPr></wps:wsp></w:drawing></w:r>`,
        ) + p(run('Look')),
      ).blocks[0] as any
    ).parts[0].crop;
  assert.deepEqual(filled('<a:srcRect b="70000"/><a:stretch><a:fillRect/></a:stretch>'), [0, 0, 0, 0.7]);
  assert.deepEqual(filled('<a:stretch><a:fillRect l="-50000" r="-50000"/></a:stretch>'), [0.25, 0, 0.25, 0]);
  assert.deepEqual(filled('<a:srcRect r="50000"/><a:stretch><a:fillRect r="-100000"/></a:stretch>'), [0, 0, 0.75, 0]);
  assert.equal(filled('<a:stretch><a:fillRect t="10000"/></a:stretch>'), undefined);
  // Switched off with the eye in Word's Selection Pane.
  const off = read(
    p(
      `<w:r><w:drawing><wp:anchor><wp:docPr id="7" name="Text Box 7" hidden="1"/><wps:wsp><wps:txbx><w:txbxContent>${p(run('ANSWER: 42'))}</w:txbxContent></wps:txbx></wps:wsp></wp:anchor></w:drawing></w:r>`,
    ) +
      p(image(1, 'Answer key', 4, 3).replace('name="Answer key"/><a:graphic', 'name="Answer key" hidden="1"/><a:graphic')) +
      p(run('Look')),
  );
  assert.deepEqual(
    [onPage(off.blocks), off.elsewhere, off.lost],
    [['Look'], [['hidden text', 'ANSWER: 42 picture: Answer key']], []],
  );
  const emf = read(
    p('<w:r><w:drawing><wp:docPr id="4" name="Picture 4" descr="A cell"/><a:blip xmlns:a="a" r:embed="k"/></w:drawing></w:r>') +
      p(run('Look')),
    [['k', 'image', 'media/cell.emf']],
    { 'word/media/cell.emf': 'x' },
  );
  assert.deepEqual(
    review(emf).file.map((q) => q.why),
    ['The picture "Picture 4 cell.emf" is not on the student page, because it is not saved in the file as a PNG or JPEG.'],
  );
  assert.deepEqual(onPage(emf.blocks)[0], 'Picture: A cell');
});

test('rewording takes the whole sentence, also when a word in it is bold, and leaves powers and links alone', () => {
  const doc = read(
    p(run('Use the ') + run('red', '<w:b/>') + run(' line in the graph.')) +
      p(run('Solve x') + run('2', SUP) + run(' with the red line.')),
  );
  const texts = (w: Worksheet, i: number) =>
    (w.blocks[i] as TextBlock).parts.map((q) => (q.type === 'text' ? q.text : `<${q.type}>`));
  assert.deepEqual(texts(applyFix(doc, [0], { kind: 'reword', part: 0, text: 'Read the graph: ____.' }), 0), [
    'Read the graph: ',
    '<blank>',
    '.',
  ]);
  assert.deepEqual(texts(applyFix(doc, [1], { kind: 'reword', part: 2, text: ' with the steep line.' }), 1), [
    'Solve x',
    '2',
    ' with the steep line.',
  ]);
});

test('in a reworded line the words that stay keep their look, and new ones look like the ones they replace', () => {
  // Bold, /italic/, _underlined_ and ~crossed out~ words, the way people type them.
  const LOOKS = { '*': 'bold', '/': 'italic', _: 'line', '~': 'struck' } as const;
  const PR = { '*': '<w:b/>', '/': '<w:i/>', _: UNDERLINE, '~': '<w:strike/>' };
  const cut = (line: string) =>
    line
      .match(/([*/_~]).*?\1|[^*/_~]+/g)!
      .map((s) => (s[0] in PR ? { sign: s[0] as keyof typeof PR, text: s.slice(1, -1) } : { text: s }));
  const reworded = (line: string, text: string, part = 0) => {
    const doc = applyFix(
      read(
        p(
          cut(line)
            .map(({ sign, text }) => run(text, sign && PR[sign]))
            .join(''),
        ),
      ),
      [0],
      { kind: 'reword', part, text },
    );
    return (doc.blocks[0] as TextBlock).parts
      .map((q) => {
        if (q.type !== 'text') return '[]';
        const sign = Object.entries(LOOKS)
          .filter(([, look]) => q[look])
          .map(([sign]) => sign)
          .join('');
        return sign + q.text + sign;
      })
      .join('');
  };
  const LINE = '*1.* Use the red line to find the _average speed_ of the cart. /(2 marks)/';
  const plain = LINE.replace(/[*/_]/g, '');
  for (const [from, to, line] of [
    ['red', 'steep', LINE.replace('red', 'steep')],
    ['average speed', 'mean velocity', LINE.replace('average speed', 'mean velocity')],
    ['speed', 'speeds', LINE.replace('speed', 'speeds')], // a word is new as a whole
    ['average speed', 'average ground speed', LINE.replace('average', 'average ground')],
    ['speed of', 'speed and the time of', LINE.replace(' of', ' and the time of')], // between two looks
    ['average speed of', 'height for', LINE.replace('_average speed_ of', 'height for')], // in the place of two looks
    ['red ', '', LINE.replace('red ', '')],
    [' (2 marks)', '', LINE.replace(' /(2 marks)/', '')],
    ['marks)', 'marks) Show your work.', LINE.replace('marks)', 'marks) Show your work.')],
  ])
    assert.equal(reworded(LINE, plain.replace(from, to)), line, to);
  // Crossed out words are a spot of their own. Only the fix for that spot takes the line off the words that stay.
  assert.equal(reworded('Use the ~red dashed~ _blue_ line.', 'Use the red dashed low line.'), 'Use the ~red dashed~ _low_ line.');
  assert.equal(reworded('Use the ~red dashed~ _blue_ line.', 'Use the dashed blue line.', 1), 'Use the dashed _blue_ line.');
  assert.equal(reworded('Use the ~red~ line.', 'Use the steep line.'), 'Use the steep line.');
});

test('an equation with two doubts is one thing to fix, and a spot keeps its name when the line changes', () => {
  const [{ problems: found }] = review(read(p(math(frac(r('1'), ''), `<m:future>${r('9')}</m:future>`)))).blocks;
  assert.deepEqual(
    found.map((q) => q.code),
    ['equation-unsure'],
  );
  assert.match(found[0].why, /an empty box and a part that cannot be read|a part that cannot be read and an empty box/);
  const doc = read(p(run('Solve x^2 + 1 ') + image(1, 'A', 4, 3) + image(2, 'B', 4, 3)));
  const spots = (w: Worksheet) =>
    review(w)
      .blocks[0].problems.filter((q) => q.code === 'picture-no-description')
      .map((q) => q.id);
  assert.deepEqual(spots(applyFix(doc, [0], { kind: 'equation', part: 0, mathml: '<mi>x</mi>' })), spots(doc));
  assert.equal(new Set(spots(doc)).size, 2);
});

test('after the file is changed in Word, each line that stayed the same is found again', () => {
  const [a, b, c] = ['one', 'two', 'one'].map((t) =>
    p(run(`${t} ____`), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'),
  );
  const picture = p(image(1, 'Graph', 4, 3));
  const table = (text: string) => tbl([cell(p(run('A'))), cell(p(run('B')))], [cell(p(run(text))), cell(p(''))]);
  assert.deepEqual(
    [
      ...sameBlocks(
        read(a + b + picture + c + table('1')).blocks,
        read(p(run('New first ____')) + a + b + picture + c + table('2')).blocks,
      ),
    ],
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  );
  // "(1) iron" does the work of a letter under a question, but it is still the same line.
  const choices = p(run('(1) iron')) + p(run('(2) argon'));
  assert.deepEqual(
    [...sameBlocks(read(choices).blocks, read(p(run('3. Which is a gas?')) + choices).blocks)],
    [
      [0, 1],
      [1, 2],
    ],
  );
  const title = p(run('II. Short answer'));
  assert.deepEqual([...sameBlocks(read(title).blocks, read(title + p(run('1. Name a river.'))).blocks)], [[0, 0]]);
  // A picture that was left as it is stays that one when another is added above it.
  const two = p(run('Look.') + image(1, 'Graph', 4, 3) + image(2, 'Graph', 4, 3));
  const ids = (body: string) => problems(read(body).blocks.at(-1)!).map((q) => q.id);
  assert.deepEqual(ids(p(image(1, 'New', 4, 3)) + two), ids(two));
  assert.equal(new Set(ids(two)).size, 2);
});

test('a line that comes back is found by the lines around it, and never taken for another one', () => {
  /**
   * Where the lines of the first file are in the second, with a letter for each line. "r" is one that comes back, "-" is not
   * found.
   */
  const found = (was: string, now: string) => {
    const [before, after] = [was, now].map(
      (letters) =>
        read([...letters].map((letter) => p(run(letter === 'r' ? 'Use the red line.' : `Graph ${letter}`))).join('')).blocks,
    );
    const places = sameBlocks(before, after);
    return Array.from(was, (_, i) => places.get(i) ?? '-').join(' ');
  };
  // The first or the last graph deleted in Word, with the line under each graph and then above each graph.
  assert.equal(found('ArBrCr', 'BrCr'), '- - 0 1 2 3');
  assert.equal(found('ArBrCr', 'ArBr'), '0 1 2 3 - -');
  assert.equal(found('rArBrC', 'rBrC'), '- - 0 1 2 3');
  assert.equal(found('rArBrC', 'rArB'), '0 1 2 3 - -');
  // In the middle it could be the line of either graph, so it is neither. The same goes for a graph that is put in, and for one
  // that is moved.
  assert.equal(found('ArBrCr', 'ArCr'), '0 - - - 2 3');
  assert.equal(found('rArBrC', 'rArC'), '0 1 - - - 3');
  assert.equal(found('ArBr', 'ArCrBr'), '0 - 4 5');
  assert.equal(found('ArBr', 'BrAr'), '2 - 0 -');
  assert.equal(found('ArBrZ', 'ArXrCrZ'), '0 - - - 6'); // B changed and C put in
  // A graph that is added at the end or at the top, one that is changed, and one that takes the place of another at the end.
  assert.equal(found('ArBr', 'ArBrCr'), '0 1 2 3');
  assert.equal(found('rArB', 'rCrArB'), '2 3 4 5');
  assert.equal(found('ArBrCr', 'ArXrCr'), '0 1 - 3 4 5');
  assert.equal(found('ArBrCr', 'BrCrDr'), '- - 0 1 2 3');
  assert.equal(found('rrr', 'rrr'), '0 1 2');
  assert.equal(found('rrr', 'rr'), '- - -');
});

test('what Word hides never reaches the student, in words or in an equation, and the teacher is told', () => {
  const HIDE = '<w:vanish/>';
  const secret = (t: string) => r(t).replace('<w:rPr>', `<w:rPr>${HIDE}`);
  const seen = (body: string, files?: Record<string, string>) => {
    const w = readDocx(makeDocx(p(run('1. Solve 2x + 1 = 11.')) + body, [], files), DOMParser);
    return {
      page: /<main>[^]*(?=<section id="hand-in")/.exec(toPage(w, 'Test.docx'))![0].replace(/<[^>]*>/g, ''),
      told: w.elsewhere,
      unsure: review(w)
        .blocks.flatMap((b) => b.problems)
        .filter((q) => q.code === 'equation-unsure')
        .map((q) => q.why),
    };
  };
  const key = seen(p(run('Answer: ', HIDE) + math(secret('x=5'), frac(secret('3'), secret('8')))));
  assert.doesNotMatch(key.page, /Answer:|5|8/);
  assert.deepEqual([key.told, key.unsure], [[['hidden text', 'Answer: x=538']], []]);
  // Half of an equation: the hidden half stays out, and the teacher is asked about the rest.
  const half = seen(p(math(r('y='), secret('5'))));
  assert.doesNotMatch(half.page, /5/);
  assert.match(half.unsure[0], /^This equation has a part that Word hides, so/);
  // Hidden by the style of the paragraph.
  const styles =
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Key"><w:rPr><w:vanish/></w:rPr></w:style></w:styles>';
  assert.doesNotMatch(
    seen(p(run('Key ') + math(r('x=5')), '<w:pStyle w:val="Key"/>'), { 'word/styles.xml': styles }).page,
    /Key|5/,
  );

  const WHITE = '<w:color w:val="FFFFFF"/>';
  const white = seen(p(run('Lima', WHITE)));
  assert.doesNotMatch(white.page, /Lima/);
  assert.deepEqual(white.told, [['white text', 'Lima']]);
  // White on a colour can be read, so it stays.
  const shade = '<w:shd w:val="clear" w:color="auto" w:fill="1F3864"/>';
  assert.match(seen(tbl([cell(p(run('Element', WHITE)), shade)], [cell(p(run('Iron')))])).page, /Element/);
  assert.match(seen(p(run('Part B', WHITE), shade)).page, /Part B/);
  assert.match(seen(p(run('Part C', WHITE + shade))).page, /Part C/);
});

test('words that only work by eye keep their look on the page, and the lines that point at them are flagged', () => {
  const found = (body: string) =>
    review(read(body)).blocks.map((b) => b.problems.filter((q) => q.code === 'needs-look').map((q) => q.found));
  const ask = p(run('What does the underlined word mean?')) + p(run('Copy the words in italics.'));
  const text = (pr: string) => p(run('The dog was ') + run('ravenous', pr) + run(' after the trek.'));
  assert.deepEqual(found(text('') + ask), [[], [], []]); // nothing looks different, so there is nothing to see
  assert.deepEqual(found(text(UNDERLINE) + ask), [[], ['underlined'], []]);
  assert.deepEqual(found(text('<w:i/>') + ask), [[], [], ['in italics']]);
  assert.match(toPage(read(text('<w:i/>')), 'Test.docx'), /was <em>ravenous<\/em> after/);
  const left = read(p(run('2. What is 9 x 9?', '<w:strike/>')));
  assert.match(toPage(left, 'Test.docx'), /<s>2\. What is 9 x 9\?<\/s>/);
  assert.deepEqual(
    review(left).blocks[0].problems.map((q) => [q.code, q.why]),
    [['needs-look', '"2. What is 9 x 9?" is crossed out, but the student hears it like any other words.']],
  );
  assert.deepEqual(
    review(applyFix(left, [0], { kind: 'reword', part: 0, text: '2. Leave this one out.' })).blocks[0].problems,
    [],
  );
});

test('files made to be slow or huge are read quickly or refused', () => {
  let nested = p(run('deep'));
  for (let i = 0; i < 18; i++) nested = tbl([cell(nested), cell(p(run('b')))], [cell(p(run('1'))), cell(p(run('2')))]);
  const start = worked();
  const { blocks } = review(read(nested + p(run(`a) ${' '.repeat(60_000)}x`))));
  assert.ok(onPage(blocks.map((b) => b.block))[0].length < 20_000);
  assert.ok(worked() - start < 4000, `${worked() - start} ms`);
  assert.throws(() => read(p(run('a'.repeat(21 * 1024 * 1024)))), /too large/);
  assert.throws(() => read(p(run('ok')), [], { 'word/settings.xml': ' '.repeat(21 * 1024 * 1024) }), /too large/); // another reader would open it

  // Long runs of one sign, in each place where text is tidied.
  const run80 = (sign: string) => sign.repeat(80_000);
  const long = worked();
  for (const body of [
    p(image(1, 'P', 1, 1, `a${run80(' ')}b`) + run('Look')),
    p(run(`a${run80(',')}b ____`)),
    p(run(`Answer${run80('!')} x y ____`)),
    p(run(`one two ${run80(',')}three four five six seven eight nine ten eleven?`)),
    p(run(`x^2${run80('!')}y`)),
    p(run(`all of the${run80(' ')}x`)),
    p(run(`a ${run80('- ')}>`)),
    p(run(`:${run80(' ')}:`)),
    p(run(`${run80('T F ')}x ____`)),
    p(run(`${run80('Answer questions ')}:`)),
    p(run(`1. Find${run80(' ')}x.`)) + p(run(`a) ${run80('(')}1`)) + p(run(`b) ${run80('a) ')}2`)),
    p(run('1. Look.')) + p(run(`a${run80(' ')}b ____`)),
    p(run(`What? ${'[1] '.repeat(20_000)}`)),
    p(run('~='.repeat(20_000))),
  ]) {
    const w = read(body);
    review(w);
    toPage(w, 'Test.docx');
    withoutSpace(w.blocks);
  }
  assert.ok(worked() - long < 40_000, `${worked() - long} ms`); // 2 seconds alone, 4 with all other tests beside it, more on a slow computer, and minutes if a pattern goes back over the line

  // Thousands of lines of one kind under each other: each may look at its neighbors, not at all of them.
  const many = worked();
  for (const lines of [
    p(image(1, 'P', 1, 1)).repeat(1500),
    p(run('II. iron')).repeat(1000),
    p(run('1) iron')).repeat(1000),
    (p(run('a) iron')) + p(image(1, 'P', 1, 1))).repeat(500),
    p(run('Hypothesis:')).repeat(1000),
  ]) {
    const w = read(p(run('1. Look.')) + lines);
    toPage(w, 'Test.docx');
    withoutSpace(w.blocks);
  }
  assert.ok(worked() - many < 40_000, `${worked() - many} ms`);
});

test('a part that lies about its size is cut to that size before another reader sees it', () => {
  const real = makeDocx(p(run('Look')), [], { 'word/theme.xml': 'x'.repeat(5_000_000) });
  const size = new Uint8Array(new Uint32Array([5_000_000]).buffer);
  const said = new Uint8Array(new Uint32Array([500]).buffer);
  const liar = real.slice();
  for (let i = 0; i < real.length - 4; i++) if (size.every((b, k) => real[i + k] === b)) liar.set(said, i);
  const parts = unzipSync(repack(liar));
  assert.equal(parts['word/theme.xml'].length, 500);
  assert.deepEqual(readDocx(repack(liar), DOMParser).blocks, read(p(run('Look'))).blocks);
});

test('every case or line of an equation starts a new line of words', () => {
  const [block] = read(p(math(paren('{', '', lines([r('x+y=5'), r('2x-y=1')]))))).blocks;
  assert.equal(say(block), '2 cases\nCase 1: x plus y equals 5\nCase 2: 2 x minus y equals 1');
  assert.equal(say(read(p(run('Look at Line 3: the poet sighs.'))).blocks[0]), 'Look at Line 3: the poet sighs.');
});

test('fixing the sample changes what is heard, leaves the old worksheet alone, and clears each problem', () => {
  const old = read();
  const copy = structuredClone(old);
  const mathml =
    '<mrow><msup><mi>x</mi><mn>2</mn></msup><mo>−</mo><mn>5</mn><mo>&#8290;</mo><mi>x</mi><mo>+</mo><mn>6</mn><mo>=</mo><mn>0</mn></mrow>'; // as the formula editor writes it
  let w = applyFix(old, [3], { kind: 'equation', part: 0, mathml });
  w = applyFix(w, [7], { kind: 'heading', level: 2 });
  w = applyFix(w, [8], { kind: 'describe', part: 0, text: 'Figure 1. Distance against time.' });
  w = applyFix(w, [9], { kind: 'reword', part: 0, text: 'Use the steep line in Figure 1 to find the speed: ____ m/s.' });
  w = applyFix(w, [12], { kind: 'equation', part: 0, mathml: '<mi>v</mi><mo>=</mo><mfrac><mi>d</mi><mi>t</mi></mfrac>' });
  w = applyFix(w, [14], { kind: 'header-row' });
  w = applyFix(w, [13], { kind: 'answer-space', lines: 1 });
  const heard = onPage(w.blocks);
  assert.equal(heard[3], '1. Use the formula below to solve x squared minus 5 x plus 6 equals 0.');
  assert.equal(heard[7], 'heading level 2, Part B: Reading a graph');
  assert.equal(
    heard[9],
    '3. Use the steep line in Figure 1 to find the speed: Question 3, blank 1 of 2, after Figure 1 to find the speed, edit m slash s.',
  );
  assert.equal(heard[12], 'v equals d over t');
  assert.equal(w.blocks[12].kind, 'equation');
  assert.match(
    heard[14],
    /row 3, Time \(s\), column 1, 1, Distance \(m\), column 2, Distance \(m\) where Time \(s\) is 1, table 1, row 3, edit, multi line/,
  );
  assert.match(heard[13], /Answer to 4\. Copy your readings into the table\. edit, multi line$/);
  assert.deepEqual(new Set(review(w).blocks.flatMap((b) => b.problems.map((q) => q.code))), new Set(['blank']));
  assert.deepEqual(old, copy);
});

test('the same math twice on one line: the equation goes in where the teacher pressed', () => {
  const twice = read(p(run('Is x^2 = 9 the same as x^2 = 9?')));
  const heard = review(twice).blocks[0].problems.map(({ part, found, from }) =>
    say(applyFix(twice, [0], { kind: 'equation', part: part!, mathml: '<mi>y</mi>', found, from }).blocks[0]),
  );
  assert.deepEqual(heard, ['Is y the same as x 2 equals 9?', 'Is x 2 equals 9 the same as y?']);
});

test('a fix pointed at the wrong thing throws', () => {
  const w = read();
  assert.throws(() => applyFix(w, [99], { kind: 'heading', level: 2 }), RangeError);
  assert.throws(() => applyFix(w, [0], { kind: 'header-row' }), TypeError);
  assert.throws(() => applyFix(w, [0], { kind: 'describe', part: 0, text: 'x' }), TypeError);
  assert.throws(() => applyFix(w, [14], { kind: 'heading', level: 2 }), TypeError);
  assert.throws(() => applyFix(w, [1], { kind: 'equation', part: 1, mathml: '<mi>x</mi>' }), TypeError);
});

test('"No boxes here" takes the boxes out of one line or one table. The others are named anew, and a question that loses its place is listed', () => {
  const day = (...texts: string[]) => texts.map((text) => cell(p(text && run(text))));
  const w = read(
    p(run('1. Read pages____to____.')) +
      tbl(day('Mon', 'Tue', 'Wed'), day('Gym', '', ''), day('', 'Art', '')) +
      p(run('2. What is 3 + 4?')) +
      p(run('____')) +
      p(run('3. Ice is ____ and steam is ____.')),
  );
  const names = (w: Worksheet) =>
    Array.from(boxesOf(w.blocks).values())
      .flat()
      .map(({ name }) => name);
  const none = (...lines: number[]) =>
    lines.reduce((now, line) => applyFix(now, [line], { kind: 'answer-space', lines: null }), w);
  assert.equal(names(w).length, 9);
  assert.deepEqual(names(none(0, 1)), names(w).slice(-3));
  assert.deepEqual(
    names(none(1)),
    names(w).filter((name) => !name.includes('table')),
  );
  assert.deepEqual([withoutSpace(w.blocks), withoutSpace(none(0, 1, 4).blocks), withoutSpace(none(3).blocks)], [[], [], [2]]); // the blank was the place for question 2
  // What is heard is what stands on the page, and the words around a blank stay apart.
  const page = toPage(none(0, 1), 'Test.docx');
  assert.equal(onPage(none(0, 1).blocks)[0], '1. Read pages to.');
  assert.match(page, /<p>1\. Read pages to \.<\/p>/);
  assert.equal(page.match(/<(?:input|textarea)[^>]* aria-label/g)!.length, 3);
});

test('problems side by side get their boxes larger, or lose them, all of one line at once', () => {
  const w = read(
    p(run('Solve each equation. Show all steps.')) +
      p(run('1) x + 4 = 9\t\t2) 2x = 10')) +
      p(run('3) x - 1 = 2      4) x / 2 = 3')) +
      p(run('Name:\t\tPeriod:')),
  );
  const boxes = (w: Worksheet) => Array.from(boxesOf(w.blocks).values()).flat();
  const rows = (...steps: [number, 0 | 1 | 3 | null][]) =>
    boxes(steps.reduce((now, [line, lines]) => applyFix(now, [line], { kind: 'answer-space', lines }), w)).map(
      ({ rows }) => rows > 1,
    );
  const [small, large] = [false, true];
  assert.deepEqual(rows(), Array(6).fill(small));
  assert.deepEqual(rows([1, 3]), [large, large, small, small, small, small]); // no box more than before
  assert.deepEqual(rows([1, 3], [1, 1]), rows());
  assert.deepEqual(rows([1, 0], [1, 3]), rows([1, 3]));
  assert.deepEqual([rows([1, 0]), rows([1, 3], [2, null])], [Array(4).fill(small), [large, large, small, small]]);

  const given = applyFix(w, [1], { kind: 'answer-space', lines: 3 });
  assert.deepEqual(
    boxes(given).map(({ name }) => name),
    boxes(w).map(({ name }) => name),
  );
  assert.match(
    onPage(given.blocks)[1],
    /^1\) x plus 4 equals 9 Question 1, .*? edit, multi line 2\) 2x equals 10 Question 2, .*? edit, multi line$/,
  );
  const marks = (w: Worksheet) =>
    Array.from(toPage(w, 'Test.docx').matchAll(/<(?:input|textarea)[^>]* id="([^"]*)"/g), ([, id]) => id);
  assert.deepEqual(marks(given), marks(w)); // what a student has typed finds its box again
  assert.equal(sameBlocks(w.blocks, given.blocks).size, 4);
});

test('typed equations: only the allowed MathML gets through', () => {
  for (const bad of [
    '<mi><script>alert(1)</script></mi>',
    '<mtext><img src=x onerror=alert(1)></mtext>',
    '<annotation-xml encoding="text/html"><b>x</b></annotation-xml>',
    '<semantics><mi>x</mi></semantics>',
    '<maction actiontype="toggle"><mi>x</mi></maction>',
    '<mglyph src="http://x"/>',
    '<mi>x</mi></math><p>hi</p>',
    '<mi>x',
    '<mi>x</mo>',
    '<mrow><mi>x</mi>',
    '<mi>x</mi><',
    '<MI>x</MI>',
    '<mi a=b>x</mi>',
    '<mi title="a>b">x</mi>',
    '<style>*{}</style>',
    '<mtext><mi>x</mi></mtext>',
    '<mi>a</mi><math></math>',
    '',
    ' ',
    '<mrow></mrow>',
    '<mrow>?<mo>+</mo></mrow>',
    '<![CDATA[<b>]]><mi>x</mi>',
    '<?x?><mi>x</mi>',
  ])
    assert.throws(() => safeMathml(bad), NotReadable, bad);
  const clean = safeMathml(
    '<math display="block" onclick="alert(1)"><mi href="javascript:alert(1)" style="color:red" mathvariant="bold" id="x">x</mi><mo stretchy="yes">&lt;</mo><!-- <script> --><mtext>a &amp; b & c &#60;b></mtext></math>',
  );
  assert.equal(
    clean,
    '<math xmlns="http://www.w3.org/1998/Math/MathML"><mi mathvariant="bold">x</mi><mo>&lt;</mo><mtext>a &amp; b &amp; c &#60;b&gt;</mtext></math>',
  );
  assert.throws(() => safeMathml('<mi>x</mi><mo>&ne;</mo><mn>3</mn>'), NotReadable); // it would be read "ampersand n e semicolon"
  assert.equal(safeMathml(clean), clean);
  const doc = read(p(run('x')));
  (doc.blocks[0] as TextBlock).parts = [{ type: 'math', mathml: '<mi><img src=x></mi>', problems: [] }];
  assert.throws(() => toPage(doc, 'Test.docx'), NotReadable); // the page checks again, whoever made the worksheet
  const slow = worked();
  assert.throws(() => safeMathml(`<mi ${'a="b" '.repeat(50_000)}`));
  assert.ok(worked() - slow < 2000);
});

test('question numbers survive interruptions, letters nest, deleted text stays out, headings keep their number', () => {
  const item = (t: string, level = 0) => p(run(t), `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="1"/></w:numPr>`);
  const doc = read(
    item('one') +
      item('part', 1) +
      item('part', 1) +
      p(run('between')) +
      item('two') +
      p(`${run('kept')}<w:del><w:r><w:delText>gone</w:delText></w:r></w:del><w:ins>${run(' added')}</w:ins>`) +
      p(run('Three'), '<w:pStyle w:val="Heading2"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'),
  );
  assert.deepEqual(words(doc), ['1. one', 'a) part', 'b) part', 'between', '2. two', 'kept added', 'heading level 2, 3. Three']);
});

test('bad files: one plain sentence or two that say what to do, as NotReadable', () => {
  const zip = (files: Record<string, string>) =>
    zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
  const start = {
    '_rels/.rels': '<Relationships xmlns="x"><Relationship Id="a" Type="x/officeDocument" Target="d.xml"/></Relationships>',
  };
  const ole = (rest = '') => strToU8(`\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1${rest}`, true);
  const cases: [string, Uint8Array, RegExp][] = [
    ['empty', new Uint8Array(), /empty.*save it/],
    ['old .doc', ole('W\0o\0r\0d\0D\0o\0c\0'), /old Word file.*Save As/],
    ['password', ole('.'.repeat(500) + [...'EncryptedPackage'].join('\0')), /password.*remove/],
    ['pdf', strToU8('%PDF-1.7 ...'), /PDF.*Word file/],
    ['pages', zip({ 'Index/Document.iwa': 'x' }), /Pages.*Export/],
    ['jpeg', strToU8('\xFF\xD8\xFF\xE0', true), /picture/],
    ['png', strToU8('\x89PNG\r\n', true), /picture/],
    ['iphone photo', strToU8('\0\0\0\x18ftypheic', true), /picture/],
    ['rich text', strToU8('{\\rtf1'), /rich text/],
    ['plain text', strToU8('hello'), /cannot be opened\. If it ends in \.docx, open it in Word/],
    ['other zip', zip({ 'a.txt': 'hi' }), /not a Word file/],
    ['a spreadsheet', zip({ ...start, 'd.xml': '<workbook/>' }), /not a Word file/],
    ['cut short', makeDocx().slice(0, 3000), /damaged/],
    ['broken xml', zip({ ...start, 'd.xml': '<w:document xmlns:w="w"><w:body>' }), /damaged/],
    ['entity tricks', zip({ ...start, 'd.xml': '<!DOCTYPE a [<!ENTITY b "c">]><a>&b;</a>' }), /damaged/],
    ['unzips too big', zipSync({ 'd.xml': new Uint8Array(201 * 1024 * 1024) }, { level: 1 }), /too large/],
    ['over the size limit', new Uint8Array(MAX_FILE + 1), /over 50 MB/],
    ['no words', makeDocx(p('')), /no text/],
    ['a scan pasted in', makeDocx(p(image(1, 'Scan', 7, 9))), /pictures but no text/],
  ];
  for (const [name, bytes, says] of cases) {
    assert.throws(
      () => readDocx(bytes, DOMParser),
      (e: Error) => e instanceof NotReadable && says.test(e.message) && !/[–—·]/.test(e.message),
      name,
    );
  }
});

test('30 pages are heard and checked well within a second, so the page can do it again after every fix', () => {
  const body = /<w:body>(.*)<w:sectPr>/s.exec(strFromU8(unzipSync(makeDocx())['word/document.xml']))![1];
  const packet = read(body.repeat(30));
  assert.equal(packet.blocks.length, 30 * read().blocks.length);
  const time = () => {
    const start = worked();
    review(packet);
    packet.blocks.forEach((block) => hear(block));
    return worked() - start;
  };
  time(); // the first time puts every equation into words
  // It took about 90 ms on a Mac that was busy with other things. The rest is room for slower computers.
  assert.ok(Math.min(...Array.from({ length: 5 }, time)) < 1000);
});
