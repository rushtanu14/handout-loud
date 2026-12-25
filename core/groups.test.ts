// What one press may put right, and what stays with the teacher. That nothing falls between the two is proved for random
// worksheets in properties.test.ts.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { boxesOf } from './boxes.ts';
import { applyFix } from './fix.ts';
import { fromChange, groupsOf } from './groups.ts';
import { startSpeech } from './listen.ts';
import { toPage } from './page.ts';
import { readDocx } from './read-docx.ts';
import { makeDocx, p, run } from './sample.ts';

before(() => startSpeech());
const read = (body?: string) => readDocx(makeDocx(body), DOMParser);
const groups = (body?: string) => {
  const sheet = read(body);
  return groupsOf(sheet, boxesOf(sheet.blocks));
};
/** A line in which "x{2}" has a raised 2 and "v[0]" a lowered 0. */
const small = (line: string) =>
  p(
    line
      .split(/([{[][^}\]]*[}\]])/)
      .map((text) =>
        /^[{[]/.test(text)
          ? run(text.slice(1, -1), `<w:vertAlign w:val="${text[0] === '{' ? 'superscript' : 'subscript'}"/>`)
          : run(text),
      )
      .join(''),
  );

test('the sample: ten spots go with one press, four are for the teacher', () => {
  const { sure, yours } = groups();
  assert.deepEqual(
    sure.map(({ kind, spots, was, now }) => [kind, spots.length, was, now]),
    [
      [
        'boxes',
        8,
        'x equals or x equals',
        'x equals Question 1, blank 1 of 2, after x equals, edit or x equals Question 1, blank 2 of 2, after or x equals, edit',
      ],
      [
        'math',
        1,
        '1. Use the formula below to solve x2 - 5x plus 6 equals 0.',
        '1. Use the formula below to solve x squared minus 5 x plus 6 equals 0.',
      ],
      ['heading', 1, 'Part B: Reading a graph', 'heading level 2, Part B: Reading a graph'],
    ],
  );
  assert.deepEqual(
    yours.map(({ problem }) => problem.code),
    ['picture-no-description', 'needs-colour', 'needs-position', 'equation-picture'],
  );
});

test('what is heard now and then is shown from where it changes', () => {
  assert.deepEqual(groups().sure.map(fromChange), [
    { cut: '', lines: ['x equals or x equals', 'x equals Question 1, blank 1 of 2, after x equals, edit...'] },
    { cut: '... ', lines: ['to solve x2 - 5x plus 6 equals 0.', 'to solve x squared minus 5 x plus 6 equals 0.'] },
    { cut: '', lines: ['Part B: Reading a graph', 'heading level 2, Part B: Reading a graph'] },
  ]);
});

test('what the teacher left as it is goes into neither pile', () => {
  const sheet = read();
  const { sure, yours } = groupsOf(sheet, boxesOf(sheet.blocks), (line, { code }) => line === 8 || code === 'typed-math');
  assert.deepEqual(
    [sure.map(({ kind }) => kind), yours.map(({ path }) => path[0])],
    [
      ['boxes', 'heading'],
      [9, 9, 12],
    ],
  );
});

test('typed math becomes an equation without asking only where its small letters are in the file and nothing else could be meant', () => {
  for (const [line, ...heard] of [
    ['x{2} - 5x + 6 = 0', 'x squared minus 5 x plus 6 equals 0'],
    ['3{x}+1 = 27', '3 to the x-th power plus 1 equals 27'],
    ['3{x + 1} = 27', '3 raised to the x plus 1 power equals 27'],
    ['Is 2{3} · 2{4} = 2{7}?', 'Is 2 cubed times 2 to the fourth power equals 2 to the seventh power?'],
    ['v{2} = v[0]{2} + 2ad', 'v squared equals v sub 0 squared plus 2 a d'],
    ['2(x + 3){2} - 1', '2 times open paren x plus 3 close paren squared minus 1'],
    ['AB{2} + BC{2} = AC{2}', 'A B squared plus B C squared equals A C squared'],
    ['x{a+b} = x{a}x{b}', 'x raised to the a plus b power equals x to the a-th power x to the b-th power'],
    ['Volume (in cm{3})', 'Volume (in cm cubed)'],
    ['Area = 12 in{2}', 'Area equals 12 in squared'],
    ['x{2} (or y{2}).', 'x squared (or y squared).'],
    ['10{-3} m', '10 to the negative 3 power m'],
    ['It speeds up at 9.8 m/s{2}.', 'It speeds up at 9.8 m divided by s squared.'],
    ['The density is 2.7 g/cm{3}', 'The density is 2.7 g divided by cm cubed'],
    ['Give it in mol/dm{3}', 'Give it in mol divided by dm cubed'],
    ['1 N = 1 kg·m/s{2}', '1 N equals 1 kg times m divided by s squared'],
    ['Convert 101[2] to base ten.', 'Convert 101 sub 2 to base ten.'],
    ['What is a[5] if a[n] = 3n + 1?', 'What is a sub 5 if a sub n equals 3 n plus 1?'],
    ['P[1]V[1] = P[2]V[2]', 'P sub 1 V sub 1 equals P sub 2 V sub 2'],
    ['The point is (x[1], y[1]).', 'The point is ( x sub 1, y sub 1).'],
    ['Simplify sin{2} x + cos{2} x.', 'Simplify sine squared x plus cosine squared x.'],
    ['Find tan{-1}(1).', 'Find the inverse tangent of 1.'],
    ['Evaluate log[3]9.', 'Evaluate the log base 3 of 9.'],
    ['It is 36 units{2} big.', 'It is 36 units squared big.'],
    [
      'Solve x{2} + y{2} = 4 and z{2} + 1 = 5 or w{2}.',
      'Solve x squared plus y squared equals 4 and z squared plus 1 equals 5 or w squared.',
    ], // the first one takes away what the others were counted from
  ]) {
    const sheet = read(small(line));
    const { sure, yours } = groupsOf(sheet, new Map());
    assert.deepEqual([sure.map(({ kind, now }) => [kind, now]), yours], [[['math', heard[0]]], []], line);
  }
  for (const line of [
    'x^2 - 5x + 6 = 0',
    '3^x+1 = 27',
    'x^1/2',
    '√(9 + x{2})',
    'x{2}/2',
    'a/b{2}',
    'm/2s{2}',
    '|x{2}|', // a typed sign leaves open what belongs to it, unless it stands between two units
    'x2 + y{2} = 4',
    'x{2} 3',
    'x{2} <= 4',
    'x{2}--4',
    '(x + ){2}',
    '4(x + 1){2}) = 3',
    '1,000{2}',
    'Ca{2+} + x{2}',
    'v[avg] = x{2} + 1', // something was lost already, or is no math of this kind
    '40{0} + x{2}',
    '(2x + 10){0} = 90',
    'x{0} + 5',
    'x{o}',
    'in 1990{2} the war',
    'Read Amendment 14{2}.',
    'He won 3{2} games',
    'vitamin C{2} is',
    'CO{2}',
    'Na{2} + x{2}',
    'on page 12{3}',
    'x{1}',
    '5 m/s{1}', // degrees, notes and names
    'a[n+1] = 5', // the voice says the same for a[n] + 1
  ]) {
    const { sure, yours } = groups(small(line));
    assert.deepEqual([sure, yours.map(({ problem }) => problem.code)], [[], ['typed-math']], line);
  }
  for (const line of [
    '2H[2] + O[2] = 2H[2]O',
    'C[6]H[12]O[6]',
    'Ca(OH)[2]',
    'CO[2](g)',
    'Vitamin B[12] = cobalamin',
    'the F[1] generation',
    'v[avg] = 5',
  ])
    assert.deepEqual(groups(small(line)), { sure: [], yours: [] }, line); // heard as they are said
  assert.deepEqual(
    groups(small('PO[4]{3-} is an ion.')).yours.map(({ problem }) => problem.found),
    ['PO43-'],
  ); // heard as 43
  for (const look of ['<w:strike/>', '<w:color w:val="C00000"/>', '<w:u w:val="single"/>', '<w:highlight w:val="yellow"/>'])
    assert.deepEqual(
      groups(p(run('3x', look) + run('2', '<w:vertAlign w:val="superscript"/>') + run(' + 1 = 4'))).sure,
      [],
      look,
    );
});

test('an equation ends at a gap, so two of them on one line stay two, and the gap stays where it is', () => {
  const [tab, breaks] = [run('\t'), run('').replace('</w:r>', '<w:br/></w:r>')];
  const line = (...pieces: string[]) =>
    p(pieces.map((piece) => (/^<w:r>/.test(piece) ? piece : small(piece).replace(/^<w:p>|<\/w:p>$/g, ''))).join(''));
  for (const [body, ...math] of [
    [line('Solve the system:', breaks, 'x{2} + y = 7', breaks, 'x + y = 5'), 'x2 + y = 7'],
    [line('x{2} = 9', tab, 'x{2} = 16'), 'x2 = 9', 'x2 = 16'],
    [line('3', tab, 'x{2} + 5x + 6 = 0'), 'x2 + 5x + 6 = 0'],
    [line('x{2} = 9     x{2} = 16'), 'x2 = 9', 'x2 = 16'],
    [line('a. x{2} = 9 b. x{2} = 16'), 'x2 = 9', 'x2 = 16'],
    [line('1. x{2} = 9 2. x{3} = 8'), 'x2 = 9', 'x3 = 8'],
    [line('a. x{2}      b. x{3}      c. 2x'), 'x2', 'x3'],
    [line('x{2} = 4 − see page 5'), 'x2 = 4'],
  ]) {
    const sheet = read(body);
    const { sure, yours } = groupsOf(sheet, new Map());
    assert.deepEqual(
      [sure.flatMap(({ spots }) => spots.map(({ problem }) => problem!.found)).sort(), yours],
      [math.sort(), []],
      math.join(),
    );
    const words = ({ blocks: [block] }: typeof sheet) =>
      block.kind === 'table'
        ? ''
        : block.parts
            .map((part) => (part.type === 'text' ? part.text : part.type === 'math' ? part.mathml.replace(/<[^>]*>/g, '') : '?'))
            .join('');
    assert.equal(
      words(sure.flatMap(({ spots }) => spots).reduce((now, { path, fix }) => applyFix(now, path, fix!), sheet)).replace(
        / /g,
        '',
      ),
      words(sheet).replace(/ /g, ''),
      'the same letters and gaps, in the same order',
    );
  }
});

test('a minus nobody hears goes with the one press, in a group of its own, unless the dash is the number of the question', () => {
  const lines = (...all: string[]) => all.map((line) => p(run(line))).join('');
  const sheet = read(
    lines('1. 8 - 3 = ____', '2. 10 - 3 - 2 = ____', '3. 3x - 2x = 1') + small('4. 9 - x{2} = 5') + lines('Read pages 5 – 7.'),
  );
  const { sure, yours } = groupsOf(sheet, boxesOf(sheet.blocks));
  assert.deepEqual(sure.map(({ kind, spots, was, now }) => [kind, spots.length, was, now]).slice(1), [
    ['minus', 4, '1. 8 3 equals', '1. 8 minus 3 equals'],
    ['math', 1, '4. 9 - x2 equals 5', '4. 9 minus x squared equals 5'],
  ]);
  assert.deepEqual(
    yours.map(({ path, problem }) => [path[0], problem.code]),
    [[4, 'sign']],
  );
  const after = sure.flatMap(({ spots }) => spots).reduce((now, { path, fix }) => (fix ? applyFix(now, path, fix) : now), sheet);
  assert.deepEqual(
    groupsOf(after, boxesOf(after.blocks)).sure.map(({ kind }) => kind),
    ['boxes'],
  );
  assert.throws(() => applyFix(after, [0], { kind: 'minus', part: 0, from: 5 }), /no dash/);
  // "1 - 8 + 3 =" is question 1, and "5 - 1 =" is a sum.
  const codes = (...all: string[]) => {
    const { sure, yours } = groups(lines(...all));
    return [sure.flatMap(({ kind, spots }) => (kind === 'minus' ? [spots.length] : [])), yours.map(({ path }) => path[0])];
  };
  assert.deepEqual(codes('1 - 8 + 3 = ____', '2 - 4 + 9 = ____'), [[], [0, 1]]);
  assert.deepEqual(codes('5 - 1 = ____', '6 - 1 = ____', '7 - 1 = ____'), [[3], []]);
  assert.deepEqual(
    groups(small('Salt has Na{+} and Cl{-} in it.')).sure.map(({ was, now }) => [was, now]),
    [['Salt has Na plus and Cl in it.', 'Salt has Na plus and Cl minus in it.']],
  );
});

test('brackets in a sum of numbers go with the one press, and the ones in algebra are for the teacher', () => {
  for (const [line, heard] of [
    ['2 × (4 + 3) = ____', '2 times open paren 4 plus 3 close paren equals'],
    ['14 - (3 + 2) = ____', '14 minus open paren 3 plus 2 close paren equals'],
    ['1,200 ÷ (4 × 2) = ____', '1,200 divided by open paren 4 times 2 close paren equals'],
    ['(-2)(-3) = ____', 'negative 2 times negative 3 equals'],
    ['5(3) = ____', '5 times 3 equals'],
    ['What is 2 * (4 — 3)?', 'What is 2 times open paren 4 minus 3 close paren?'],
    ['Area = length × (4 + 3)', 'Area equals length times open paren 4 plus 3 close paren'],
    ['(4 + 3) × width', 'open paren 4 plus 3 close paren times width'],
    ['2 × [3 + (4 – 1)] = ____', '2 times open bracket 3 plus open paren 4 minus 1 close paren close bracket equals'],
    ['{5 - 3} × 2 = ____', 'open brace 5 minus 3 close brace times 2 equals'],
  ]) {
    const { sure, yours } = groupsOf(read(p(run(line))), new Map());
    assert.deepEqual([sure.map(({ kind, now }) => [kind, now]), yours], [[['math', heard]], []], line);
  }
  // A letter or a slash leaves other meanings open. 12 may be the number of the question, and after a blank "+ (3 + 2)" would be
  // heard as "positive".
  for (const line of [
    'Expand 3(x + 2).',
    'Expand 3[x + 2].',
    'f(-3) = ____',
    '(4 + 3)/7 = ____',
    '2 x (4 + 3) = ____',
    '12 (3 + 4) = ____',
    '____ + (3 + 2) = 10',
  ])
    assert.deepEqual(
      [
        groups(p(run(line))).sure.filter(({ kind }) => kind !== 'boxes'),
        groups(p(run(line))).yours.map(({ problem }) => problem.code),
      ],
      [[], ['typed-math']],
      line,
    );
});

test('a formula in words keeps its minus signs, its bars and the brackets that change it', () => {
  const signs = (line: string) =>
    groups(p(run(line))).yours.flatMap(({ problem }) =>
      problem.code === 'sign' ? [problem.ready!.map(({ line }) => line)] : problem.code === 'no-place' ? [] : [[problem.code]],
    );
  const [open, close] = ['left parenthesis', 'right parenthesis'];
  for (const [line, ready] of [
    ['Speed = distance ÷ (time 2 – time 1)', `Speed = distance ÷ ${open} time 2 minus time 1 ${close}`],
    ['Percent change = (new - old) / old x 100', `Percent change = ${open} new minus old ${close} / old x 100`],
    [
      'Percent error = |measured – accepted| ÷ accepted × 100',
      'Percent error = start absolute value measured minus accepted end absolute value ÷ accepted × 100',
    ],
    ['Perimeter = 2 × (length + width)', `Perimeter = 2 × ${open} length + width ${close}`],
    ['Perimeter = 2(length + width)', `Perimeter = 2 ${open} length + width ${close}`],
    ['Density = mass ÷ (length × width × height)', `Density = mass ÷ ${open} length × width × height ${close}`],
    ['Take (last speed – first speed) ÷ time.', `Take ${open} last speed minus first speed ${close} ÷ time.`],
    ['Profit = income – cost – tax', 'Profit = income minus cost minus tax'],
    ['Final price = price + (price × 0.08) – coupon', 'Final price = price + (price × 0.08) minus coupon'],
    ['(3 apples + 2 apples) × 4 = 20', `${open} 3 apples + 2 apples ${close} × 4 = 20`],
    ['(★ + 5) × 2 = 14', `${open} star + 5 ${close} × 2 = 14`],
    ["(6' + 4') × 2 = 20", `${open} 6 feet + 4 feet ${close} × 2 = 20`],
  ])
    assert.deepEqual(
      signs(line).map(([likeliest]) => likeliest),
      [ready],
      line,
    );
  // Here the brackets change nothing, or the dash is only a pause.
  for (const line of [
    'Average = (sum of numbers) ÷ (how many)',
    'Total cost = (adult tickets × $8) + (child tickets × $5)',
    'Red + (blue + yellow) = brown',
    'Tax = (price × 0.08) + 2',
    'Bring snacks (chips + dip) / drinks',
    'Group work – (pens + paper)',
    'Do problems 1-5 (odd + even)',
    'Force = mass × acceleration – learn it',
    'Density = mass ÷ volume – units: g/mL',
    '1 foot = 12 inches – learn it',
    'Name: Ana | Date – Period | Room',
    'Vocabulary (noun – person, place, or thing) × 5',
    'Read (pages 3 – end) / discuss',
  ])
    assert.deepEqual(signs(line), [], line);
});

test('a ratio gets its real sign and an analogy its words, with the one press', () => {
  const press = (...all: string[]) =>
    groups(all.map((line) => p(run(line))).join('')).sure.flatMap(({ kind, spots, now }) =>
      kind === 'boxes' ? [] : [[kind, spots.length, now]],
    );
  for (const [line, kind, count, now] of [
    ['Simplify the ratio 12:16.', 'ratio', 1, 'Simplify the ratio 12 ratio 16.'],
    ['3:4 = x:12', 'ratio', 2, '3 ratio 4 equals x ratio 12'],
    ['The angles have the ratio 1:2:3.', 'ratio', 2, 'The angles have the ratio 1 ratio 2 ratio 3.'],
    ['The map has a scale of 1 : 50,000.', 'ratio', 1, 'The map has a scale of 1 ratio 50,000.'],
    ['5 : 8', 'ratio', 1, '5 ratio 8'],
    ['Scale: 1 cm : 5 km', 'ratio', 1, 'Scale: 1 cm ratio 5 km'],
    ['AB : BC = 3 : 5', 'ratio', 2, 'AB ratio BC equals 3 ratio 5'],
    ['1. puppy : dog :: kitten : cat', 'analogy', 1, '1. puppy is to dog as kitten is to cat'],
    ['hot:cold::up:down', 'analogy', 1, 'hot is to cold as up is to down'],
    ['3:4 :: 6:8', 'analogy', 1, '3 is to 4 as 6 is to 8'],
  ] as const)
    assert.deepEqual(press(line), [[kind, count, now]], line);
  // Under words about ratios "12:16" is no time, and under words about clocks "3 : 40" is one.
  assert.deepEqual(
    [press('Simplify each ratio.', '12:16', '8:20'), press('Draw each time on a clock.', '12:16', '3 : 40')],
    [[['ratio', 2, '12 ratio 16']], []],
  );
  for (const line of [
    'School starts at 8:15.',
    'Read John 3:16.',
    'Final score 3 : 2',
    '1 : 5 + 3 = 8',
    'Question 3 : 4 points',
    '90 : A',
    'Word : Meaning',
    'Given: x = 5  Find: y',
    'The scale is due at 3:15.',
    'std::cout',
    'Read Genesis 1:1-5.',
    'Psalm 23:1',
    'Work 1:1 with a partner.',
    'numbers[1:3]',
    'We won 5:3.',
    'Ratio: a comparison of two numbers',
    'The movie lasts 1:45:30.',
  ]) {
    const { sure, yours } = groups(p(run(line)));
    assert.deepEqual(
      [sure.filter(({ kind }) => kind !== 'boxes'), yours.filter(({ problem }) => problem.code !== 'no-place')],
      [[], []],
      line,
    );
  }
  // These may mean something else, so the teacher is asked, with the words ready.
  for (const [line, ready] of [
    ['Mix the paint 2:1.', 'Mix the paint 2 to 1.'],
    ['Is 3:4 the same as 6:8?', 'Is 3 to 4 the same as 6 to 8?'],
    ['3 cats : 4 dogs', '3 cats to 4 dogs'],
    ['The plants were 9:3:3:1.', 'The plants were 9 to 3 to 3 to 1.'],
    ['What is the ratio of boys : girls?', 'What is the ratio of boys to girls?'],
    ['Due: Monday :: Period: 3', 'Due is to Monday as Period is to 3'],
  ])
    assert.deepEqual(
      groups(p(run(line)))
        .yours.filter(({ problem }) => problem.code !== 'no-place')
        .map(({ problem }) => [problem.code, problem.ready![0].line]),
      [['sign', ready]],
      line,
    );
});

test('long division as it is typed gets its words, and an ion its minus, with the one press', () => {
  const press = (...all: string[]) =>
    groups(all.map((line) => p(run(line))).join('')).sure.flatMap(({ kind, spots, now }) =>
      kind === 'boxes' ? [] : [[kind, spots.length, now]],
    );
  for (const [lines, kind, count, now] of [
    [['1. 4)128'], 'division', 1, '1. 128 divide by 4'],
    [['7 ) 84'], 'division', 1, '84 divide by 7'],
    [['a) 5)65   b) 3)27'], 'division', 1, 'a) 65 divide by 5 b) 27 divide by 3'],
    [['Divide.', '12)144'], 'division', 1, '144 divide by 12'],
    [['6)72', '8)56', '9)81'], 'division', 3, '72 divide by 6'],
    [['Which is an anion, K+ or Br-?'], 'minus', 1, 'Which is an anion, K plus or Br minus?'],
  ] as const)
    assert.deepEqual(press(...lines), [[kind, count, now]], lines[0]);
  for (const lines of [
    ['4) 128 is even'],
    ['4)128 + 5 = 133'],
    ['1)45', '2)67', '3)81'],
    ['12)144'],
    ['(3)(4)'],
    ['Did you get an A+ or a B-?'],
    ['Blood type O-'],
    ['What does un- mean?'],
    ['Wait... what?'],
    ['2, 4, 6, ...'],
  ]) {
    const { sure, yours } = groups(lines.map((line) => p(run(line))).join(''));
    assert.deepEqual(
      [sure.filter(({ kind }) => !/^(?:boxes|math)$/.test(kind)), yours.filter(({ problem }) => problem.code !== 'no-place')],
      [[], []],
      lines[0],
    );
  }
});

test('a bold line becomes a heading without asking only where it can be nothing else', () => {
  const bold = (text: string) => p(run(text, '<w:b/>'));
  const real = (line: string, level: number) => p(run(line), `<w:pStyle w:val="Heading${level}"/>`);
  const [title, text] = [real('Rivers', 1), p(run('A river runs to the sea.'))];
  /** The lines that one press makes headings, with their levels, and the ones the teacher decides about. */
  const headings = (body: string) => {
    const { sure, yours } = groups(body);
    return [
      sure.flatMap(({ kind, spots }) =>
        kind === 'heading' ? spots.map(({ path, fix }) => [path[0], (fix as { level: number }).level]) : [],
      ),
      yours.map(({ path }) => path[0]),
    ];
  };
  for (const line of ['Part B', 'Word Bank', 'Part 2: Reading a map', 'Study Guide', 'How Plants Grow', 'Grade 5 Math Review'])
    assert.deepEqual(headings(title + bold(line) + text), [[[1, 2]], []], line);
  for (const line of [
    'Directions:',
    '1) Solve for x',
    'T   F',
    'x = 5',
    'Read the passage',
    'Match each word with its meaning',
    'mitochondria',
  ])
    assert.deepEqual(headings(title + bold(line) + text), [[], [1]], line);
  for (const line of ['Name:', 'Name   Date', 'Total points:', 'Answer', 'Directions: Read each question', 'Show all your work'])
    assert.deepEqual(headings(title + bold(line) + text), [[], []], line); // no heading, so no spot
  // A name, a caption, a date, a rule and two things side by side may be more than a heading, and so may one of the choices under
  // a question.
  for (const line of [
    'Mrs. Johnson, Room 12',
    'by Gary Paulsen',
    'Figure 1: The water cycle',
    'Table A',
    'Due Friday, May 3',
    'October 5, 2026',
    'Calculators are not allowed',
    'No talking',
    'Mitosis\tMeiosis',
  ])
    assert.deepEqual(headings(title + bold(line) + text), [[], [1]], line);
  // "Part 1: Vocabulary" in bold and then its points. With an order after it the teacher decides, and a word bank is no title.
  assert.deepEqual(headings(title + p(run('Part 1: Vocabulary ', '<w:b/>') + run('(1 pt each)')) + text), [[[1, 2]], []]);
  assert.deepEqual(headings(title + p(run('Part 4: Choices.', '<w:b/>') + run(' Type the best answer.')) + text), [[], [1]]);
  assert.deepEqual(headings(title + bold('Word bank: iron, salt, gold') + text), [[], []]);
  for (const line of ['Friday Quiz', 'Map Skills', 'What Is Matter', 'The Sun and the Moon', 'Lesson 3-4'])
    assert.deepEqual(headings(title + bold(line) + text), [[[1, 2]], []], line);
  const [ask, shark, trout, next] = ['1. Which one is a mammal?', 'Shark', 'Trout', '2. What is a cell?'].map((line) =>
    p(run(line)),
  );
  for (const [body, line] of [
    [shark + bold('Whale') + trout, 3],
    [bold('Whale') + shark + trout, 2],
    [shark + trout + bold('Whale'), 4],
  ] as const)
    assert.deepEqual(headings(title + ask + body + next), [[], [line]]);
  assert.deepEqual(headings(title + ask + shark + trout + bold('Part B') + next), [[[4, 2]], []]);
  assert.deepEqual(headings(title + p(run('Name: ____ Date: ____')) + bold('Word Sort') + shark + trout), [[[2, 2]], []]);
  // It stands over something, and a list of bold words does not. The title has nothing above it but the line for the name.
  assert.deepEqual(headings(title + bold('Atom') + bold('Cell') + bold('Nucleus') + text), [[], [1, 2, 3]]);
  assert.deepEqual(headings(title + text + bold('Good luck')), [[], [2]]);
  assert.deepEqual(headings(p(run('Name: ____ Date: ____')) + bold('Unit 4 Review') + bold('Part A') + text), [
    [
      [1, 1],
      [2, 2],
    ],
    [],
  ]);
  assert.deepEqual(headings(text + bold('Part B') + text), [[], [1]]);
  assert.deepEqual(headings(bold('Part A') + title + text), [[], [0]]);
  // "Part B" goes where the real "Part A" is, also after a deeper heading.
  assert.deepEqual(headings(real('Part A', 1) + text + bold('Part B: Maps') + text), [[[2, 1]], []]);
  assert.deepEqual(headings(title + real('Part A', 2) + real('Words', 3) + text + bold('Part B') + text), [[[4, 2]], []]);
});

test('the boxes: one number everywhere, whatever they are for', () => {
  const cell = (inner: string) => `<w:tc>${inner}</w:tc>`;
  const row = (...cells: string[]) => `<w:tr>${cells.map(cell).join('')}</w:tr>`;
  const table = `<w:tbl>${row(p(run('Time')), p(run('Speed')))}${row(p(run('1')), p(''))}${row(p(run('2')), p(run('____ m/s')))}</w:tbl>`;
  const sheet = read(
    p(run('Name: ____ Date: ____')) +
      p(run('1. Why did it stop?')) +
      p('') +
      p('') +
      p(run('2. It was ____ and ____.')) +
      table +
      `<w:tbl>${row(p(run('3. Why? ____')) + table)}</w:tbl>`,
  );
  const boxes = boxesOf(sheet.blocks);
  const [{ spots, was, now }] = groupsOf(sheet, boxes).sure;
  assert.deepEqual(
    spots.map(({ path }) => path),
    [[0], [0], [1], [2], [2], [3, 1, 1], [3, 2, 1, 0], [4, 0, 0, 0], [4, 0, 0, 1, 1, 1], [4, 0, 0, 1, 2, 1, 0]],
  );
  assert.equal([...boxes.values()].flat().length, spots.length);
  assert.equal(toPage(sheet, 'Test.docx').match(/<(?:input|textarea)[^>]* aria-label=/g)!.length, spots.length);
  assert.deepEqual([was, now], ['1. Why did it stop?', '1. Why did it stop? Answer to 1. Why did it stop? edit, multi line']);
  // In a table the row is what is heard.
  assert.deepEqual(
    groups(table).sure.map(({ was, now }) => [was, now]),
    [
      [
        'row 2, Time, column 1, 1, Speed, column 2, blank',
        'row 2, Time, column 1, 1, Speed, column 2, Speed where Time is 1, table 1, row 2, edit, multi line',
      ],
    ],
  );
});
