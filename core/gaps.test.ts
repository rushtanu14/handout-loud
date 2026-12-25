// Gaps that may be nothing: which lines the teacher is asked about, and what each answer gives. What is a blank for sure is
// tested in engine.test.ts.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { boxesOf } from './boxes.ts';
import { applyFix } from './fix.ts';
import { groupsOf } from './groups.ts';
import { review, startSpeech } from './listen.ts';
import { withoutSpace } from './questions.ts';
import { readDocx } from './read-docx.ts';
import { M, makeDocx, p, run } from './sample.ts';
import type { TextBlock, Worksheet } from './types.ts';
import { writeDocx } from './write-docx.ts';

before(() => startSpeech());
const GAP = ' '.repeat(10);
const sheet = (...lines: string[]) => makeDocx(lines.map((line) => (line.startsWith('<') ? line : p(run(line)))).join(''));
const read = (bytes: Uint8Array<ArrayBuffer>) => readDocx(bytes, DOMParser);
/** The questions of a worksheet: which line, and the words with the gaps. */
test('a name stays a name when the math beside it becomes an equation', () => {
  const sheet = readDocx(makeDocx(p(run('Use v_th for 2 × (4 + 3) = 14. ____'))), DOMParser);
  const math = groupsOf(sheet, boxesOf(sheet.blocks)).sure.flatMap(({ spots }) =>
    spots.flatMap(({ path, fix }) => (fix?.kind === 'equation' ? [{ path, fix }] : [])),
  );
  assert.equal(math.length, 1);
  assert.deepEqual([asked(sheet), asked(applyFix(sheet, math[0].path, math[0].fix))], [[], []]);
});

const asked = (w: Worksheet) =>
  review(w).blocks.flatMap(({ problems }, i) => problems.flatMap(({ code, found }) => (code === 'gap' ? [[i, found]] : [])));
const names = ({ blocks }: Worksheet) => [...boxesOf(blocks).values()].flat().map(({ name }) => name);

test('a "_" in a word, and a wide gap inside a sentence or a sum: one question for each line', () => {
  for (const [line, found] of [
    ['c_t   d_g   f_sh', 'c_t   d_g   f_sh'],
    ['The c_t sat on the m_t.', 'c_t sat on the m_t.'],
    ['2. Write the missing letters: b__k', 'b__k'],
    ['c_ _t', 'c_ _t'],
    ['appl_', 'appl_'],
    ['Yes_ No_', 'Yes_ No_'],
    ['3x_ = 12', '3x_'],
    ['4_7 > 450', '4_7'],
    ['__H₂ + __O₂ → __H₂O', '__H₂ + __O₂ → __H₂O'],
    ['Tom is ( ) than me.', 'is ( ) than'],
    ['The sun is a star. ( )', 'star. ( )'],
    [`Water boils at${GAP}degrees and freezes at${GAP}degrees.`, `at${GAP}degrees and freezes at${GAP}degrees.`],
    [`The capital of France is${GAP}.`, `is${GAP}.`],
    [`${GAP}is the largest planet.`, `${GAP}is`],
    [`Tom${GAP}(go) to school.`, `Tom${GAP}(go)`],
    [`My sister went${GAP}the store.`, `went${GAP}the`],
    [`The${GAP}War began in 1861.`, `The${GAP}War`],
    [`5 +${GAP}= 12`, `+${GAP}=`],
    [`Area =${GAP}cm²`, `=${GAP}cm²`],
    ['He … (go) to school.', 'He … (go)'],
    ['Tom is ... than me.', 'is ... than'],
    ['The capital of France is …', 'is …'],
    ['5 + … = 12', '+ … ='],
    ['Water boils at\t\tdegrees.', 'at\t\tdegrees.'],
    ['Area =\tcm²', '=\tcm²'],
    ['Heat\tThe mass is\tkg.', 'is\tkg.'],
  ])
    assert.deepEqual(asked(read(sheet('Quiz', line))), [[1, found]], line);
});

test('names, typed subscripts, pauses and spaces that lay out the page are no gaps', () => {
  for (const line of [
    'a_n = 3n + 1',
    'F_net = ma',
    'x_1 and x_2',
    'Open unit_4 now.',
    'The variable first_name holds a name.',
    'Write __init__ first.',
    'Open a_b.docx.',
    'See www.school.edu/c_t or http://school.edu/b_d.',
    'Mail j_t@school.edu.',
    'Run print_str(5).',
    'f( ) is a call.',
    'Wait … what',
    'He said … and left.',
    '1 + 2 + … = 10',
    '1, 2, 3, …, 10',
    `Reading Quiz${GAP}Name: ____`,
    'a) ____     b) ____',
    'm = ____     b = ____',
    `nucleus${GAP}membrane${GAP}cytoplasm`,
    `Nucleus${GAP}controls the cell.`,
    'A verb is an action word.     T     F',
    'Circle one:   bear     moose     beaver.',
    '____ 1. abate            a. to become less strong',
    '5     3     9     1',
    '3 m = ____ cm     5 m = ____ cm',
    `7 × 8 =${GAP}6 × 9 =`,
    'to     too     two',
    'in front of     next to     behind',
    `Chapter 3${GAP}(pages 4 to 9)`,
    `${GAP}The cat sat on the mat.`,
    `box${GAP}= caja`,
    `Speed = 5 m/s${GAP}time = 3 s`,
    'I am\tyo soy',
    'A\tthe heart pumps blood.',
    'The nucleus\tcontrols the cell.',
    'Mass of\tcar (kg)',
    '5 + 3 =\t6 + 2 =',
  ])
    assert.deepEqual(asked(read(sheet('Quiz', line))), [], line);
  // The box after a line is the place for a gap at its end.
  assert.deepEqual(asked(read(sheet('True or false?', '1. The sun is a star. ( )', '2. The capital of France is …'))), []);
  // What stands beside a math sign in one line is a name in every line, but a sheet about words has no names.
  assert.deepEqual(asked(read(sheet('What is v_f?', 'v_f = v_i + 9', 'Count the vowels in my_str.', 'my_str = "abc"'))), []);
  assert.deepEqual(
    [asked(read(sheet('Quiz', 'umb_ella'))), asked(read(sheet('Write the missing letters.', 'umb_ella', 'c_t = cat')))],
    [
      [],
      [
        [1, 'umb_ella'],
        [2, 'c_t'],
      ],
    ],
  );
  // One word that can be no name, and the others are none either. "x_1" and the name of a file say nothing about that.
  assert.deepEqual(
    [asked(read(sheet('Quiz', 'umb_ella', 'c_t'))), asked(read(sheet('Quiz', 'first_name', 'x_1', 'hw_3.docx')))],
    [
      [
        [1, 'umb_ella'],
        [2, 'c_t'],
      ],
      [],
    ],
  );
});

