import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { boxesOf } from './boxes.ts';
import { applyFix } from './fix.ts';
import { startSpeech } from './listen.ts';
import { marksOf } from './marks.ts';
import { readDocx } from './read-docx.ts';
import { makeDocx, p, run, style } from './sample.ts';

before(() => startSpeech());

const cell = (text: string) =>
  `<w:tc>${text
    .split('\n')
    .map((line) => p(line && run(line)))
    .join('')}</w:tc>`;
const table = (...rows: string[][]) => `<w:tbl>${rows.map((row) => `<w:tr>${row.map(cell).join('')}</w:tr>`).join('')}</w:tbl>`;
const bold = (text: string) => p(run(text, '<w:b/>'));
/** "## Chapter 1" is a heading of level 2. */
const line = (text: string) =>
  text.startsWith('<w:')
    ? text
    : text.startsWith('#')
      ? p(run(text.replace(/^#+ /, '')), style(`Heading${text.indexOf(' ')}`))
      : p(run(text));
function marked(...lines: string[]) {
  const { blocks } = readDocx(makeDocx(lines.map(line).join('')), DOMParser);
  const boxes = boxesOf(blocks);
  const marks = marksOf(blocks, boxes);
  return [...boxes.values()].flat().map((box) => ({ name: box.name, ...marks.get(box)! }));
}
/**
 * The boxes of the second version that get an answer of the first one: "2 from 3" is the second box with the answer of the third.
 */
function back(was: string[], now: string[]) {
  const [first, second] = [marked(...was), marked(...now)];
  for (const version of [first, second])
    assert.equal(new Set(version.map(({ mark }) => mark)).size, version.length, 'every box has a mark of its own');
  return second
    .flatMap(({ mark }, i) => {
      const from = first.findIndex((box) => box.mark === mark);
      return from < 0 ? [] : [from === i ? `${i + 1}` : `${i + 1} from ${from + 1}`];
    })
    .join(', ');
}

const FIVE = [
  '1. Solve 2x = 8. x = ____',
  '2. Solve 3x = 15. x = ____',
  '3. Solve x + 4 = 10. x = ____',
  '4. Why do we check an answer?',
  '5. What does the slope tell you?',
];

test('an answer goes with its question, whatever number that has now', () => {
  assert.equal(back(FIVE, FIVE), '1, 2, 3, 4, 5');
  const without2 = [
    '1. Solve 2x = 8. x = ____',
    '2. Solve x + 4 = 10. x = ____',
    '3. Why do we check an answer?',
    '4. What does the slope tell you?',
  ];
  assert.equal(back(FIVE, without2), '1, 2 from 3, 3 from 4, 4 from 5');
  assert.equal(back(without2, FIVE), '1, 3 from 2, 4 from 3, 5 from 4');
  assert.equal(
    back(FIVE, [FIVE[2].replace('3', '1'), FIVE[1], FIVE[0].replace('1', '3'), FIVE[3], FIVE[4]]),
    '1 from 3, 2, 3 from 1, 4, 5',
  );
  assert.equal(back(FIVE, FIVE.with(1, '2. Solve 3x = 12. x = ____')), '1, 3, 4, 5');
  assert.equal(back(FIVE, FIVE.with(1, '2. Solve 3x = 15. x = ____ or x = ____')), '1, 4 from 3, 5 from 4, 6 from 5');
});

test('a new title or a new day to hand it in changes no question', () => {
  const sheet = (title: string, day: string) => [`# ${title}`, 'Name: ____  Date: ____', `Show your work. Due ${day}.`, ...FIVE];
  assert.equal(back(sheet('Motoin', 'Monday'), sheet('Motion', 'Tuesday')), '1, 2, 3, 4, 5, 6, 7');
  assert.equal(back(['# Motion', bold('Due Monday'), ...FIVE], ['# Motion', bold('Due Tuesday'), ...FIVE]), '1, 2, 3, 4, 5');
});

test('the headings over a question are a part of it, but not the title of the worksheet', () => {
  const log = (...headings: string[]) => [...headings, 'Who is in this chapter?', 'What happens at the end?'];
  const [was, now] = [1, 2].map(
    (n) =>
      (more: string, title = '# Reading log') =>
        log(title, more.replace('?', String(n))),
  );
  assert.equal(marked(...was('## Chapter ?')).length, 2);
  for (const heading of ['## Chapter ?', '# Chapter ?', bold('Chapter ?')])
    assert.equal(back(was(heading), now(heading)), '', heading);
  assert.equal(
    back(was(bold('Chapter ?'), bold('Reading log')), now(bold('Chapter ?'), bold('Reading log'))),
    '',
    'a sheet without one real heading',
  );
  assert.equal(
    back(log('# Reading log', '## Chapter 1', '### At home'), log('# Reading log', '## Chapter 2', '### At home')),
    '',
    'two headings up',
  );
  assert.equal(back(was('## Chapter ?'), was('## Chapter ?', '# My reading log')), '1, 2');
  assert.equal(back(was(bold('Chapter ?')), was('## Chapter ?')), '1, 2', 'the teacher made it a real heading');
  const parts = ['# Metals', '## Part A', 'What is iron?', '## Part B', 'What is tin?'];
  assert.equal(back(parts, parts.with(1, '## Warm up')), '2');
});

test('what stands above the numbers goes for all of them', () => {
  const words = ['1. hot ____', '2. big ____'];
  assert.equal(back(['# Write the opposite', ...words], ['# Write a word that rhymes', ...words]), '');
  assert.equal(back(['Write the opposite.', ...words], ['Write a word that rhymes.', ...words]), '');
  assert.equal(
    back(
      ['1. cold ____', 'Now write the opposite.', '2. hot ____', '3. big ____'],
      ['1. cold ____', 'Now write a rhyme.', '2. hot ____', '3. big ____'],
    ),
    '',
  );
  const car = (km: number) => [`A car drives ${km} km in 2 hours.`, '1. How fast is it?', '2. How long does it take for 300 km?'];
  assert.equal(back(car(120), car(240)), '');
});

test('a part belongs to its question, and to the parts before it', () => {
  const parts = (km: number, last = 'c) Is that legal?') => [
    `3. A car drives ${km} km in 2 hours.`,
    'a) How fast is it?',
    'b) How long does it take for 300 km?',
    last,
  ];
  assert.equal(marked(...parts(120)).length, 3);
  assert.equal(back(parts(120), parts(120).with(0, '7. A car drives 120 km in 2 hours.')), '1, 2, 3');
  assert.equal(back(parts(120), parts(240)), '');
  assert.equal(back(parts(120), parts(120, 'c) Is that safe?')), '1, 2');
  assert.equal(
    back(
      ['3. A car drives 120 km.', '3a) How fast is it? ____', '3b) Why? ____'],
      ['3. A car drives 240 km.', '3a) How fast is it? ____', '3b) Why? ____'],
    ),
    '',
  );
  assert.equal(
    back(['1. Is 7 prime? ____', '2. How do you know?'], ['1. Is 9 prime? ____', '2. How do you know?']),
    '',
    'a question about the one before it',
  );
  assert.equal(
    back(['1. Is 7 prime? ____', 'Give an example: ____'], ['1. Is 9 prime? ____', 'Give an example: ____']),
    '',
    'a line without a number',
  );
});

test('what there is to choose from is a part of the question', () => {
  const choices = (b: string) => ['1. Which one is a mammal? ____', 'A. the cat', `B. ${b}`, '2. What is iron?'];
  assert.equal(back(choices('the frog'), choices('the dog')), '2');
});

test('a question that is on the page twice only gets its answer when nothing above it changed', () => {
  const twice = ['1. Is 7 prime?', '2. Name a color.', '3. Is 9 prime?', '4. Name a color.'];
  assert.equal(back(twice, twice), '1, 2, 3, 4');
  assert.equal(back(twice, twice.with(2, '3. Is 11 prime?')), '1, 2');
  assert.equal(back(twice, twice.slice(0, 3)), '1, 3');
  assert.equal(back(twice.slice(0, 3), twice), '1, 3');
});

test('"No boxes here" moves no answer into the next box', () => {
  const sheet = readDocx(makeDocx(['1. Draw the cell, then name it.', table(['']), table([''])].map(line).join('')), DOMParser);
  const marks = (blocks: typeof sheet.blocks) => Array.from(marksOf(blocks, boxesOf(blocks)).values(), ({ mark }) => mark);
  const [, second] = marks(sheet.blocks);
  assert.deepEqual(marks(applyFix(sheet, [1], { kind: 'answer-space', lines: null }).blocks), [second]);
});

test('in a table the row and the names of its columns decide', () => {
  const metals = (...rows: string[][]) => [
    '1. Fill in the table.',
    table(['Metal', 'Symbol', 'Use'], ...rows),
    '2. What is a metal?',
  ];
  const [iron, gold, tin] = ['Iron', 'Gold', 'Tin'].map((metal) => [metal, '', '']);
  assert.equal(back(metals(iron, gold), metals(iron, tin, gold)), '1, 2, 5 from 3, 6 from 4, 7 from 5');
  assert.equal(back(metals(iron, gold), metals(iron, tin)), '1, 2, 5');
  assert.equal(
    back(['Warm up: ____', table(['Iron', '']), 'Use your book.'], ['Warm up: ____', table(['Iron', ''])]),
    '2',
    'a line above a table reads the same as the row in it',
  );
  assert.equal(
    back(
      ['1. Fill in the table for y = 2x.', table(['x', 'y'], ['3', ''])],
      ['1. Fill in the table for y = 5x.', table(['x', 'y'], ['3', ''])],
    ),
    '',
  );
  const side = (left: string) => [table([`1. ${left} ____`, '2. Add 5 and 8. ____'])];
  assert.equal(marked(...side('Add 1 and 2.')).length, 2);
  assert.equal(back(side('Add 1 and 2.'), side('Add 1 and 3.')), '2', 'questions side by side');
});

test('a line on a list of answers belongs to a question somewhere above', () => {
  const list = (second: string) => ['1. What is iron?', `2. ${second}`, 'Answers', '1. ____', '2. ____'];
  assert.deepEqual(
    marked(...list('What is tin?')).map(({ name }) => name),
    ['Answer to 1. What is iron?', 'Question 1', 'Question 2'],
  );
  assert.equal(back(list('What is tin?'), list('What is salt?')), '1');
  const rivers = (first: string) => [
    'Rivers',
    `1. ${first}`,
    '2. What is a delta?',
    '3. Why do rivers flood?',
    'Answers',
    '1. ____',
    '2. ____',
    '3. ____',
  ];
  const [was, now] = ['Where does the Nile end?', 'Where does the Amazon end?'].map(
    (first) => new Map(marked(...rivers(first)).map(({ name, mark }) => [name, mark])),
  );
  assert.notEqual(was.get('Question 1'), now.get('Question 1'));
});

test('another picture is another question, a better description is not', () => {
  const { blocks } = readDocx(makeDocx(), DOMParser);
  const [at, graph] = [8, blocks[8]];
  assert.ok(graph.kind === 'picture');
  const speed = (change: object) => {
    const now = blocks.with(at, {
      ...graph,
      parts: graph.parts.map((part) => (part.type === 'image' ? { ...part, ...change } : part)),
    });
    const boxes = boxesOf(now);
    return marksOf(now, boxes).get([...boxes.values()].flat().find(({ name }) => name === 'Question 3, after Speed')!)!;
  };
  assert.deepEqual(speed({ alt: 'A steep line.' }), speed({}));
  assert.notEqual(speed({ src: 'data:image/png;base64,AAAA' }).mark, speed({}).mark);
  assert.equal(speed({}).asks, 'Use the red line in the graph on the right to find...');
});