test('a story with many gaps is one question, and one answer gives every gap a box, also "ev_ryone", which could be a name by itself', () => {
  const was = read(sheet('Quiz', 'The c_t sat on the m_t. The b_rds sang in the tr__s until ev_ryone went h_me.'));
  const [{ path, problem }] = groupsOf(was, boxesOf(was.blocks)).yours;
  assert.deepEqual(asked(was), [[1, 'c_t sat on the m_t. The b_rds sang in the tr__s until ev_ryone went h_me.']]);
  const now = applyFix(was, path, { kind: 'blanks', blanks: problem.blanks! });
  assert.deepEqual([asked(now), names(now).length], [[], 6]);
  // The questions about other lines stay, whichever is answered first.
  assert.deepEqual(asked(applyFix(read(sheet('Quiz', 'c_t', 'umb_ella')), [1], { kind: 'blanks', blanks: [[0, 'c___t']] })), [
    [2, 'umb_ella'],
  ]);
});

test('"Yes, a blank" makes every gap of the line a blank, also in the Word copy, and takes the box that stood in for them', () => {
  const small = (n: string) => run(n, '<w:vertAlign w:val="subscript"/>');
  const bytes = sheet(
    'Write the missing letters.',
    'The c_t sat on the m_t.',
    '1. b__k',
    '2. Water boils at\tdegrees.',
    `<w:p>${run('3. __H')}${small('2')}${run(' + __O')}${small('2')}${run(' → __H')}${small('2')}${run('O')}</w:p>`,
  );
  const was = read(bytes);
  assert.deepEqual(names(was), ['Answer to Write the missing letters.', 'Answer to 1. b__k', 'Answer to 3. __H2 + __O2 → __H2O']);
  assert.deepEqual(withoutSpace(was.blocks), [3]);
  const { yours } = groupsOf(was, boxesOf(was.blocks));
  assert.deepEqual(
    yours.map(({ path, problem }) => [path, problem.code]),
    [
      [[1], 'gap'],
      [[2], 'gap'],
      [[3], 'gap'],
      [[4], 'gap'],
    ],
  );
  const steps = yours.map(({ path, problem }) => ({ path, fix: { kind: 'blanks' as const, blanks: problem.blanks! } }));
  const now = steps.reduce((w, { path, fix }) => applyFix(w, path, fix), was);
  assert.deepEqual([asked(now), withoutSpace(now.blocks)], [[], []]);
  assert.deepEqual(names(now), [
    'Blank 1 of 2, after The c',
    'Blank 2 of 2, after t sat on the m',
    'Question 1, after b',
    'Question 2, after Water boils at',
    'Question 3, blank 1 of 3, before H2 +',
    'Question 3, blank 2 of 3, after H2 +',
    'Question 3, blank 3 of 3, after O2 →',
  ]);
  const copy = writeDocx(bytes, steps, DOMParser);
  assert.deepEqual([copy.left, names(read(copy.bytes))], [[], names(now)]);
  assert.deepEqual(
    (read(copy.bytes).blocks as TextBlock[]).map(({ parts }) =>
      parts.map((part) => (part.type === 'blank' ? `‹${part.raw}›` : part.type === 'text' ? part.text : '')).join(''),
    ),
    [
      'Write the missing letters.',
      'The c‹___›t sat on the m‹___›t.',
      '1. b‹______›k',
      '2. Water boils at ‹____› degrees.',
      '3. ‹______›H2 + ‹______›O2 → ‹______›H2O',
    ],
  );

  // An equation between two gaps stays as it is.
  const y = sheet('Quiz', `<w:p>${run(`Here y is${GAP}when `)}${M.math(M.r('x'))}${run(` is${GAP}.`)}</w:p>`);
  const [{ path, problem }] = groupsOf(read(y), boxesOf(read(y).blocks)).yours;
  const both = writeDocx(y, [{ path, fix: { kind: 'blanks', blanks: problem.blanks! } }], DOMParser);
  assert.deepEqual(
    [both.left, names(read(both.bytes))],
    [[], ['Blank 1 of 2, after Here y is', 'Blank 2 of 2, after when x is']],
  );
});
