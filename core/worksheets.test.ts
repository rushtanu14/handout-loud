// Worksheets written the way teachers and Word really write them, and sentences for the open question rules.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { boxesOf } from './boxes.ts';
import { review, say, startSpeech } from './listen.ts';
import { applyFix } from './fix.ts';
import { groupsOf } from './groups.ts';
import { toPage } from './page.ts';
import { hasPlaceToAnswer, isEmptyCell, markQuestions, withoutSpace } from './questions.ts';
import { readDocx } from './read-docx.ts';
import { image, M, makeDocx, p, run, style } from './sample.ts';
import type { Block, TableBlock, TextBlock, Worksheet } from './types.ts';

before(() => startSpeech());

// Word cuts a sentence into runs at spelling marks and edits, with revision ids and language tags on each.
const LANG = '<w:lang w:val="en-GB"/>';
const typed = (text: string, pr = '') =>
  text
    .split(/(?<=\s)(?=\S{5})/)
    .map(
      (piece, i) =>
        `${i % 2 ? '<w:proofErr w:type="spellStart"/>' : ''}${run(piece, `<w:rFonts w:ascii="Comic Sans MS" w:hAnsi="Comic Sans MS"/>${pr}<w:sz w:val="24"/>${LANG}`).replace('<w:r>', '<w:r w:rsidRPr="00A1B2C3">')}${i % 2 ? '<w:proofErr w:type="spellEnd"/>' : ''}`,
    )
    .join('');
const BOLD = '<w:b/><w:bCs/>';
const LINE = '<w:u w:val="single"/>';
const num = (id: number, level = 0) =>
  `${style('ListParagraph')}<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr>`;
const dots = '<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9026"/></w:tabs>';
const cell = (content: string, pr = '') => `<w:tc><w:tcPr><w:tcW w:w="2254" w:type="dxa"/>${pr}</w:tcPr>${content}</w:tc>`;
const table = (rows: string[][]) =>
  `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/></w:tblPr>${rows.map((c) => `<w:tr w:rsidR="00A1">${c.join('')}</w:tr>`).join('')}</w:tbl>`;
const words = (rows: string[][]) => table(rows.map((row) => row.map((t) => cell(p(t ? typed(t) : '')))));
const lvl = (i: number, format: string, text: string) =>
  `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/></w:lvl>`;
const NUMBERING = `<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0">${lvl(0, 'decimal', '%1.')}${lvl(1, 'lowerLetter', '%2)')}${lvl(2, 'lowerRoman', '(%3)')}</w:abstractNum><w:abstractNum w:abstractNumId="1">${lvl(0, 'upperLetter', '%1.')}</w:abstractNum><w:abstractNum w:abstractNumId="2">${lvl(0, 'bullet', '\uF0B7')}</w:abstractNum><w:abstractNum w:abstractNumId="3">${lvl(0, 'decimal', 'Question %1:')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${[11, 12, 13].map((id) => `<w:num w:numId="${id}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('')}<w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num><w:num w:numId="3"><w:abstractNumId w:val="3"/></w:num></w:numbering>`;
const read = (body: string) => readDocx(makeDocx(body, [], { 'word/numbering.xml': NUMBERING }), DOMParser);

/** One line per block: what is heard on the student page, and the problems. */
const story = (w: Worksheet, boxes = boxesOf(w.blocks)) =>
  review(w).blocks.map(
    ({ block, problems }) =>
      `${say(block, { boxes })}${problems.length ? ` [${[...new Set(problems.map((q) => q.code))].join(' ')}]` : ''}`,
  );
const labels = (w: Worksheet) =>
  Array.from(toPage(w, 'Test.docx').matchAll(/<(?:input|textarea) [^>]*aria-label="([^"]*)"/g), (m) => m[1]);

const box = (text: string) =>
  `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor><wp:docPr id="7" name="Text Box 7"/><wps:wsp><wps:txbx><w:txbxContent>${p(typed(text))}</w:txbxContent></wps:txbx></wps:wsp></wp:anchor></w:drawing></mc:Choice></mc:AlternateContent></w:r>`;
const SHEETS: Record<string, string> = {
  biology: [
    p(typed('The animal cell', BOLD + LINE)),
    p(
      typed('Name') + run('\t', LINE) + typed(' Class') + run('\t', LINE),
      '<w:tabs><w:tab w:val="left" w:pos="5000"/><w:tab w:val="left" w:pos="9000"/></w:tabs>',
    ),
    p(image(1, 'Picture 1', 4, 3) + box('A ________') + box('B ________') + box('C nucleus')),
    p(typed('Label parts A and B on the diagram.'), num(1)),
    p(typed('What does the nucleus do?'), num(1)),
    p(''),
    p(''),
    p(typed('Explain why plant cells have a cell wall but animal cells do not.'), num(1)),
    p(run('_'.repeat(70))),
    p(run('_'.repeat(70))),
  ].join(''),
  history: [
    p(typed('Votes for women'), style('Heading1')),
    p(typed('Source A') + typed(': a poster from 1909', '<w:i/>')),
    p(typed('“We have tried every way. We will not be silent any longer.”', '<w:i/>'), '<w:ind w:left="720" w:right="720"/>'),
    p(typed('Read Source A and answer the questions.', BOLD)),
    p(typed('a)\tWhat is the message of Source A? (2 marks)')),
    p(typed('b)\tHow useful is Source A to a historian? Explain your answer. (4 marks)')),
    p(typed('c)\tGive two other methods the campaigners used. (2 marks)')),
    p(run('1.\t\t'), dots.replace('<w:tabs>', '<w:tabs><w:tab w:val="left" w:pos="400"/>')),
    p(run('2.\t\t'), dots.replace('<w:tabs>', '<w:tabs><w:tab w:val="left" w:pos="400"/>')),
  ].join(''),
  quiz: [
    p(typed('Science quiz'), style('Title')),
    p(typed('Which of these is a mammal?'), num(1)),
    ...['Shark', 'Dolphin', 'Penguin', 'Trout'].map((t) => p(typed(t), num(11))),
    p(typed('Water boils at ____ degrees Celsius at sea level.'), num(1)),
    ...['50', '100', '150', '200'].map((t) => p(typed(t), num(12))),
    p(typed('Which gas do plants take in?'), num(1)),
    p(typed('A. Oxygen\tB. Nitrogen\tC. Carbon dioxide\tD. Helium')),
    p(typed('The sun is a star. True / False'), num(1)),
  ].join(''),
  chemistry: [
    p(typed('Atoms and ions', BOLD)),
    p(typed('Complete the table.')),
    words([
      ['Element', 'Symbol', 'Protons', 'Electrons'],
      ['Sodium', 'Na', '', '11'],
      ['Chlorine', '', '17', ''],
      ['', 'Mg', '12', ''],
    ]),
    p(typed('Write the formula of water: ') + typed('H') + run('2', '<w:vertAlign w:val="subscript"/>') + typed('O')),
    p(typed('Balance this equation.'), num(1)),
    p(
      M.math(
        M.r('__'),
        M.sub(M.r('H'), M.r('2')),
        M.r('+'),
        M.sub(M.r('O'), M.r('2')),
        M.r('→'),
        M.r('__'),
        M.sub(M.r('H'), M.r('2')),
        M.r('O'),
      ),
    ),
  ].join(''),
  french: [
    p(typed('Le vocabulaire : la nourriture'), style('Heading1')),
    p(typed('Traduis les mots en anglais.')),
    p(typed('le fromage') + run('\t'), num(1) + dots),
    p(typed('la pomme') + run('\t'), num(1) + dots),
    p(typed('des œufs') + run('\t'), num(1) + dots),
    words([
      ['Français', 'Anglais'],
      ['le pain', 'bread'],
      ['l’eau', ''],
    ]),
    p(typed('Écris trois phrases.'), num(1)),
    p(typed('J’aime le fromage.'), num(2)),
  ].join(''),
  mixed: [
    p(typed('Forces'), num(3)),
    p(typed('A car speeds up from rest.')),
    p(typed('State the unit of force.'), num(1, 1)),
    p(typed('Work out the force when:'), num(1, 1)),
    p(typed('the mass is 2 kg and the acceleration is 3 m/s²'), num(1, 2)),
    p(typed('the mass is 10 kg'), num(1, 2)),
  ].join(''),
};

const answered = (body: string) => (read(body).blocks as TextBlock[]).map((b) => b.answer ?? 0);

// Each: the lines, then the lines of answer space each should get. "1. " here is typed by hand, as many teachers do.
const LINES: [lines: string[], answers: number[]][] = [
  [['1. What is the capital of Peru?'], [1]],
  [['Why did the settlers leave the valley?'], [3]],
  [['2) 45 ÷ 9 ='], [1]],
  [['3. Factorise 6x + 9'], [1]],
  [['Describe what happens when magnesium burns.'], [3]],
  [['Bring your textbook on Monday.'], [0]],
  [['Photosynthesis takes place in the leaves.'], [0]],
  [['Did you know? A blue whale can weigh 150 tonnes.'], [0]],
  [['How plants make food'], [0]],
  [
    ['Directions: Solve each equation.', '1. x + 3 = 5', '2. 2x = 14'],
    [0, 1, 1],
  ],
  [
    ['1. Put the beaker on the tripod.', '2. Light the burner.', '3. Wait two minutes.'],
    [0, 0, 0],
  ],
  [['4. In your own words, say what a metaphor is.'], [3]],
  [['Q1. Which river runs through Paris?'], [1]],
  [['5. Read the poem on page 12.'], [0]],
  [['6. Using the graph, estimate the speed at 4 seconds.'], [1]],
  [
    ['Correct the mistakes in these sentences.', '1. She go to school.', '2. They was late.'],
    [0, 1, 1],
  ],
  [['7. A triangle has sides of 3 cm, 4 cm and 5 cm. Show that it has a right angle.'], [1]],
  [['Homework due Friday. No late work.'], [0]],
  [['Write your name at the top.'], [0]],
  [
    ['8. Which word is a verb?', 'A) run', 'B) table', 'C) green'],
    [0, 0, 0, 1],
  ],
  [['9. The opposite of hot is ____.'], [0]],
  [
    ['10. Explain the joke.', '____________________'],
    [0, 0],
  ],
  [
    ['11. Simplify:', 'a) 3x + 2x', 'b) 7y - y'],
    [0, 1, 1],
  ],
  [['Compare the two characters.'], [3]],
  [['Remember to check your spelling.'], [0]],
  [['12. True or false: spiders are insects.'], [1]],
  [['What is your favourite season? Why?'], [3]],
  [['Work with a partner.'], [0]],
  [['13. Name two metals that rust.'], [1]],
  [['Water freezes at 0 °C and boils at 100 °C.'], [0]],
];
// A second batch, written after the rules were settled and scored without changing them.
const FRESH: typeof LINES = [
  [['14. Outline two causes of the First World War.'], [1]],
  [['The heart has four chambers.'], [0]],
  [['15. How many sides does a hexagon have?'], [1]],
  [['Today you will need a ruler and a pencil.'], [0]],
  [['16. Mitochondria'], [1]],
  [['Can you think of a reason the bridge fell?'], [1]],
  [
    ['1. Always wear goggles.', '2. Tie back long hair.'],
    [0, 0],
  ],
  [['17. 3(x + 2) = 21'], [1]],
  [['Look at the map on page 9.'], [0]],
  [['Look at the map. Which town is furthest north?'], [1]],
  [['Match each word to its meaning.'], [0]],
  [['18. Put these events in order: war, treaty, election.'], [1]],
  [
    ['i) State Ohm’s law.', 'ii) Calculate the current.'],
    [1, 1],
  ],
  [['19. Is 91 a prime number? Give a reason.'], [1]],
  [['Extension: Research another planet and write a paragraph about it.'], [3]],
  [['20. Rewrite the sentence in the past tense: She walks home.'], [1]],
  [['Use the words in the box to help you.'], [0]],
  [
    ['Which of these is NOT a fuel?', 'a) coal', 'b) oil', 'c) sand', 'd) gas'],
    [0, 0, 0, 0, 1],
  ],
  [['Tom has 5 apples. He gives 2 away.'], [0]],
  [['21. Tom has 5 apples. He gives 2 away. How many are left?'], [1]],
  [
    ['Set A', '22. 6 x 7'],
    [0, 1],
  ],
  [['Please hand this in by 3 pm.'], [0]],
  [['23. Justify your choice.'], [3]],
  [['Summarise the chapter in three sentences.'], [3]],
  [['Learning goal: I can explain how rivers erode land.'], [0]],
  [['24. Draw a food chain with four living things.'], [1]],
  [
    ['Name:', 'Date:'],
    [0, 0],
  ],
  [['Reflection: what did you find hard today?'], [1]],
  [
    ['25. The boiling point of ethanol is 78 degrees.', '26. Gold is a metal.'],
    [0, 0],
  ],
  [['Record your results.'], [0]],
];

test('choices followed by an unrelated blank equation still get a box', () => {
  const lines = ['1. Which is a mammal?', 'a) shark', 'b) dolphin'].map((l) => p(run(l))).join('');
  assert.deepEqual(answered(lines + p(M.math(M.r('x='), M.r('___')))), [0, 0, 1, 0]);
  assert.deepEqual(answered(lines + p(run('Answer: ____'))), [0, 0, 0, 0]);
});

test('an endless decimal is no number of a question, and a puzzle after the last question is none of its blanks', () => {
  assert.deepEqual(labels(read(words([['9. 0.333... = ____/____', '10. 0.75 = ____']]))), [
    'Question 9, blank 1 of 2, after 0.333... =',
    'Question 9, blank 2 of 2',
    'Question 10, after 0.75 =',
  ]);
  assert.deepEqual(labels(read(['3. ____ falls from clouds.', 'Unscramble: TARWE ____'].map((line) => p(run(line))).join(''))), [
    'Question 3, before falls from clouds',
    'Unscramble: TARWE',
  ]);
});

test('a finished table with joined cells is not answer space, one with a gap is', () => {
  const metals = (last: string) =>
    table([
      [cell(p(run('Metal')), '<w:vMerge w:val="restart"/>'), cell(p(run('Test')))],
      [cell(p(''), '<w:vMerge/>'), cell(p(last && run(last)))],
    ]);
  assert.deepEqual(answered(p(run('1. Which metal is it?')) + metals('Acid')), [1, 0]);
  assert.deepEqual(answered(p(run('1. Which metal is it?')) + metals('')), [0, 0]);
});

const misses = (batch: typeof LINES) =>
  batch
    .filter(([lines, want]) => String(answered(lines.map((l) => p(run(l))).join(''))) !== String(want))
    .map(([lines]) => lines[0]);

// Found by AI helpers in the parts of a teacher, a student and a reviewer, together with lines close to them that must not get a box.
const REPORTED: typeof LINES = [
  [['Extension: A farmer needs 50 mm of rain a month. In which months would you tell her to plant? Explain.'], [3]],
  [['Discuss your answer with a partner, then write one question you still have.'], [3]],
  [['Discuss the poster with a partner.'], [3]],
  [['What do you notice? Use the graph.'], [1]],
  [['Did you know? Whales use sound to find food.'], [0]],
  [['Learning goal: I can read a graph and describe it.'], [0]],
  [['Read the chapter and take notes.'], [0]],
  [['3. Put these in order: delta, spring, valley.'], [1]],
  [['3. Put your answers in the box.'], [0]],
  [
    ['2. Explain why rivers bend.', 'Speed of the water: ____ m/s'],
    [3, 0],
  ],
  [
    ['2. Explain why rivers bend.', '____________________'],
    [0, 0],
  ],
  [['Do you agree with the writer?   ☐ Yes   ☐ No   ☐ Not sure'], [1]],
  [
    ['Do you agree with the writer?', '□ Yes   □ No'],
    [0, 1],
  ],
  [
    ['4. The sun is a star.', '[ ] True   [ ] False'],
    [0, 1],
  ],
  [
    ['Check your work:', '□ I used capital letters   □ I used full stops'],
    [0, 0],
  ],
  [
    ['Which is a mammal?', '□ shark', '□ dolphin'],
    [0, 0, 0],
  ], // each square is a blank of its own
  [
    ['Solve all the problems. Show your work.', 'Part A', '1. 5 + 7 ='],
    [0, 0, 1],
  ],
];

test('open questions: 77 kinds of line get the right space', () => {
  assert.deepEqual(misses(LINES), []);
  assert.deepEqual(misses(FRESH), []); // 28 of 30 at first. Putting things in order, and doing one thing and then writing, were added later.
  assert.deepEqual(misses(REPORTED), []);
});

test('numbered lines and orders with nowhere to answer are listed, and lines with an answer place, parts or choices are not', () => {
  const listed = (...lines: string[]) => withoutSpace(read(lines.map((l) => p(run(l))).join('')).blocks);
  assert.deepEqual(
    listed(
      '4. Fill in the missing word: The end of a river is called its mouth',
      '5. Name a river.',
      '6. The longest river is ____.',
      '7. Heat the water.',
    ),
    [0, 3],
  );
  assert.deepEqual(
    listed('1. Work these out.', 'a) 2 + 2 =', 'b) 3 + 3 =', '2. Which is a mammal?', 'a) shark', 'b) dolphin', 'Take care.'),
    [],
  );
  assert.deepEqual(
    listed(
      'Write three facts about the Nile below',
      'Use the map to help you.',
      'Answer the questions.',
      '1. Name a river.',
      'The State of Israel, which lists its rivers, gave names to them.',
    ),
    [0],
  );
  assert.deepEqual(
    listed('Directions: Answer all questions. Show ALL work.', 'Part A', 'Solve these problems: 2x = 10 and 3x = 9'),
    [2],
  );
  const w = read(p(run('7. Heat the water.')));
  assert.deepEqual(withoutSpace(applyFix(w, [0], { kind: 'answer-space', lines: 0 }).blocks), []); // the teacher has decided
});

test('squares inside a sum or a word are places to write, and squares that start a line are one choice', () => {
  const count = (...lines: string[]) => labels(read(lines.map((l) => p(run(l))).join(''))).length;
  assert.equal(count('4 cm = □ mm   7 m = □ cm'), 2);
  assert.equal(count('c□t  d□g'), 2);
  assert.equal(count('3 miles = [ ] km = [ ] m'), 2);
  assert.equal(count('The sun is a star. ☐ True ☐ False', 'Water is an element. ☐ True ☐ False'), 2);
  assert.equal(
    count('1. The sun is a star. ☐ True ☐ False', '2. Water is an element. ☐ True ☐ False', '3. Iron floats. ☐ True ☐ False'),
    3,
  );
  assert.equal(count('1. Tick true or false.', 'a) The sun is a star. ☐ True ☐ False', 'b) Iron floats. ☐ True ☐ False'), 2);
  assert.equal(count('1. The sun is a star.', '☐ True ☐ False', '2. Iron floats.', '☐ True ☐ False'), 2);
  assert.equal(count('Tick the mammals: ☐ shark ☐ dolphin ☐ whale'), 1);
  assert.equal(count('I can add fractions. ☐ yes ☐ not yet'), 0);
  assert.equal(count('I feel: ☐ happy ☐ sad ☐ angry'), 1);
  assert.deepEqual(
    labels(
      read(
        words([
          ['Statement', 'Your answer'],
          ['The sun is a star.', '☐ True ☐ False'],
          ['Water is an element.', '☐ True ☐ False'],
        ]),
      ),
    ),
    [
      'Your answer where Statement is The sun is a star, table 1, row 2',
      'Your answer where Statement is Water is an element, table 1, row 3',
    ],
  );
});

test('questions in a table: every one has a place to answer, also in the first row and next to an empty cell', () => {
  const grid = words([
    ['1. Solve 3x + 5 = 20', '2. Solve 2x - 1 = 9'],
    ['3. Solve x + 4 = 11', '4. Solve 5x = 45'],
    ['5. Solve 7x = 49', ''],
  ]);
  const names = [
    'Answer to 1. Solve 3x + 5 = 20',
    'Answer to 2. Solve 2x - 1 = 9',
    'Answer to 3. Solve x + 4 = 11',
    'Answer to 4. Solve 5x = 45',
    'Answer to 5. Solve 7x = 49',
  ];
  assert.deepEqual(labels(read(grid)), names);
  // Its first row names no columns, whatever the file says, and nobody is asked which row does.
  assert.deepEqual(
    review(read(grid)).blocks[0].problems.map(({ code }) => code),
    ['minus'],
  );
  const marked = read(grid.replace('<w:tr w:rsidR="00A1">', '<w:tr><w:trPr><w:tblHeader/></w:trPr>'));
  assert.deepEqual(labels(marked), names);
  assert.doesNotMatch(toPage(marked, 'Test.docx'), /<th\b/);
  assert.match(story(marked)[0], /row 2, column 1, 3\. Solve/);
  // Numbers can name columns too.
  assert.deepEqual(
    labels(
      read(
        words([
          ['Question', '1.', '2.'],
          ['Answer', '', ''],
        ]),
      ),
    ),
    ['Answer to 1.', 'Answer to 2.'],
  );
  assert.equal(
    labels(
      read(
        words([
          ['Question', 'Points'],
          ['What is a mammal?', '2'],
          ['Name a river.', '1'],
        ]),
      ),
    ).length,
    2,
  ); // the names of the columns are no questions
  assert.equal(labels(read(words([['1. The capital of Peru is ____.', '2. What is the capital of Chile?']]))).length, 2);
  assert.equal(labels(read(words([['What is a mammal?', 'Answer: ____']]))).length, 1);
  // Not understood as a question, so the teacher hears about it.
  assert.deepEqual(withoutSpace(read(p(run('Try these.')) + words([['1. Heat the water.', '2. Name a river.']])).blocks), [1]);
});

test('a score line, a signature or a table to complete is not the answer space of the question above it', () => {
  const page = (...lines: string[]) => labels(read(lines.map((l) => p(run(l))).join('')));
  assert.deepEqual(page('1. What is the capital of Peru?', '2. What is the capital of Chile?', 'Score: ____ / 2'), [
    'Answer to 1. What is the capital of Peru?',
    'Answer to 2. What is the capital of Chile?',
    'Score',
  ]);
  assert.equal(page('1. What is a mammal?', 'Parent signature: ____').length, 2);
  assert.equal(
    labels(
      read(
        p(run('3. What is a mammal?')) +
          p(run('Complete the table.')) +
          words([
            ['Animal', 'Legs'],
            ['Dog', ''],
          ]),
      ),
    ).length,
    2,
  );
  assert.equal(page('2. Find the speed of the cart.', 'Speed: ____ m/s').length, 1); // this one is
});

test('numbers with nothing after them are places to write, and keep the numbers after them right', () => {
  const list = (id: number, ...lines: string[]) => lines.map((l) => p(l && run(l), num(id))).join('');
  const w = read(p(run('Name three metals.')) + list(1, '', '', '', 'Which metal rusts?'));
  assert.deepEqual(
    story(w).map((l) => l.replace(/ edit.*/, '')),
    [
      'Name three metals.',
      '1. Answer 1 to Name three metals.',
      '2. Answer 2 to Name three metals.',
      '3. Answer 3 to Name three metals.',
      '4. Which metal rusts? Answer to 4. Which metal rusts?',
    ],
  );
  assert.match(toPage(w, 'Test.docx'), /<li value="4">Which metal rusts\?/);
  assert.deepEqual(labels(read(list(1, 'What is iron?', ''))), ['Answer to 1. What is iron?']); // left over from pressing Enter
  assert.equal(
    read(list(1, 'What is iron?') + p(run('2, but hidden', '<w:vanish/>'), num(1)) + list(1, 'What is tin?')).blocks.length,
    2,
  );
});

test('parts of a task get a box each, and choices share one', () => {
  const page = (...lines: string[]) => labels(read(lines.map((l) => p(run(l))).join('')));
  assert.equal(page('1. Complete these sums.', 'a) 5 + 7 =', 'b) 8 + 6 =', 'c) 9 + 4 =').length, 3);
  assert.equal(page('1. Complete these sums:', 'a) 5 + 7 =', 'b) 8 + 6 =').length, 2);
  assert.equal(page('2. A car goes 100 m in 5 s.', 'a) its average speed', 'b) its acceleration').length, 2);
  assert.equal(page('3. A mammal has hair.', 'a) true', 'b) false').length, 1);
  assert.equal(page('4. The capital of Peru is', 'a) Lima', 'b) Quito', 'c) Cusco').length, 1);
  assert.equal(page('5. The capital of Peru is ____.', 'a) Lima', 'b) Quito').length, 1);
});

const typedLines = (...lines: string[]) => read(lines.map((l) => (/^<w:(?:p|tbl)>/.test(l) ? l : p(run(l)))).join('')); // or whole paragraphs and tables
/** The names of the boxes, and the lines that have no place for an answer. */
const outcome = (...lines: string[]): [names: string[], without: number[]] => {
  const w = typedLines(...lines);
  return [labels(w), withoutSpace(w.blocks)];
};
/**
 * The same for a sheet with room for a pen: "Summary¶¶¶" has three empty lines under it. The reader counts them, here their
 * number is set by hand.
 */
function withRoom(...lines: string[]): ReturnType<typeof outcome> {
  const w = typedLines(...lines);
  const all = (blocks: Block[]): TextBlock[] => blocks.flatMap((b) => (b.kind === 'table' ? all(b.rows.flat(2)) : [b]));
  for (const b of all(w.blocks)) {
    delete b.answer;
    for (const part of b.parts)
      if (part.type === 'text') part.text = part.text.replace(/¶+$/, (signs) => ((b.space = signs.length), ''));
  }
  markQuestions(w.blocks);
  return [labels(w), withoutSpace(w.blocks)];
}
const PICTURE = p(image(1, 'Picture 1', 4, 3));
const questions = (w: Worksheet) =>
  review(w).blocks.flatMap(({ problems }) =>
    problems.filter(({ code }) => code === 'choices-or-parts').map(({ letters }) => `${letters!.range}: ${letters!.guess}?`),
  );

// Each: what the lines a), b), c) are taken for, the question, and the lines. With a question mark the teacher is asked too.
const LETTERED: [taken: string, question: string, ...lines: string[]][] = [
  ['choices', '1. What is the capital of Peru?', 'Lima', 'Quito', 'Cusco'],
  ['choices', '1. What is the area? (2 points)', '12 cm', '14 cm', '16 cm'],
  ['choices', '1. The process by which plants make food is called', 'photosynthesis', 'respiration'],
  ['choices', '1. All of the following are mammals EXCEPT', 'whale', 'bat', 'shark'],
  ['choices', '1. If x = 3, then 2x + 1 =', '6', '7', '8'],
  ['choices', '1. Choose the correct spelling.', 'recieve', 'receive'],
  ['choices', '1. Circle the letter of the best answer. The heart pumps', 'air', 'blood'],
  ['choices', '1. Find the missing number: 3, 6, 9, ____', '12', '11'],
  ['choices', '1. The area is 12 cm (circle one)', 'long', 'wide'],
  ['choices', '1. Iron is a metal.', 'true', 'false'],
  ['choices', '1. Iron is a metal.', 'T', 'F'],
  ['choices', '1. What is the area? Show your work.', '12 cm', '14 cm'],
  ['choices', '1. What is the speed at 3 s? Use the graph.', '4 m/s', '6 m/s'],
  ['choices', '1. Which word is a verb?', 'find', 'solve'],
  ['choices', '1. The best way to learn a word is to', 'write it down', 'guess'],
  ['choices?', '3. Find the area.', '12', '14', '16', '18'],
  ['choices?', '1. A rectangle is 4 cm by 6 cm. Find the area.', '10 cm', '24 cm', '20 cm', '12 cm'],
  ['choices?', '1. Solve for x: 2x = 10.', 'x = 5', 'x = 8', 'x = 20'],
  ['choices?', '1. Simplify 6/8.', '3/4', '2/3'],
  ['choices?', '1. Evaluate 3 + 4 x 2.', '14', '11', '24'],
  ['choices?', '1. Convert 3.5 km to meters.', '35 m', '350 m', '3,500 m'],
  ['choices?', '1. Round 4,567 to the nearest hundred.', '4,500', '4,600'],
  ['choices?', '1. Find the perimeter of a square if each side is 4 cm.', '8 cm', '16 cm'],
  ['choices?', '1. Circle the mammal.', 'dog', 'frog', 'trout'],
  ['choices?', '1. There are 4,567 seats. Round to the nearest hundred.', '4,500', '4,600'],
  ['choices?', '1. Find the mean of these numbers: 4, 6, 8.', '5', '6', '7'],
  ['choices?', '1. Write the equation of the line through (0, 4) and (2, 0).', '2x + y = 4', '2x - y = 4'],
  ['choices?', '1. Factor x2 + 5x + 6.', '(x + 2)(x + 3)', '(x + 1)(x + 6)'],
  ['choices?', '1. Photosynthesis', 'happens in the leaves', 'happens in the roots'],
  ['parts', '1. Round to the nearest ten.', '47', '82'],
  ['parts', '1. Simplify:', '3x + 2x', '7y - y'],
  ['parts', '1. Solve for x. Show your work.', '2x = 10', '3x = 12'],
  ['parts', '1. Write as a decimal.', '3/4', '1/2'],
  ['parts', '1. Give the past tense of:', 'run', 'swim'],
  ['parts', '1. Define these terms.', 'osmosis', 'diffusion'],
  ['parts', '1. Write the formula for each compound.', 'sodium chloride', 'magnesium oxide'],
  ['parts', '1. Use the graph to find:', 'the slope', 'the y-intercept'],
  ['parts', '1. Translate into Spanish.', 'I can swim.', 'We will go home.'],
  ['parts', '1. True or false?', 'The sun is a star.', 'Iron floats.'],
  ['parts', '1. A train goes 120 miles in 2 hours.', 'What is its average speed?', 'How far does it go in 5 hours?'],
  ['parts', '1. A train goes 120 miles in 2 hours.', 'Find its speed.', 'the time for 200 miles'],
  ['parts', '1. What can you see on the map?', 'Where is the river?', 'Which way does it flow?'],
  ['parts', '1. Are you sure?', 'The sun is a star.   T   F', 'Iron floats.   T   F'],
  ['parts', '1. Do you agree?', 'Cats make good pets. □ Yes □ No', 'Dogs are loud. □ Yes □ No'],
  ['parts', '1. Mental math', '5 + 7 =', '8 + 6 ='],
  ['parts', '1. Simplify. Write your answer in lowest terms.', '6/8', '10/12'],
  ['parts', '1. Simplify. Leave your answer as a fraction.', '6/8', '10/12'],
  ['parts', '1. Find the area. (2 points each)', 'a square of 4 cm', 'a circle of 3 cm'],
  ['parts', '1. Find the value of x.', '2x = 10', '3x = 12'],
  ['parts', '1. What is 3/4 of:', '12', '20'],
  ['parts', '1. Circle the correct word.', 'their / there', 'too / two'],
  ['parts?', '1. Circle the verb.', 'The dog ran home.', 'She sings in the hall.'],
  ['parts?', '1. Underline the subject.', 'The 3 cats sat on the mat.', 'My 2 dogs ran home fast.'],
  ['parts?', '1. Choose the best answer.', 'What is 5 + 5? 10 or 12', 'What is 6 + 6? 12 or 14'],
  ['parts?', '1. The sides are 3 cm and 4 cm. Find:', 'the area', 'the perimeter'],
  ['parts?', '1. How many sides does each shape have?', 'square', 'hexagon'],
  ['parts?', '1. Let f(x) = 3x - 2.', 'f(0)', 'f(2)'],
  ['parts?', '1. Define the terms.', 'osmosis', 'diffusion'],
  ['parts?', '1. Explain the importance of the year.', '1776', '1861'],
];

test('lines a), b), c) or (1), (2), (3): choices share a box, parts get one each, and the teacher is asked only where the words cannot tell', () => {
  for (const sign of [
    (i: number) => `${'abcd'[i]}) `,
    (i: number) => `${'ABCD'[i]}. `,
    (i: number) => `(${i + 1}) `,
    (i: number) => `${i + 1}) `,
  ]) {
    for (const [taken, question, ...lines] of LETTERED) {
      const w = typedLines(question, ...lines.map((l, i) => sign(i) + l), '2. Name a river.');
      const asked = questions(w);
      const answers = (w.blocks as TextBlock[]).slice(1, -1).map((b) => b.answer ?? 0);
      assert.deepEqual([answers.length, asked.length], [lines.length, taken.endsWith('?') ? 1 : 0], question);
      const last = answers.at(-1) || /____/.test(question);
      assert.deepEqual(
        [answers.slice(0, -1).every(taken.startsWith('parts') ? (n) => n > 0 : (n) => !n), !!last],
        [true, true],
        question,
      );
      if (asked.length) assert.match(asked[0], new RegExp(`: ${taken.replace('?', '\\?')}$`), question);
    }
  }
  assert.deepEqual(
    ['a) 12', 'a) 12|b) 14', 'a) 12|b) 14|c) 16', 'A. 12|B. 14|C. 16'].map((lines) =>
      questions(typedLines('3. Find the area.', ...lines.split('|'))),
    ),
    [[], ['a) and b): choices?'], ['a) to c): choices?'], ['A to C: choices?']],
  );
  // Every choice may have a picture under it. The picture after the last choice belongs to them only then.
  for (const [question, lines, asked, names] of [
    ['3. Which is a square?', ['a)', PICTURE, 'b)', PICTURE], [], ['Answer to 3. Which is a square?']],
    [
      '3. Which of these is a square?',
      ['a) this one', PICTURE, 'b) that one', PICTURE, 'c) the last one', PICTURE],
      [],
      ['Answer to 3. Which of these is a square?'],
    ],
    ['3. Find the area.', ['a) 12', PICTURE, 'b) 14', PICTURE], ['a) and b): choices?'], ['Answer to 3. Find the area.']],
    [
      '3. Name each shape.',
      ['a) the red one', PICTURE, 'b) the blue one', PICTURE],
      [],
      ['Answer to 3a) the red one', 'Answer to 3b) the blue one'],
    ],
  ] as [string, string[], string[], string[]][]) {
    const w = typedLines(question, ...lines, '4. Name a river.');
    assert.deepEqual(
      [questions(w), labels(w), withoutSpace(w.blocks)],
      [asked, [...names, 'Answer to 4. Name a river.'], []],
      question,
    );
    if (names.length === 1) assert.ok(w.blocks.at(-2)!.kind === 'picture' && w.blocks.at(-2)!.answer, question);
  }
  assert.deepEqual(withoutSpace(typedLines('3. Which is a gas?', 'a) iron', 'b) argon', PICTURE).blocks), [3]);
  // Numbers do the work of letters when they start again in another style.
  assert.deepEqual(
    [
      questions(typedLines('3. Find the area.', '(1) 12', '(2) 14', '(3) 16')),
      questions(typedLines('Question 3: Find the area.', '1. 12', '2. 14')),
    ],
    [['1) to 3): choices?'], ['1 and 2: choices?']],
  );
  assert.deepEqual(questions(typedLines('3. Find the area.', PICTURE, '(1) 12\t(3) 16', '(2) 14\t(4) 18')), [
    '1) to 4): choices?',
  ]);
  assert.deepEqual(questions(typedLines('3. Find the area.', ...Array.from({ length: 12 }, (_, i) => `(${i + 1}) ${i + 20}`))), [
    '1) to 12): choices?',
  ]);
  assert.deepEqual(
    questions(
      typedLines('3. Find the area.', ...Array.from({ length: 5 }, (_, i) => `(${i + 1}) ${i + 20}\t(${i + 6}) ${i + 25}`)),
    ),
    ['1) to 10): choices?'],
  );
  for (const lines of [
    ['(1) oxygen\t(3) argon', '(2) nitrogen\t(4) helium'],
    ['(1) oxygen (2) nitrogen (3) argon (4) helium'],
    ['Select one:', '(1) oxygen', '(2) nitrogen'],
  ]) {
    assert.deepEqual(labels(typedLines('7. Which gas is in most lamps?', ...lines, '8. Name a river.')), [
      'Answer to 7. Which gas is in most lamps?',
      'Answer to 8. Name a river.',
    ]);
  }
  assert.deepEqual(labels(typedLines('7. Which gas is in most lamps? (1) oxygen (2) argon', '8. Name a river.')), [
    'Answer to 7. Which gas is in most lamps?',
    'Answer to 8. Name a river.',
  ]);
  assert.deepEqual(
    labels(
      typedLines('2. Add.', '(1) 5 + 7 =', '(2) 8 + 6 =', '3. Fill in.', '(1) Iron is a ____.', '(2) Ice is ____ and ____.'),
    ),
    [
      'Answer to 2 part (1) 5 + 7 =',
      'Answer to 2 part (2) 8 + 6 =',
      'Question 3 part 1, after Iron is a',
      'Question 3 part 2, blank 1 of 2, after Ice is',
      'Question 3 part 2, blank 2 of 2, after and',
    ],
  );
  // But not in a list of their own, and one line is no list.
  for (const next of [
    ['1) Name a lake.', '2) osmosis'],
    ['1) osmosis'],
    ['3) osmosis', '4) diffusion'],
    ['1. osmosis', '2. diffusion'],
    [p(run('Part B', BOLD)), '1) osmosis', '2) diffusion'],
  ]) {
    assert.deepEqual(
      labels(typedLines('1. Name a sea.', '2. Name a river.', ...next)),
      ['1. Name a sea.', '2. Name a river.', ...next.filter((l) => /^\d/.test(l))].map((l) => `Answer to ${l}`),
    );
  }
  assert.deepEqual(
    labels(typedLines('3. Look at the table.', '(1) What is iron?', '(2) Which is a gas?', 'A. iron', 'B. neon')),
    ['Answer to 3 part (1) What is iron?', 'Answer to 3 part (2) Which is a gas?'],
  );
  assert.deepEqual(labels(typedLines('3. ____', '(1) Name a river.', '(2) Name a sea.')), [
    'Question 3',
    'Answer to (1) Name a river.',
    'Answer to (2) Name a sea.',
  ]);
  assert.deepEqual(labels(typedLines('4) Describe the moon.', '1. T   F   Iron is hard.', '2. T   F   Tin is soft.')), [
    'Answer to 4) Describe the moon.',
    'Answer to 1. Iron is hard.',
    'Answer to 2. Tin is soft.',
  ]);
  // Letters go on from each other. "V. Short answer" does not go on from "D. a rock", but a slip does, and so do lines of several
  // choices.
  for (const [first, next] of [
    ['12. What is iron?', '13. Why is ice cold?'],
    ['IV. What is iron?', 'V. Why is ice cold?'],
    ['V. What is iron?', 'VI. Why is ice cold?'],
    ['i. What is iron?', 'ii. Why is ice cold?'],
  ]) {
    for (const lines of [
      ['A. a metal', 'B. a gas', 'C. a salt', 'D. a rock'],
      ['A. a metal', 'B. a gas', 'B. a salt', 'D. a rock'],
      ['A. a metal   B. a gas   C. a salt', 'D. a rock   E. a word'],
    ]) {
      const w = typedLines(first, ...lines, next);
      const box = (w.blocks as TextBlock[]).findIndex((b) => b.answer);
      assert.deepEqual(
        [labels(w), box],
        [[`Answer to ${first}`, `Answer to ${next}`], lines.length],
        `${first} ${lines.join(' ')}`,
      );
    }
  }
  const sections = typedLines(
    'IV. Multiple choice',
    '12. What is iron?',
    'A. a metal',
    'B. a gas',
    'C. a salt',
    'D. a rock',
    'V. Short answer',
    '13. Why is ice cold?',
  );
  assert.deepEqual(
    [labels(sections), (sections.blocks[5] as TextBlock).answer, withoutSpace(sections.blocks)],
    [['Answer to 12. What is iron?', 'Answer to 13. Why is ice cold?'], 1, []],
  );
  // "I. iron" is a statement when the choices are "I only" and "I and II".
  for (const [one, two] of [
    ['I', 'II'],
    ['i', 'ii'],
  ])
    for (const first of [
      one,
      `${one} only`,
      `Only ${one}`,
      `${one}, ${two}`,
      `${one} and ${two}`,
      `Both ${one} and ${two}`,
      `Neither ${one} nor ${two}`,
    ])
      for (const question of ['3. Which are metals?', '3. Look at the statements.']) {
        const w = typedLines(question, `${one}. iron`, `${two}. salt`, `a) ${first}`, 'b) none of them', '4. Name a river.');
        assert.deepEqual(
          [labels(w), withoutSpace(w.blocks), questions(w)],
          [[`Answer to ${question}`, 'Answer to 4. Name a river.'], [], []],
          first,
        );
      }
  // Steps and facts get no box either way, so there is nothing to ask.
  assert.deepEqual(questions(typedLines('1. Safety rules.', 'a) Wear goggles.', 'b) Tie back long hair.')), []);
  // A picture, an equation or a sentence may stand between the question and its choices.
  for (const between of [PICTURE, 'The sides are 3 cm and 4 cm.', 'Show your work.']) {
    const w = typedLines('3. Find the area.', between, 'a) 12', 'b) 14');
    assert.deepEqual([questions(w), labels(w)], [['a) and b): choices?'], ['Answer to 3. Find the area.']]);
  }
  // "Select one:" or "2 points" on a line of its own is not the question.
  for (const note of [
    'Select one:',
    'Choose the best answer.',
    '(circle one)',
    'Mark only one oval.',
    'Check all that apply.',
    p(run('Circle the correct letter.', BOLD)),
  ])
    for (const lines of [[note], ['2 points', PICTURE, note], [note, PICTURE]]) {
      const w = typedLines('What is iron?', ...lines, 'a) a metal', 'b) a gas', '3. Find the area.', ...lines, 'a) 12', 'b) 14');
      assert.deepEqual([questions(w), labels(w)], [[], ['Answer to What is iron?', 'Answer to 3. Find the area.']], lines.join());
    }
  const plants = typedLines(
    'What do plants need?',
    'Circle all that apply.',
    'sun   water   air',
    'Circle the correct answer.',
    'their / there',
  );
  assert.deepEqual([labels(plants), withoutSpace(plants.blocks)], [['Answer to What do plants need?'], [3]]);
  assert.deepEqual(questions(typedLines('3. Find the area.', '2 points', 'a) 12', 'b) 14')), ['a) and b): choices?']);
  assert.deepEqual(questions(typedLines('3. Round to the nearest ten.', '2 points', 'a) 47', 'b) 82')), []);
  for (const above of [PICTURE, p(run('Part B', BOLD))])
    assert.deepEqual(labels(typedLines(above, 'Circle the best answer.', 'a) shark', 'b) dolphin')), [
      'Answer to Circle the best answer.',
    ]);
  const typed = (body: string) => read(p(run('3. Simplify.')) + body + p(run('a) 3/4')) + p(run('b) 2/3')));
  assert.deepEqual(
    [questions(typed(p(`<m:oMathPara>${M.math(M.r('6/8'))}</m:oMathPara>`))), questions(typed(''))],
    [['a) and b): choices?'], []],
  );
  assert.deepEqual(questions(typedLines('3. Name the shape.', PICTURE, 'a) square', 'b) circle')), ['a) and b): choices?']);
  const shapes = read(p(run('3. Name the shape.')) + ['a) ', 'b) '].map((l) => p(run(l) + image(1, 'Picture 1', 1, 1))).join(''));
  assert.deepEqual(
    [questions(shapes), labels(shapes)],
    [['a) and b): parts?'], ['Answer to 3a) picture 1', 'Answer to 3b) picture 2']],
  );
  // Lines with letters that have no question above them, or their own place to write.
  assert.deepEqual(labels(typedLines('B. Which is a mammal?', 'a) shark', 'b) dolphin')), ['Answer to B. Which is a mammal?']);
  assert.deepEqual(labels(read(p(run('Vocabulary', '<w:b/>')) + p(run('a) osmosis')) + p(run('b) diffusion')))), [
    'Answer to a) osmosis',
    'Answer to b) diffusion',
  ]);
  assert.deepEqual(labels(typedLines('Name: ____', 'a) 5 x 7', 'b) 8 x 6')), [
    'Name',
    'Answer to a) 5 x 7',
    'Answer to b) 8 x 6',
  ]);
  for (const [lines, names] of [
    [['Word bank', 'a) osmosis', 'b) diffusion', '1. Water moves by ____.'], ['Question 1, after Water moves by']],
    [
      [p(run('Word Bank', '<w:b/>')), 'a) osmosis', 'b) diffusion', '1. Water moves by ____.'],
      ['Question 1, after Water moves by'],
    ],
    [
      ['1. Find the missing values.', 'a) x = ____', 'b) y = ____'],
      ['Question 1a, after x =', 'Question 1b, after y ='],
    ],
  ])
    assert.deepEqual([labels(typedLines(...lines)), questions(typedLines(...lines))], [names, []]);
  assert.deepEqual(questions(typedLines('1. Find the area.', 'a) 12', 'b) 14', 'a) 5', 'b) 6')), ['a) and b): choices?']);
  assert.deepEqual(questions(typedLines('1. Find the area.', 'a) 12', 'b) 14', '2. ____')), ['a) and b): choices?']);
  assert.deepEqual(labels(typedLines('Why did the war begin?', 'Lima is the capital of Peru.', 'a) true', 'b) false')), [
    'Answer to Why did the war begin?',
    'Answer to Lima is the capital of Peru.',
  ]);
  assert.deepEqual(labels(read(p(run('Which is a mammal?'), style('Heading2')) + p(run('a) shark')) + p(run('b) dolphin')))), [
    'Answer to Which is a mammal?',
  ]);
  // All of them on one line can only have one box, and "Answer:" is the box for them all.
  assert.deepEqual(
    labels(typedLines('3. Find the area.', 'a) 12   b) 14   c) 16', '4. Find the volume.', 'a) 12', 'b) 14', 'Answer: ____')),
    ['Answer to 3. Find the area.', 'Answer to 4. Find the volume.'],
  );
  assert.deepEqual(
    questions(typedLines('3. Find the area.', 'a) 12   b) 14   c) 16', '4. Find the volume.', 'a) 12', 'b) 14', 'Answer: ____')),
    [],
  );
});

// Titles and directions, and what stands under them with its boxes.
const TRUE_OR_FALSE = [
  'True/False',
  'True or false?',
  'True or False',
  'True/False (1 pt each)',
  'True or false? Circle T or F.',
  'True/False Questions',
  'Write T for true or F for false.',
  'Circle True or False for each statement.',
  'Yes or no? Circle your answer.',
];
const PARTS_OF_A_TEST: [titles: string[], under: string[], names: string[]][] = [
  ...[
    ['1. Iron is hard.   T   F', '2. Tin is soft.   T   F'],
    ['T   F   1. Iron is hard.', 'T   F   2. Tin is soft.'],
    ['1. Iron is hard.', '2. Tin is soft.'],
    [
      words([
        ['T   F', '1. Iron is hard.'],
        ['T   F', '2. Tin is soft.'],
      ]),
    ],
    [
      words([
        ['1. Iron is hard.', ''],
        ['2. Tin is soft.', ''],
      ]),
    ],
  ].map((under): (typeof PARTS_OF_A_TEST)[number] => [
    TRUE_OR_FALSE,
    under,
    ['Answer to 1. Iron is hard.', 'Answer to 2. Tin is soft.'],
  ]),
  ...[
    [
      ['Iron is hard.', 'T   F'],
      ['Tin is soft.', 'T   F'],
    ],
    [['Iron is hard.   T   F', 'Tin is soft.   T   F']],
  ].map((rows): (typeof PARTS_OF_A_TEST)[number] => [
    [...TRUE_OR_FALSE, 'Circle the correct answer.', 'Read each statement.'],
    [words(rows)],
    ['Answer to Iron is hard.', 'Answer to Tin is soft.'],
  ]),
  [
    ['Multiple Choice', 'Circle the best answer.', 'Choose the letter of the best answer for each question.'],
    ['1. What is iron?', 'A. a metal', 'B. a gas', '2. What is air?', 'A. a metal', 'B. a gas'],
    ['Answer to 1. What is iron?', 'Answer to 2. What is air?'],
  ],
  [
    [
      'Short Answer',
      'Short answer. Answer in complete sentences.',
      'Answer the questions.',
      'Read each question and write your answer.',
    ],
    ['1. What is iron?', '2. Why is ice cold?'],
    ['Answer to 1. What is iron?', 'Answer to 2. Why is ice cold?'],
  ],
  ...[
    ['1. 5 + 7 =', '2. 3 + 4 ='],
    [words([['1. 5 + 7 =', '2. 3 + 4 =']])],
    [
      words([
        ['1.', '5 + 7 =', ''],
        ['2.', '3 + 4 =', ''],
      ]),
    ],
  ].map((under): (typeof PARTS_OF_A_TEST)[number] => [
    ['Solve.', 'Add or subtract.', 'Find each sum.', 'Solve each equation. Show your work.', 'Mental math'],
    under,
    ['Answer to 1. 5 + 7 =', 'Answer to 2. 3 + 4 ='],
  ]),
  [
    ['Vocabulary', 'Fill in the blanks.', 'Write the missing word.', 'Use the words in the box to complete each sentence.'],
    ['1. Iron is a ____.', '2. Ice is ____.'],
    ['Question 1, after Iron is a', 'Question 2, after Ice is'],
  ],
];

test('the title of a part of the sheet is no question, also with a letter or a Roman numeral', () => {
  for (const [titles, under, names] of PARTS_OF_A_TEST)
    for (const [i, title] of titles.entries())
      for (const [k, front] of ['', 'Part B: ', 'I. ', 'II. ', 'A. ', 'B. '].entries()) {
        const w = typedLines('Science test', 'These are about metals.', p(run(front + title, (i + k) % 2 ? BOLD : '')), ...under);
        assert.deepEqual(
          [labels(w), withoutSpace(w.blocks)],
          [names, []],
          `${front}${title} // ${under[0].replace(/<[^>]*>/g, ' ')}`,
        );
      }
  const test = typedLines(
    'I. Multiple Choice',
    '1. What is iron?',
    'A. a metal',
    'B. a gas',
    'II. Short Answer',
    '2. Name a river.',
    'III. Essay',
    'Describe the water cycle.',
    'IV. Bonus',
    'Draw a cell.',
  );
  assert.deepEqual(
    [labels(test), withoutSpace(test.blocks)],
    [
      [
        'Answer to 1. What is iron?',
        'Answer to 2. Name a river.',
        'Answer to Describe the water cycle.',
        'Answer to Draw a cell.',
      ],
      [],
    ],
  );
  // "Part 2" says that a question is the title of what stands under it. With nothing to answer there, or with room for an answer,
  // it is a question.
  for (const [title, ...under] of [
    ['Part 2: True or false?', 'Write T or F on the line.', '____ 1. A whale is a fish.', '____ 2. The sun is hot.'],
    ['Section 2: Who am I?', 'Write the name of the animal.', '1. I have a trunk. ____', '2. I bark. ____'],
    ['Part 3: Fact or opinion?', 'Circle one.', '1. Cats are nice.   Fact   Opinion', '2. A cat is a mammal.   Fact   Opinion'],
    ['Part 1: What is a noun?', '1. Name a noun.', '2. Write a noun for a place.'],
  ])
    for (const look of ['', BOLD])
      assert.deepEqual(
        [
          outcome(p(run(title, look)), ...under)[0].filter((name) => /Part|Section/.test(name)),
          outcome(p(run(title, look)), ...under)[1],
        ],
        [[], []],
        title,
      );
  const why = p(run('Part 2: Why did they leave?', BOLD));
  assert.deepEqual(outcome(why, p(run('Part 3: Where did they go?', BOLD)))[0], [
    'Answer to Part 2: Why did they leave?',
    'Answer to Part 3: Where did they go?',
  ]);
  assert.deepEqual(withRoom('Part 2: Why did they leave?¶¶¶', '1. Where did they go?')[0], [
    'Answer to Part 2: Why did they leave?',
    'Answer to 1. Where did they go?',
  ]);
  // Every line in "->" gets a box, and one with "??" is listed: letters and Roman numerals can also number questions.
  for (const lines of [
    ['-> I. What is iron?', '-> II. osmosis', '-> 1. Name a river.'],
    ['-> A. osmosis', '-> B. diffusion', '-> 1. Name a river.'],
    ['-> 4. Name a river.', 'C. Vocabulary', '-> 5. Name a lake.', 'D. Long division.', '-> 6. Name a sea.'],
    ['-> 4. Name a river.', '-> II. 5 + 7 =', '-> 1. Name a lake.'],
    ['-> 4. Name a river.', '-> II. Name a sea.', '-> 1. Name a lake.'],
    ['-> 4. Name a river.', '?? II. The sun is hot.', '-> 1. Name a lake.'],
    ['-> 4. Name a river.', '-> II. The sun is hot.   T   F', '-> 1. Name a lake.'],
    ['-> 4. Name a river.', '-> II. The sun is hot. (True/False)', '?? 1. Ice is cold.'],
    ['-> 3. iron', '-> 4. The sun is hot.   T   F'],
    ['-> A. osmosis', 'Describe it.', '-> B. diffusion', 'Describe it.', '-> C. salt'],
    ['-> I. osmosis', 'It is in every cell.', '-> II. diffusion'],
    ['-> 4. Name a river.', '-> C. The sun is hot. Yes / No', '-> 5. Name a lake.'],
    ['-> 4. Name a river.', 'II. Essay', '-> Describe the water cycle.', '-> III. What is iron?'],
    ['-> Describe the moon.', 'II. Short Answer', '-> 1. Name a river.'],
    ['IV. Essay', '-> Describe the water cycle.', 'It has four steps.', 'V. Bonus', '-> 6. Name a river.'],
    ['?? Describe the moon', 'II. Short Answer', '-> 1. Name a river.'],
    ['II. Algebra', 'Solve for x.', '-> 1. 2x = 10', '-> 2. 3x = 12'],
    ['-> 4. Name a river.', 'C. Essay', '-> Describe the water cycle.', '-> D. What is iron?'],
    ['-> 4. Name a river.', '-> II. Which is a metal, iron or salt?', '-> 1. Name a lake.'],
    [
      'I. Reading',
      'A. Vocabulary',
      '-> 1. osmosis',
      'B. Comprehension',
      '-> 2. Name a river.',
      'II. Writing',
      'A. Essay',
      '-> Which is colder, ice or snow?',
    ],
    ['A. Vocabulary', '-> 1. osmosis', '-> B. diffusion', 'Look again.', '-> A. salt'],
    ['-> 3. The sun is hot. (True/False)', '-> 4. Tin is soft. (True/False)', '?? 5. Ice is cold.'],
  ]) {
    const w = typedLines(...lines.map((l) => l.replace(/^(?:->|\?\?) /, '')));
    assert.deepEqual(
      [labels(w), withoutSpace(w.blocks)],
      [
        lines
          .filter((l) => l.startsWith('->'))
          .map((l) => l.replace('->', 'Answer to').replace(/ +(?:T   F|Yes . No|\(True.False\))$/, '')),
        [...lines.keys()].filter((i) => lines[i].startsWith('??')),
      ],
      lines.join(' // '),
    );
  }
  // A title right under choices is none of them, whatever its letter: the box ("->") stands between them.
  for (const lines of [
    [
      'A. Multiple Choice',
      '1. Which is a metal?',
      '-> A) iron   B) salt   C) wax   D) wood',
      'B. Short Answer',
      '-> 2. Name a river.',
      'C. Essay',
      '-> Draw a cell and label its parts.',
      'D. Vocabulary',
      '-> 3. osmosis',
    ],
    [
      'C. Circle the best answer.',
      '1. Which is a metal?',
      '-> A) iron   B) salt   C) wax   D) wood',
      'D. Essay',
      '-> 2. Name a river.',
    ],
    [
      'A. Multiple Choice',
      '1. Which is a metal?',
      '-> A. iron   B. salt   C. wax   D. wood',
      'B. Short Answer',
      '-> 2. Name a river.',
    ],
    ['A. Vocabulary', '-> 4. osmosis', 'B. Essay', '-> 5. Name a lake.'],
    ['A. Multiple Choice', '4. Which is a metal?', 'a) iron', '-> b) salt', 'B. Vocabulary', '-> 5. osmosis'],
    ['Solve.', '-> 1. 5 + 7 =', 'True/False', '-> 2. Iron is hard.   T   F'],
    ['-> 1. 5 + 7 =', 'True/False', '-> 2. Iron is hard.'],
    ['-> 1. Tin is soft.   T   F', 'True/False', '-> 2. Iron is hard.'],
    ['1. Which is a metal?', 'a) iron', '-> b) salt', 'True/False', '-> 2. Iron is hard.'],
    [
      '1. Which is a metal?',
      'a) iron',
      'b. salt',
      '-> c) wax',
      '2. Which is a gas?',
      'a) argon   b) tin   c) salt',
      '-> d. gold',
    ],
    [
      'Which is a metal?',
      '-> A) iron   B) salt',
      'True/False',
      '-> 2. Iron is hard.   T   F',
      'True or False',
      '-> T   F   3. Tin is soft.',
    ],
  ]) {
    const w = typedLines(...lines.map((l) => l.replace('-> ', '')));
    const boxed = w.blocks.flatMap((b, i) => ((b as TextBlock).answer ? [i] : []));
    assert.deepEqual(
      [boxed, withoutSpace(w.blocks)],
      [[...lines.keys()].filter((i) => lines[i].startsWith('-> ')), []],
      lines.join(' // '),
    );
  }
  assert.deepEqual(
    labels(
      typedLines(
        '3. True or false?',
        words([
          ['1. Iron is hard.', ''],
          ['2. Tin is soft.', ''],
        ]),
      ),
    ),
    ['Answer to 1. Iron is hard.', 'Answer to 2. Tin is soft.'],
  );
  assert.deepEqual(
    labels(typedLines('4. Look at the words.', 'A. osmosis', '5. Look again.', 'I. diffusion', '6. Name a river.')),
    ['Answer to 4A. osmosis', 'Answer to I. diffusion', 'Answer to 6. Name a river.'],
  );
  assert.deepEqual(
    labels(typedLines('4. Look at the words.', 'A. osmosis', '5. Look again.', 'A. diffusion', '6. Name a river.')),
    ['Answer to 4A. osmosis', 'Answer to 5A. diffusion', 'Answer to 6. Name a river.'],
  );
  // With nowhere to write in the table, the table is what the teacher hears about.
  for (const title of ['3. True or false?', 'True or false?']) {
    const w = typedLines(title, words([['1. Iron is hard.', '2. Tin is soft.']]));
    assert.deepEqual([labels(w), withoutSpace(w.blocks)], [[], [1]], title);
  }
  assert.deepEqual(labels(typedLines('Find the facts.', 'T   F   Iron floats.')), ['Answer to Iron floats.']);
  // Under a statement of its own "True or false?" is not a title.
  assert.deepEqual(labels(typedLines('Iron is hard.', 'True / False', 'Tin is soft.', 'True / False')), [
    'Answer to Iron is hard.',
    'Answer to Tin is soft.',
  ]);
  assert.deepEqual(labels(typedLines('Science test', 'True/False', '1. Iron is hard.   T   F')), ['Answer to 1. Iron is hard.']);
  // Over a sentence without a number nobody can tell, so it is listed. Over directions it is a title.
  assert.deepEqual(withoutSpace(typedLines(p(run('Science test', BOLD)), 'True / False', 'The sun is hot.').blocks), [1]);
  assert.deepEqual(withoutSpace(typedLines('1. Tin is soft. ____', 'True / False', 'The sun is hot.').blocks), []);
  for (const line of ['Read the text.', 'Circle the correct answer.', 'T   F   Iron is a metal.', '4. Iron is a metal.'])
    assert.deepEqual(withoutSpace(typedLines('True / False', line, '5. Iron is hard.   T   F').blocks), [], line);
  assert.deepEqual(labels(typedLines('T   F   Part of the moon is dark.', 'T   F   Use is a verb.')), [
    'Answer to Part of the moon is dark.',
    'Answer to Use is a verb.',
  ]);
});

test('a question with parts gets no box of its own, and one with a line or a table to write in no second one', () => {
  const page = (...lines: string[]) => labels(typedLines(...lines));
  assert.deepEqual(page('B. Solve for x.', 'a) 2x = 10', 'b) 3x = 12'), ['Answer to a) 2x = 10', 'Answer to b) 3x = 12']);
  assert.deepEqual(withoutSpace(typedLines('B. Solve for x.', 'a) 2x = 10', 'b) 3x = 12').blocks), []);
  assert.deepEqual(page('B. Find each sum.', '4. 5 + 7 =', '5. 8 + 6 ='), ['Answer to 4. 5 + 7 =', 'Answer to 5. 8 + 6 =']);
  assert.deepEqual(page('3. Read the text.', 'a) Describe each step.', 'Take your time.', '4. Name a river.'), [
    'Answer to 3a) Describe each step.',
    'Answer to 4. Name a river.',
  ]);
  assert.deepEqual(page('g) What is iron?', 'h) What is tin?', 'i) What is zinc?'), [
    'Answer to g) What is iron?',
    'Answer to h) What is tin?',
    'Answer to i) What is zinc?',
  ]);
  assert.deepEqual(withoutSpace(typedLines('3. Look at the cell.', 'i) What is its name?', 'ii) What does it do?').blocks), []);
  assert.deepEqual(labels(read(p(run('3. Solve each. Show your work.')) + words([['a) 5 + 7 =', 'b) 8 + 6 =']]))), [
    'Answer to 3a) 5 + 7 =',
    'Answer to 3b) 8 + 6 =',
  ]);
  assert.deepEqual(labels(read(p(run('3. Solve each.')) + words([['1) 5 + 7 =', '2) 8 + 6 =']]))), [
    'Answer to 1) 5 + 7 =',
    'Answer to 2) 8 + 6 =',
  ]);
  assert.deepEqual(labels(read(p(run('5. Explain why rivers bend.')) + words([['6. Name a river.', '7. Name a lake.']]))), [
    'Answer to 5. Explain why rivers bend.',
    'Answer to 6. Name a river.',
    'Answer to 7. Name a lake.',
  ]);
  const levels = NUMBERING.replace(
    '</w:numbering>',
    `<w:abstractNum w:abstractNumId="8">${lvl(0, 'decimal', '%1.')}${lvl(1, 'decimal', '%1.%2')}</w:abstractNum><w:num w:numId="8"><w:abstractNumId w:val="8"/></w:num></w:numbering>`,
  );
  const nested = p(run('Find the area.'), num(8)) + p(run('of the square'), num(8, 1)) + p(run('of the circle'), num(8, 1));
  assert.deepEqual(labels(readDocx(makeDocx(nested, [], { 'word/numbering.xml': levels }), DOMParser)), [
    'Answer to 1.1 of the square',
    'Answer to 1.2 of the circle',
  ]);

  assert.deepEqual(page('5. What is iron?', 'Show your work.', '____________________'), ['Answer to 5. What is iron?']);
  assert.deepEqual(page('1. Which is a mammal?', 'a) shark', 'b) dolphin', 'c) other: ____'), [
    'Question 1, after other',
    'Answer to 1. Which is a mammal?',
  ]);
  assert.deepEqual(page('7. What happened?', 'Who did it? ____'), [
    'Answer to 7. What happened?',
    'Question 7, after Who did it?',
  ]);
  assert.deepEqual(page('7. What happened?', p(run('Part B', '<w:b/>')), 'The gas is ____.'), [
    'Answer to 7. What happened?',
    'Blank, after The gas is',
  ]);
  assert.deepEqual(page('3. What is iron?', '____ 4. The sun is a star.'), [
    'Answer to 3. What is iron?',
    'Answer to 4. The sun is a star.',
  ]);
  const text = typedLines('3. Read the text.', 'What did it do? ____');
  assert.deepEqual([labels(text), withoutSpace(text.blocks)], [['Question 3, after What did it do?'], []]);
});

test('choices that only stand side by side in a table are choices all the same', () => {
  const sheet = (question: string, rows: string[][]) => read(p(run(question)) + words(rows) + p(run('4. Name a river.')));
  const four = [
    ['a) 12', 'b) 14'],
    ['c) 16', 'd) 18'],
  ];
  const all = four.flat().map((l) => `Answer to 3${l}`);
  const w = sheet('3. Find the area.', four);
  assert.deepEqual(
    [questions(w), labels(w), withoutSpace(w.blocks)],
    [['a) to d): choices?'], ['Answer to 3. Find the area.', 'Answer to 4. Name a river.'], []],
  );
  const parts = applyFix(w, [0], { kind: 'letters', are: 'parts' });
  assert.deepEqual(
    [questions(parts), labels(parts), withoutSpace(parts.blocks)],
    [[], [...all, 'Answer to 4. Name a river.'], []],
  );
  assert.deepEqual(labels(applyFix(parts, [0], { kind: 'letters', are: 'choices' })), labels(w));
  // Where the words tell, nobody is asked.
  const [one, each] = [sheet('3. What is the area?', [four.flat()]), sheet('3. Simplify.', [['a) 3x + 2x', 'b) 7y - y']])];
  assert.deepEqual([questions(one), labels(one)], [[], ['Answer to 3. What is the area?', 'Answer to 4. Name a river.']]);
  assert.deepEqual(
    [questions(each), labels(each)],
    [[], ['Answer to 3a) 3x + 2x', 'Answer to 3b) 7y - y', 'Answer to 4. Name a river.']],
  );
  // What the words are matched with gets no box, but a question next to a number does.
  const words2 = [
    ['1. osmosis', 'a. how water moves'],
    ['2. cell', 'b. the smallest unit of life'],
  ];
  for (const order of ['Match the words with their meanings.', 'Match each word with its meaning.']) {
    const match = read(p(run(order)) + words([['Word', 'Meaning'], ...words2]));
    assert.deepEqual([labels(match), withoutSpace(match.blocks)], [['Answer to 1. osmosis', 'Answer to 2. cell'], []], order);
  }
  assert.deepEqual(labels(typedLines(...words2.map((row) => row.join('          ')), '3. Simplify.          a) 3x + 2x')), [
    'Answer to 1. osmosis',
    'Answer to 2. cell',
    'Answer to 3. Simplify. a) 3x + 2x',
  ]);
  assert.deepEqual(
    labels(
      read(
        words([
          ['1. Read the text.', 'a) What is iron?'],
          ['2. Look at the map.', 'b) Name a river.'],
        ]),
      ),
    ),
    ['Answer to 1a) What is iron?', 'Answer to b) Name a river.'],
  );
  const [x, y] = ['a) 2x = 10', 'b) 3x = 12'].map((l) => p(run(l)));
  for (const cells of [[cell(x), cell(y)], [cell(x + y)]])
    assert.deepEqual(labels(read(table([[cell(p(run('1. Solve for x.'))), ...cells]]))), [
      'Answer to 1a) 2x = 10',
      'Answer to 1b) 3x = 12',
    ]);
  assert.deepEqual(labels(read(table([[cell(x)], [cell(y)]]))), ['Answer to a) 2x = 10', 'Answer to b) 3x = 12']);
  // Letters on one side only: the answer goes next to the word, with or without a place for it in the row.
  const grow = [
    ['humble', 'A. to grow weak'],
    ['radiant', 'B. a greeting'],
  ];
  for (const rows of [grow, [['Word', 'Meaning'], ...grow], grow.map((row) => row.toReversed())])
    assert.deepEqual(labels(read(p(run('7. Match each word with its meaning.')) + words(rows))), [
      'Answer to humble',
      'Answer to radiant',
    ]);
  assert.equal(labels(read(p(run('Match.')) + words(grow.map((row) => ['____', ...row])))).length, 2);
  // With no numbers there is no place for the answers, so the teacher hears about it.
  assert.deepEqual(
    withoutSpace(
      read(
        p(run('Match each word with its meaning.')) +
          words([
            ['osmosis', 'how water moves'],
            ['cell', 'the smallest unit of life'],
          ]),
      ).blocks,
    ),
    [0],
  );
  assert.deepEqual(labels(read(p(run('What does the table show?')) + words([['1. osmosis', '2. cell']]))), [
    'Answer to What does the table show?',
    'Answer to 1. osmosis',
    'Answer to 2. cell',
  ]);
  // Three of them leave a cell empty in two columns. Next to each of them an empty cell is a place to write.
  const three = sheet('3. Find the area.', [
    ['a) 12', 'b) 14'],
    ['c) 16', ''],
  ]);
  assert.deepEqual(
    [questions(three), labels(three)],
    [['a) to c): choices?'], ['Answer to 3. Find the area.', 'Answer to 4. Name a river.']],
  );
  const room = sheet('3. Find the area.', [
    ['a) 12', ''],
    ['b) 14', ''],
  ]);
  assert.deepEqual([questions(room), labels(room)], [[], ['Answer to 3a) 12', 'Answer to 3b) 14', 'Answer to 4. Name a river.']]);
  // A test bank gives every letter a cell of its own, and c) stands next to a).
  const bank = sheet('3. What is the capital of France?', [
    ['a.', 'Paris', 'c.', 'Rome'],
    ['b.', 'Lyon', '', ''],
  ]);
  assert.deepEqual(
    [questions(bank), labels(bank), withoutSpace(bank.blocks)],
    [[], ['Answer to 3. What is the capital of France?', 'Answer to 4. Name a river.'], []],
  );
  const areas = sheet('3. Find the area.', [
    ['a.', '12', 'c.', '16'],
    ['b.', '14', '', ''],
  ]);
  assert.deepEqual([questions(areas), labels(areas).length], [['a to c: choices?'], 2]);
  const each3 = applyFix(areas, [0], { kind: 'letters', are: 'parts' });
  assert.deepEqual(
    [labels(each3), withoutSpace(each3.blocks)],
    [['Answer to 3a. 12', 'Answer to 3c. 16', 'Answer to 3b. 14', 'Answer to 4. Name a river.'], []],
  );
  assert.deepEqual(
    labels(
      sheet('3. Simplify.', [
        ['a.', '3x + 2x'],
        ['b.', '7y - y'],
      ]),
    ),
    ['Answer to 3a. 3x + 2x', 'Answer to 3b. 7y - y', 'Answer to 4. Name a river.'],
  );
  const shapes = read(p(run('3. Which one is a triangle?')) + table(['a.', 'b.'].map((l) => [cell(p(run(l))), cell(PICTURE)])));
  assert.deepEqual([labels(shapes), withoutSpace(shapes.blocks)], [['Answer to 3. Which one is a triangle?'], []]);
  assert.deepEqual(
    labels(
      read(
        words([
          ['1. Add.', ''],
          ['a)', '5 + 7 =', 'b)', '3 + 4 ='],
          ['c)', '9 - 2 =', ''],
        ]),
      ),
    ),
    ['Answer to 1. Add.', 'Answer to 1a) 5 + 7 =', 'Answer to 1b) 3 + 4 =', 'Answer to 1c) 9 - 2 ='],
  );
  // A table with other words in it is more than a list.
  assert.deepEqual(
    questions(
      sheet('3. Find the area.', [
        ['a) 12', 'a square'],
        ['b) 14', 'a circle'],
      ]),
    ),
    [],
  );
});

// Each: the line above a table, its rows, and what the boxes in it are called. "#" is a number that Word counts by itself.
const QUESTIONS = ['1. What is iron? | 2. What is salt?', '|', '3. What is gold? | 4. What is tin?'];
const TABLES: [above: string, rows: string[], names: string[]][] = [
  // A row of empty cells is the space of the questions above it, not of the first row, and they need no second box.
  [
    '',
    [...QUESTIONS, '|'],
    ['Answer to 1. What is iron?', 'Answer to 2. What is salt?', 'Answer to 3. What is gold?', 'Answer to 4. What is tin?'],
  ],
  [
    '',
    QUESTIONS,
    ['Answer to 1. What is iron?', 'Answer to 2. What is salt?', 'Answer to 3. What is gold?', 'Answer to 4. What is tin?'],
  ],
  [
    '',
    ['5 + 7 = | 8 + 6 =', '|', '9 + 4 = | 6 + 3 =', '|'],
    ['Answer to 5 + 7 =', 'Answer to 8 + 6 =', 'Answer to 9 + 4 =', 'Answer to 6 + 3 ='],
  ],
  [
    '',
    ['Definition | Facts', '|', 'Examples | Non-examples', '|'],
    ['Definition, table 1, row 2', 'Facts, table 1, row 2', 'Examples, table 1, row 4', 'Non-examples, table 1, row 4'],
  ],
  [
    '',
    ['Rivers | Lakes', '1. ____ | 1. ____', 'Seas | Hills', '1. ____ | 1. ____'],
    ['Rivers, table 1, row 2', 'Lakes, table 1, row 2', 'Seas, table 1, row 4', 'Hills, table 1, row 4'],
  ],
  ['', ['Name | Age', 'Ann | 12', '|'], ['Name, table 1, row 3', 'Age, table 1, row 3']],
  // Questions without a number may name columns, but not when more of them follow.
  [
    '',
    ['What is iron? | What is salt?', 'Name a river. | Name a lake.'],
    ['Answer to What is iron?', 'Answer to What is salt?', 'Answer to Name a river.', 'Answer to Name a lake.'],
  ],
  ['', ['What is iron?', '', 'What is salt?', ''], ['Answer to What is iron?', 'Answer to What is salt?']],
  ['', ['Unit 4', 'What is iron?', '', 'What is salt?', ''], ['Answer to What is iron?', 'Answer to What is salt?']],
  [
    '',
    ['What do I know? | What do I ask?', 'Iron is a metal. | Is it hard?', '|'],
    ['Answer to Is it hard?', 'Answer to What do I know?', 'Answer to What do I ask?'],
  ],
  ['', ['What is it? | Where is it?', 'Iron | In the ground'], []],
  [
    '',
    ['What did you see?', '1. What is iron?', '2. What is salt?'],
    ['Answer to 1. What is iron?', 'Answer to 2. What is salt?'],
  ],
  [
    '',
    ['No. | Word | Meaning', '1. | osmosis | how water moves', '| |'],
    ['No, table 1, row 3', 'Word, table 1, row 3', 'Meaning, table 1, row 3'],
  ],
  [
    '',
    ['Item | Price', '|', 'Total |', '|'],
    [
      'Item, table 1, row 2',
      'Price, table 1, row 2',
      'Price where Item is Total, table 1, row 3',
      'Item, table 1, row 4',
      'Price, table 1, row 4',
    ],
  ],
  // "____" and "Answer" are places to write as well, and no names.
  [
    '',
    [QUESTIONS[0], '____ | ____', QUESTIONS[2], 'Answer: ____ | Answer: ____'],
    ['Answer to 1. What is iron?', 'Answer to 2. What is salt?', 'Answer to 3. What is gold?', 'Answer to 4. What is tin?'],
  ],
  ['', ['| 5 + 7 = | 8 + 6 =', 'Answer | |'], ['Answer to 5 + 7 =', 'Answer to 8 + 6 =']],
  [
    '',
    ['Question | What is iron?', 'Answer: |', 'Question | What is salt?', 'Answer: |'],
    ['Answer to What is iron?', 'Answer to What is salt?'],
  ],
  ['', ['What is iron? | Answer:', 'What is salt? | Answer:'], ['Answer to What is iron?', 'Answer to What is salt?']],
  ...['Answer: | Answer:', 'Iron is hard. | Salt is white.'].map((row): (typeof TABLES)[number] => [
    '',
    [QUESTIONS[0], row],
    ['Answer to 1. What is iron?', 'Answer to 2. What is salt?'],
  ]),
  // Letters in a table go with the question above it, whichever way they run.
  [
    '3. Solve each.',
    ['a) 5 + 7 = | c) 9 + 4 =', 'b) 8 + 6 = | d) 6 + 3 ='],
    ['Answer to 3a) 5 + 7 =', 'Answer to 3c) 9 + 4 =', 'Answer to 3b) 8 + 6 =', 'Answer to 3d) 6 + 3 ='],
  ],
  ['3. Solve each.', ['a) x = ____ | b) y = ____'], ['Question 3a, after x =', 'Question 3b, after y =']],
  ['3. Solve each.', ['a) 5 + 7 = |', 'b) 8 + 6 = |'], ['Answer to 3a) 5 + 7 =', 'Answer to 3b) 8 + 6 =']],
  [
    '3. Complete the table.',
    ['Part | Answer', 'a) 5 + 7 = |', 'b) 8 + 6 = |'],
    ['Answer to 3a) 5 + 7 =', 'Answer to 3b) 8 + 6 ='],
  ],
  ['3. Draw each shape.', ['a) | b)', '|'], ['Answer to 3a)', 'Answer to 3b)']],
  [
    '3. Name four rivers.',
    ['a) | b)', 'c) | d)'],
    ['a', 'b', 'c', 'd'].map((letter) => `Question 3${letter}, after Name four rivers`),
  ],
  // Lines to write on belong to the question above the table, with the numbers they have.
  [
    '5. Name four rivers.',
    ['1. ____ | 3. ____', '2. ____ | 4. ____'],
    [1, 3, 2, 4].map((n) => `Question 5, blank ${n} of 4, after Name four rivers`),
  ],
  ['5. Name two rivers.', ['a) ____ | b) ____'], ['Question 5a, after Name two rivers', 'Question 5b, after Name two rivers']],
  ['Name two rivers.', ['1. ____ | 2. ____'], ['Answer 1 to Name two rivers.', 'Answer 2 to Name two rivers.']],
  ['', ['1. ____ | 2. ____ |'], ['Question 1', 'Question 2']],
  // A number in a cell of its own belongs to what stands next to it.
  ...['1.', '#'].flatMap((one): typeof TABLES => [
    ['', [`${one} | What is iron?`], ['Answer to 1. What is iron?']],
    ['', [`${one} | What is iron? |`], ['Answer to 1. What is iron?']],
    ...['', ' |'].map((room): (typeof TABLES)[number] => ['', [`${one} | 5 + 7 =${room}`], ['Answer to 1. 5 + 7 =']]),
    ['', [`${one} | Name a river.`], ['Answer to 1. Name a river.']],
    ...[' | T   F', '   T / F'].map((pair): (typeof TABLES)[number] => [
      '',
      [`${one} | Iron is a metal.${pair}`],
      ['Answer to 1. Iron is a metal.'],
    ]),
    ['', [`${one} | What is iron? ____`], ['Question 1, after What is iron?']],
    [
      '',
      [`${one} | Iron is a ____ and salt is a ____.`],
      ['Question 1, blank 1 of 2, after Iron is a', 'Question 1, blank 2 of 2, after and salt is a'],
    ],
    ['', ['No. | Word | Meaning', `${one} | osmosis |`], ['Meaning where Word is osmosis, table 1, row 2']],
    ['', ['No. | Question | Answer', `${one} | What is iron? |`], ['Answer to 1. What is iron?']],
    ['', ['No. | Answer', `${one} |`], ['Answer where No is 1, table 1, row 2']],
    ['', [`${one} |`], ['Answer to 1.']],
  ]),
  [
    '',
    ['Question 1: | What is iron? |', 'Q2. | Salt is a ____.'],
    ['Answer to Question 1: What is iron?', 'Question 2, after Salt is a'],
  ],
  ['3. Solve each.', ['a) | 5 + 7 =', 'b) | 8 + 6 ='], ['Answer to 3a) 5 + 7 =', 'Answer to 3b) 8 + 6 =']],
  // With nothing next to it or under it, it is a place to write. In a proof the other column is printed.
  [
    '',
    ['Statements | Reasons', '1. AB = CD | 1. Given', '2. BC = BC | 2.', '3. | 3. Reflexive', '4. | 4.'],
    ['Answer to 2. BC = BC', 'Answer to 3. Reflexive', 'Statements, table 1, row 5', 'Reasons, table 1, row 5'],
  ],
  [
    '',
    ['Rivers | Lakes', '1. | 1.', '2. | 2.'],
    ['Rivers, table 1, row 2', 'Lakes, table 1, row 2', 'Rivers, table 1, row 3', 'Lakes, table 1, row 3'],
  ],
  ['', ['1. | 2. | 3.', '4. | 5. | 6.'], [1, 2, 3, 4, 5, 6].map((n) => `Question ${n}`)],
  ['', ['Word | Meaning', '1. osmosis | a.', '2. cell | b.'], ['Answer to 1. osmosis', 'Answer to 2. cell']],
  ['', ['Question | 1. | 2.', 'Answer | B | A'], ['no box in line 1']],
  // Next to an example, or over empty cells, it needs no place itself.
  ['', ['No. | Word | Opposite', '1. | hot | cold', '2. | big |'], ['Opposite where Word is big, table 1, row 3']],
  ['', ['Word | Opposite', '1. hot | cold', '2. big |'], ['Answer to 2. big']],
  ['', ['1. iron | 2. salt', '3. tin |'], ['Answer to 1. iron', 'Answer to 2. salt', 'Answer to 3. tin']],
  ['', ['| 1. | 2.', 'Ann | |'], ['Ann for 1, table 1, row 2', 'Ann for 2, table 1, row 2']],
  ['', ['1. | 2.', 'Lima | Rome', '____ | ____'], ['Answer to 1.', 'Answer to 2.']],
  // Word's own number is a line to write on when it is the only place, or stands where a word should go.
  ['', ['# | Iron is a metal.', '# | Salt is a metal.'], ['Answer to 1. Iron is a metal.', 'Answer to 2. Salt is a metal.']],
  ['8. Match.', ['# | osmosis | how water moves'], ['Answer to 1. osmosis']],
  ['', ['Rivers | Lakes', '# | #'], ['Rivers, table 1, row 2', 'Lakes, table 1, row 2']],
  ['', ['Word | Meaning', '# |'], ['Word, table 1, row 2', 'Meaning, table 1, row 2']],
  [
    '',
    ['Word | Meaning | Example', '# | how water moves |'],
    ['Word for how water moves, table 1, row 2', 'Example for how water moves, table 1, row 2'],
  ],
  // Words to match: the box is for "1. osmosis", wherever it stands.
  ...[
    '| 1. osmosis | a. how water moves',
    '1. osmosis | | a. how water moves',
    '1. osmosis | a. how water moves |',
    '____ | 1. | osmosis',
  ].map((row): (typeof TABLES)[number] => [
    '8. Match.',
    [row, row.replace('1', '2').replace('osmosis', 'cell')],
    ['Answer to 1. osmosis', 'Answer to 2. cell'],
  ]),
  [
    'Write T or F in front of each sentence.',
    ['| 1. The sun is a star.', '| 2. The moon is a star.'],
    ['Answer to 1. The sun is a star.', 'Answer to 2. The moon is a star.'],
  ],
  ['8. Match.', ['a. osmosis ____ | 1. how water moves'], ['Question 8a, after osmosis']],
  ['', ['____ 1. What is iron? | 2. What is salt?'], ['Answer to 1. What is iron?', 'Answer to 2. What is salt?']],
  ['', ['5 + 7 = | | 8 + 6 = |'], ['Answer to 5 + 7 =', 'Answer to 8 + 6 =']],
  ['True or false', ['a) Iron is a metal. | b) Air is a gas.'], ['Answer to a) Iron is a metal.', 'Answer to b) Air is a gas.']],
  // Letters that stand apart from their words: the teacher has to look, because only the words tell what they are.
  ['', ['1. | Add.', 'a) | 5 + 7 = ____', 'b) | 3 + 4 ='], ['Question 1a, after 5 + 7 =', 'Answer to 1b) 3 + 4 =']],
  ['', ['1. | Round to the nearest ten.', 'a) | 47', 'b) | 82'], ['Answer to 1a) 47', 'Answer to 1b) 82']],
  ['', ['| Mon | Tue', '9:00 | |'], ['Mon for 9:00, table 1, row 2', 'Tue for 9:00, table 1, row 2']],
  ['', ['| Mon | Tue', '| |'], ['Table 1, row 2, column 1', 'Mon, table 1, row 2', 'Tue, table 1, row 2']],
  // The questions may be numbered down the columns, have no number, or stand under a title or next to an empty column.
  [
    '',
    ['1. 5 + 7 = | 3. 3 + 4 = | 4. 9 - 2 =', '2. 6 + 6 = | |'],
    ['Answer to 1. 5 + 7 =', 'Answer to 3. 3 + 4 =', 'Answer to 4. 9 - 2 =', 'Answer to 2. 6 + 6 ='],
  ],
  [
    '',
    ['Fractions', '1. 5 + 7 = | 2. 3 + 4 = | 3. 9 - 2 =', '4. 6 + 6 = | 5. 8 + 1 = |'],
    ['Answer to 1. 5 + 7 =', 'Answer to 2. 3 + 4 =', 'Answer to 3. 9 - 2 =', 'Answer to 4. 6 + 6 =', 'Answer to 5. 8 + 1 ='],
  ],
  [
    '',
    ['5 + 7 = | 3 + 4 = | 9 - 2 =', '6 + 6 = | |'],
    ['Answer to 5 + 7 =', 'Answer to 3 + 4 =', 'Answer to 9 - 2 =', 'Answer to 6 + 6 ='],
  ],
  [
    '',
    ['What is iron? | What is salt? | What is tin?', 'What is gold? | What is air? |'],
    ['iron', 'salt', 'tin', 'gold', 'air'].map((what) => `Answer to What is ${what}?`),
  ],
  [
    '',
    ['1. What is iron? | | 2. What is salt?', '3. What is tin? | | 4. What is gold?'],
    ['iron', 'salt', 'tin', 'gold'].map((what, i) => `Answer to ${i + 1}. What is ${what}?`),
  ],
  ['Add.', ['a) 5 + 7 = | b) 3 + 4 = |'], ['Answer to a) 5 + 7 =', 'Answer to b) 3 + 4 =']],
  // One place before two questions is for the first, and one for each is for the question after it.
  ['8. Match.', ['| 1. osmosis | 2. cell'], ['Answer to 1. osmosis', 'Answer to 2. cell']],
  ...['____ | 1. osmosis | ____ | 2. cell', '| 1. | osmosis | | 2. | cell', '1. | ____ | osmosis | 2. | ____ | cell'].map(
    (row): (typeof TABLES)[number] => ['8. Match.', [row], ['Answer to 1. osmosis', 'Answer to 2. cell']],
  ),
  [
    '8. Match.',
    ['____ | 1. osmosis | ____ | 2. cell', '____ | 3. tissue | |'],
    ['Answer to 1. osmosis', 'Answer to 2. cell', 'Answer to 3. tissue'],
  ],
  [
    '',
    ['| 1. What is iron? | ____ | 2. What is salt? | ____'],
    ['Answer to 1. What is iron? 1 of 2', 'Answer to 1. What is iron? 2 of 2', 'Answer to 2. What is salt?'],
  ],
  ...[
    'T F | 1. Iron is hard. | T F | 2. Tin is soft.',
    '1. Iron is hard. | T F | 2. Tin is soft. | T F',
    '1. | T F | Iron is hard. | 2. | T F | Tin is soft.',
  ].map((row): (typeof TABLES)[number] => ['', [row], ['Answer to 1. Iron is hard.', 'Answer to 2. Tin is soft.']]),
  // What to choose from has the only box of its row, also next to a question or without a full stop.
  ...['T   F', 'Yes / No', '☐ True ☐ False'].flatMap((pair) =>
    ['1. Is iron hard? | 2. Is tin soft?', '1. Iron is hard | 2. Tin is soft', 'Is iron hard? | Is tin soft?'].flatMap(
      (both): typeof TABLES => {
        const said = both.split(' | ');
        return [(one: string) => `${one} | ${pair}`, (one: string) => `${pair} | ${one}`].map((row) => [
          '',
          said.map(row),
          said.map((one) => `Answer to ${one}`),
        ]);
      },
    ),
  ),
  ['', ['Iron is hard | T   F', 'Tin is soft | T   F'], ['Iron is hard, table 1, row 1', 'Tin is soft, table 1, row 2']],
  ['', ['1. | Is iron hard? | T   F', '2. | Is tin soft? | T   F'], ['Answer to 1. Is iron hard?', 'Answer to 2. Is tin soft?']],
  ['', ['1. Is iron hard? | Yes   No | Why?'], ['Answer to 1. Is iron hard?', 'Answer to Why?']],
  ['', ['Statement | T   F', 'Iron is hard. | T   F'], ['T F where Statement is Iron is hard, table 1, row 2']],
  [
    '',
    ['T F | 1. Iron is hard. | T F | 2. Tin is soft.', 'T F | 3. Air is wet. | |'],
    ['Answer to 1. Iron is hard.', 'Answer to 2. Tin is soft.', 'Answer to 3. Air is wet.'],
  ],
  // Under "1." nothing is written when its words stand next to it.
  ['', ['1. | What is iron?', '| ____', '2. | What is salt?', '|'], ['Answer to 1. What is iron?', 'Answer to 2. What is salt?']],
  ['', ['1. | osmosis | 2. | cell', '| | |'], ['Answer to 1. osmosis', 'Answer to 2. cell']],
  [
    '',
    ['1. What is iron? | 2. What is salt?', '| |'],
    ['Answer to 1. What is iron?', 'Answer to 2. What is salt?', 'Table 1, row 2, column 3'],
  ], // that row has a cell too many
  ['', ['1. | ____ | 2. | ____'], ['Answer to 1.', 'Answer to 2.']],
  // One place after a) and b) is for their question, and what names a column leaves nothing over.
  ['', ['1. Add. | a) 5 + 7 = | b) 3 + 4 = |'], ['Answer to 1. Add.']],
  [
    '',
    ['Question | What do you think? | Why?', 'Is water wet? | |'],
    ['What do you think? for Is water wet?, table 1, row 2', 'Why? for Is water wet?, table 1, row 2'],
  ],
  [
    '',
    ['What do you see? | Why?', 'Is water wet? |'],
    ['Answer to What do you see?', 'Answer to Why?', 'Answer to Is water wet?'],
  ], // as three questions in two columns: better a box too many than none
  ['', ['Cell 1 | Cell 2 | Difference', '1. osmosis | 2. diffusion |'], ['Answer to 1. osmosis']],
];
test('tables: a box is named after the question it stands next to or under, and every question has one', () => {
  const grid = (rows: string[]) =>
    table(
      rows.map((row) =>
        row
          .split('|')
          .map((t) => t.trim())
          .map((t) => cell(t === '#' ? p('', num(1)) : p(t && typed(t)))),
      ),
    );
  for (const [above, rows, names] of TABLES) {
    const w = read((above && p(run(above))) + grid(rows));
    assert.deepEqual(
      [...labels(w), ...withoutSpace(w.blocks).map((i) => `no box in line ${i + 1}`)],
      names,
      [above, ...rows].join(' / '),
    );
  }
  // One wide cell cannot be the space of two questions, but two cells can be the space of a wide one. A wide title names no
  // columns.
  const wide = (text: string) => cell(p(run(text)), '<w:gridSpan w:val="2"/>');
  const [both, none] = [(row: string) => row.split(' | ').map((t) => cell(p(run(t)))), [cell(p('')), cell(p(''))]];
  assert.deepEqual(labels(read(table([both(QUESTIONS[0]), [wide('')]]))), [
    'Answer to 1. What is iron? table 1, row 1',
    'Answer to 2. What is salt?',
    'Answer to 1. What is iron? table 1, row 2',
  ]);
  assert.deepEqual(labels(read(table([[wide('1. What is iron?')], none]))), [
    'Answer to 1. What is iron? 1 of 2',
    'Answer to 1. What is iron? 2 of 2',
  ]);
  assert.deepEqual(labels(read(table([both('Name | Age'), none, [wide('Group B')], none]))), [
    'Name, table 1, row 2',
    'Age, table 1, row 2',
    'Name, table 1, row 4',
    'Age, table 1, row 4',
  ]);
  const [down, rest] = [(text: string) => cell(p(run(text)), '<w:vMerge w:val="restart"/>'), cell(p(''), '<w:vMerge/>')];
  // What a joined cell leaves in the next row is no space, and neither is a picture.
  const [iron, salt] = QUESTIONS[0].split(' | ');
  for (const rows of [
    [
      [down(iron), down(salt)],
      [rest, rest],
    ],
    [
      [down(iron), cell(p(run(salt)))],
      [rest, none[0]],
    ],
    [both(QUESTIONS[0]), [cell(PICTURE), none[0]]],
  ])
    assert.ok(labels(read(table(rows))).includes('Answer to 1. What is iron?'));
  assert.deepEqual(labels(read(table([[cell(p(run('1.'))), cell(p(image(1, 'Picture 1', 1, 1, 'a cat'))), none[0]]]))), [
    'Answer to 1. a cat',
  ]);
  // A number may stand next to both its question and the space under that.
  assert.deepEqual(
    labels(
      read(
        table(
          ['iron', 'salt'].flatMap((what, i) => [
            [down(`${i + 1}.`), cell(p(run(`What is ${what}?`)))],
            [rest, none[0]],
          ]),
        ),
      ),
    ),
    ['Answer to 1. What is iron?', 'Answer to 2. What is salt?'],
  );
  // A number with words under it in the same cell is not answered by the box next to it.
  assert.deepEqual(
    withoutSpace(read(table([[cell(p(run('1.')) + p(run('Iron is a metal.'))), cell(p(run('What is salt?')))]])).blocks),
    [0],
  );
  // The questions are no names of columns, also with space between them, and lines have none.
  for (const rows of [
    [...QUESTIONS, '|'],
    ['1. ____ | 2. ____', '3. ____ | 4. ____'],
  ])
    assert.deepEqual(
      review(read(grid(rows))).blocks[0].problems.filter(({ code }) => code !== 'blank'),
      [],
    );
});

// " | " between cells and " / " between the lines in one. "v " starts a cell that is joined down, "^" is what it leaves in the
// next row, and a row with one cell is as wide as the table.
const IRON = ['a) a metal | b) a gas', 'c) a salt | d) a rock'];
const [ONE, SUMS] = [
  ['Answer to 1. What is iron?'],
  ['Answer to 1a) 5 + 7 =', 'Answer to 1b) 3 + 4 =', 'Answer to 2a) 9 - 2 =', 'Answer to 2b) 8 - 3 ='],
];
const CELLS: [rows: string[], names: string[], asked?: string][] = [
  // "#" is a picture, "*" starts bold words
  // Choices share one box, whichever cells they stand in.
  [['1. What is iron?', ...IRON], ONE],
  [
    ['1. What is iron? | a) a metal | b) a gas', '2. What is air? | a) a metal | b) a gas'],
    [...ONE, 'Answer to 2. What is air?'],
  ],
  [
    ['1. What is iron? | 2. What is air?', 'a) a metal / b) a gas | a) a metal / b) a gas'],
    [...ONE, 'Answer to 2. What is air?'],
  ],
  [
    ['What is iron? | What is air?', 'a) a metal / b) a gas | a) a metal / b) a gas'],
    ['Answer to What is iron?', 'Answer to What is air?'],
  ],
  [['v 1. What is iron? | a) a metal', '^ | b) a gas', '^ | c) a salt'], ONE],
  [['Question | Choices', '1. What is iron? | a) a metal / b) a gas'], ONE],
  [['1. | What is iron? | a) a metal / b) a gas'], ONE],
  [['1. | Iron is | a) a metal | b) a gas'], ['Answer to 1. Iron is']],
  [['1. What is iron? | 2 points | a) a metal | b) a gas'], ONE],
  [['1. What is iron? | a) a metal | b) a gas | Look it up.'], ONE],
  [['1. What is iron? | *2 points | a) a metal | b) a gas'], ONE],
  [['# / 1. What is this? | a) a metal / b) a gas'], ['Answer to 1. What is this?']],
  [['1. What is iron? | Choose one.', '#', ...IRON], ONE],
  // Its own place in the table is enough.
  [['1. What is iron? | a) a metal / b) a gas |'], ONE],
  [['1. What is iron? |', 'a) a metal | b) a gas'], ONE],
  [['# / 1. What is iron? | a) a metal / b) a gas |'], ONE],
  [['v 1. Choose the metal. | a) iron | v ', '^ | b) salt | ^'], ['Answer to 1. Choose the metal.']],
  [['1. What is iron?', ...IRON, 'Answer: ____'], ONE],
  [['1. What is iron?', IRON[0], 'Answer: ____'], ONE],
  [['1. | What is iron? | a) a metal', '| | b) a gas', 'Answer: ____'], ONE],
  [
    ['1. What is iron? |', ...IRON, '2. What is air? |', IRON[0]],
    [...ONE, 'Answer to 2. What is air?'],
  ],
  [
    ['1. What is iron? | 2. What is air?', 'a) a metal | a) a gas', 'b) a salt | b) a rock', '|'],
    [...ONE, 'Answer to 2. What is air?'],
  ],
  // The cell after the last letter and the cells under a question next to its letters are only left empty.
  [['1. What is iron?', 'a) a metal | b) a gas', 'c) a salt |'], ONE],
  [
    ['1. What is iron? | a) a metal', '| b) a gas', '| c) a salt', '2. What is air? | a) a gas', '| b) a rock'],
    [...ONE, 'Answer to 2. What is air?'],
  ],
  [['1. | What is iron? | a) a metal', '| | b) a gas'], ONE],
  [['1. | The capital of France is | a) Rome', '| | b) Paris'], ['Answer to 1. The capital of France is']],
  [
    ['1. | What is iron?', '| a) a metal', '| b) a gas', '2. | What is air?', '| a) a metal', '| b) a gas'],
    [...ONE, 'Answer to 2. What is air?'],
  ],
  [['1. | Add.', '| a) 5 + 7 =', '| b) 3 + 4 ='], SUMS.slice(0, 2)],
  // A letter may have a cell of its own.
  [['1. What is iron?', 'a) | a metal | c) | a salt', 'b) | a gas | |'], ONE],
  [['1. | The capital of France is | a) | Rome | b) | Paris'], ['Answer to 1. The capital of France is']],
  [
    ['1. True or false? | a) | Iron is a metal.', '| b) | Air is a gas.'],
    ['Answer to 1a) Iron is a metal.', 'Answer to 1b) Air is a gas.'],
  ],
  [
    ['1. Add. |', 'a) | 5 + 7 = | b) | 3 + 4 =', 'c) | 9 - 2 = | |'],
    ['Answer to 1. Add.', ...SUMS.slice(0, 2), 'Answer to 1c) 9 - 2 ='],
  ],
  [['1. | Add. | a) 5 + 7 =', '| | b) 3 + 4 ='], SUMS.slice(0, 2)],
  [
    ['1. True or false? | a) Iron is a metal.', '| b) Air is a gas.'],
    ['Answer to 1a) Iron is a metal.', 'Answer to 1b) Air is a gas.'],
  ],
  [
    ['1. Find the area. | a) 12 |', '| b) 14 |'],
    ['Answer to 1a) 12', 'Answer to 1b) 14'],
  ],
  // Where the words do not tell, the teacher is asked.
  [['1. Find the area. | a) 12', '| b) 14'], ['Answer to 1. Find the area.'], 'a) and b) of question 1: choices?'],
  [['1. Find the area.', 'a) 12 | b) 14', 'c) 16 | d) 18'], ['Answer to 1. Find the area.'], 'a) to d) of question 1: choices?'],
  [['1. Find the area.', 'a) 12 | b) 14', 'c) 16 |'], ['Answer to 1. Find the area.'], 'a) to c) of question 1: choices?'],
  [['1. Find the area.', 'a) | 12 | b) | 14'], ['Answer to 1. Find the area.'], 'a) and b) of question 1: choices?'],
  [['1. | Find the area. | a) 12 / b) 14'], ['Answer to 1. Find the area.'], 'a) and b) of "Find the area.": choices?'],
  // Parts get one each, with the number of their question.
  [['1. Add. | a) 5 + 7 = | b) 3 + 4 =', '2. Subtract. | a) 9 - 2 = | b) 8 - 3 ='], SUMS],
  [['1. Add.', 'a) 5 + 7 = | b) 3 + 4 =', '2. Subtract.', 'a) 9 - 2 = | b) 8 - 3 ='], SUMS],
  [['1. | 2.', 'a) 5 + 7 = | a) 9 - 2 =', 'b) 3 + 4 = | b) 8 - 3 ='], [0, 2, 1, 3].map((k) => SUMS[k])],
  [
    ['1. Add.', 'a) 5 + 7 = | b) 3 + 4 =', 'c) 9 - 2 = |'],
    [...SUMS.slice(0, 2), 'Answer to 1c) 9 - 2 ='],
  ],
  [
    ['1. Add. |', 'a) 5 + 7 = | b) 3 + 4 ='],
    ['Answer to 1. Add.', ...SUMS.slice(0, 2)],
  ],
  [
    ['1. Add.', 'a) 5 + 7 = | b) 3 + 4 =', 'Answer: ____'],
    [...SUMS.slice(0, 2), 'Answer to 1. Add.'],
  ],
  [['1. Add.', 'a) 5 + 7 = | b) 3 + 4 =', '|', '2. Subtract.', 'a) 9 - 2 = | b) 8 - 3 =', '|'], SUMS],
  [
    ['1. Add. | 2. Subtract.', 'a) 5 + 7 = ____ | a) 9 - 2 = ____', 'b) 3 + 4 = ____ | b) 8 - 3 = ____'],
    ['Question 1a, after 5 + 7 =', 'Question 2a, after 9 - 2 =', 'Question 1b, after 3 + 4 =', 'Question 2b, after 8 - 3 ='],
  ],
  ...['', ' |'].map((room): (typeof CELLS)[number] => [
    [`v 1. Solve for x. | a) 2x = 10${room}`, `^ | b) 3x = 12${room}`],
    ['Answer to 1a) 2x = 10', 'Answer to 1b) 3x = 12'],
  ]),
  [['1. What is iron? / 2. Add. | a) 5 + 7 = | b) 3 + 4 ='], [...ONE, 'Answer to 2a) 5 + 7 =', 'Answer to 2b) 3 + 4 =']],
  [
    ['1. Sums | a) 5 + 7 =', '2. More sums | a) 9 - 2 ='],
    ['Answer to 1. Sums', 'Answer to 1a) 5 + 7 =', 'Answer to 2. More sums', 'Answer to 2a) 9 - 2 ='],
  ],
  [
    ['1. True or false?', 'a) Iron is a metal. | b) Air is a gas.'],
    ['Answer to 1a) Iron is a metal.', 'Answer to 1b) Air is a gas.'],
  ],
  [
    ['1. Read the map.', 'a) Where is Lima?', 'b) Where is Rome?', 'Answer: ____'],
    ['Answer to 1a) Where is Lima?', 'Answer to 1b) Where is Rome?'],
  ],
  [
    ['1. Read the map. |', 'a) Where is Lima? |', 'b) Where is Rome? |'],
    ['Answer to 1. Read the map.', 'Answer to 1a) Where is Lima?', 'Answer to 1b) Where is Rome?'],
  ],
  // Words to match are no choices, and "Part B" or "B." starts something new.
  [['1. osmosis / 2. cell | a. how water moves / b. a small part / c. a rock'], ['Answer to 1. osmosis', 'Answer to 2. cell']],
  [
    ['1. osmosis / 2. cell | a. how water moves ____ / b. a small part ____'],
    ['Question a, after how water moves', 'Question b, after a small part'],
  ],
  [
    ['1. What is iron?', '*Part B', 'a) What is air?', 'b) What is salt?'],
    [...ONE, 'Answer to a) What is air?', 'Answer to b) What is salt?'],
  ],
  [
    ['1. osmosis | a. how water moves', '2. cell | b. a small part', '| c. a rock', '| d. a river'],
    ['Answer to 1. osmosis', 'Answer to 2. cell'],
  ],
  [
    ['1. compare | a. to say how things are alike', '2. explain | b. to say why'],
    ['Answer to 1. compare', 'Answer to 2. explain'],
  ],
  [
    ['2. What is iron?', 'B. Look at the map.', '3. What is air?'],
    ['Answer to 2. What is iron?', 'Answer to 3. What is air?'],
  ],
];
test('letters in the cells of a table go with the question next to them or above them', () => {
  const inside = (t: string) =>
    t
      .replace(/^(?:v\b ?|\^)/, '')
      .split(' / ')
      .map((l) => (l === '#' ? PICTURE : p(l && run(l.replace('*', ''), l.startsWith('*') ? BOLD : ''))))
      .join('');
  const grid = (rows: string[]) => {
    const cells = rows.map((row) => row.split('|').map((t) => t.trim()));
    const wide = Math.max(...cells.map((row) => row.length));
    return table(
      cells.map((row) =>
        row.map((t) =>
          cell(
            inside(t),
            /^v\b/.test(t)
              ? '<w:vMerge w:val="restart"/>'
              : t === '^'
                ? '<w:vMerge/>'
                : row.length < wide
                  ? `<w:gridSpan w:val="${wide}"/>`
                  : '',
          ),
        ),
      ),
    );
  };
  for (const [rows, names, asked] of CELLS) {
    const w = read(grid(rows));
    assert.deepEqual([labels(w), questions(w)], [names, asked ? [asked] : []], rows.join(' // '));
    if (!rows.includes('B. Look at the map.')) assert.deepEqual(withoutSpace(w.blocks), [], rows.join(' // '));
  }
  assert.deepEqual(withoutSpace(read(grid(['Circle the correct answer. | their, there'])).blocks), [0]);
  // An empty cell that no question leaves empty is the place to write: "@".
  for (const [name, ...rows] of [
    ['Answer to b. carrot', 'Fruit | a. apple', '@ | b. carrot'],
    ['Answer to b. carrot', 'a) What is iron? | Why?', 'b. carrot | @'],
    ['Answer to 1b)', '1. Name two rivers.', 'a) | Nile', 'b) | @'],
    ['Answer to 1. osmosis', '1. Word | 2. Meaning', '1. osmosis | @'],
    ['Answer to 3. 9 - 2 =', '1. | 5 + 7 = | | 2. | 3 + 4 = |', '3. | 9 - 2 = | @ | | |'],
    ['Answer to 2. What is salt?', 'Ann | 1. What is iron? | | 2. What is salt? | @'],
  ]) {
    const { blocks } = read(grid(rows.map((row) => row.replace('@', ''))));
    const place = (blocks[0] as TableBlock).rows.at(-1)![
      rows
        .at(-1)!
        .split('|')
        .findIndex((text) => text.includes('@'))
    ];
    assert.deepEqual(
      boxesOf(blocks)
        .get(place)
        ?.map((box) => box.name),
      [name],
      rows.join(' // '),
    );
  }
  // The answer of the teacher changes the boxes in all those cells, and only there.
  const w = read(grid(['1. Find the area. | a) 12 / b) 14 | c) 16', '2. Find the perimeter. | a) 22 | b) 24']));
  const parts = applyFix(w, [0, 0, 0, 0], { kind: 'letters', are: 'parts' });
  assert.deepEqual(
    [labels(parts), questions(parts)],
    [
      ['Answer to 1a) 12', 'Answer to 1b) 14', 'Answer to 1c) 16', 'Answer to 2. Find the perimeter.'],
      ['a) and b) of question 2: choices?'],
    ],
  );
  assert.deepEqual(labels(applyFix(parts, [0, 0, 0, 0], { kind: 'letters', are: 'choices' })), labels(w));
  for (const rows of [
    ['1. Find the area. | a) 12', '| b) 14'],
    ['1. Find the area. | a) | 12', '| b) | 14'],
  ]) {
    const fixed = applyFix(read(grid(rows)), [0, 0, 0, 0], { kind: 'letters', are: 'parts' });
    assert.deepEqual([labels(fixed), withoutSpace(fixed.blocks)], [['Answer to 1a) 12', 'Answer to 1b) 14'], []]);
  }
});

test('questions side by side in a table get one box each, and what is left over after the last one gets none', () => {
  const SUMS = ['5 + 7 =', '3 + 4 =', '9 - 2 =', '6 + 6 =', '8 + 1 =', '7 - 3 =', '2 + 9 ='];
  const SETS: ((no: string, sum: string) => string[])[] = [
    (no, sum) => [`${no} ${sum}`],
    (no, sum) => [no, sum],
    (no, sum) => [`${no} ${sum}`, ''],
    (no, sum) => ['', `${no} ${sum}`],
    (no, sum) => [no, sum, ''],
    (no, sum) => [no, `${sum} ____`],
  ];
  for (const set of SETS)
    for (const under of [false, true])
      for (const wide of [2, 3, 4])
        for (const many of [2, 3, 4, 5, 7]) {
          const cells = SUMS.slice(0, many).flatMap((sum, i) => set(`${i + 1}.`, sum));
          if (under && cells.some((text) => !text || text.includes('_'))) continue;
          const across = (wide * cells.length) / many;
          const rows = Array.from({ length: Math.ceil(many / wide) }, (_, r) =>
            Array.from({ length: across }, (_, c) => cells[r * across + c] ?? ''),
          );
          const w = read(words(rows.flatMap((row) => (under ? [row, row.map(() => '')] : [row]))));
          const name = (sum: string, i: number) =>
            cells.some((text) => text.includes('_')) ? `Question ${i + 1}, after ${sum}` : `Answer to ${i + 1}. ${sum}`;
          assert.deepEqual(
            [labels(w), withoutSpace(w.blocks)],
            [SUMS.slice(0, many).map(name), []],
            rows.map((row) => row.join(' | ')).join(' // '),
          );
        }
  // Without numbers. The first cell is a place as well, unless the first row holds names of columns.
  const answers = (...lines: string[]) => lines.map((line) => `Answer to ${line}`);
  for (const [rows, names] of [
    [
      [
        ['', 'What is iron?'],
        ['', 'What is air?'],
      ],
      answers('What is iron?', 'What is air?'),
    ],
    [
      [
        ['', 'The sun is hot.'],
        ['', 'Ice is cold.'],
      ],
      answers('The sun is hot.', 'Ice is cold.'),
    ],
    [
      [
        ['', 'What is iron?', '', 'What is air?'],
        ['', 'Where is Lima?', '', 'Who was Cleopatra?'],
      ],
      answers('What is iron?', 'What is air?', 'Where is Lima?', 'Who was Cleopatra?'),
    ],
    [
      [
        ['', 'Question'],
        ['', 'What is iron?'],
        ['', 'What is air?'],
      ],
      answers('What is iron?', 'What is air?'),
    ],
    [[['Unit 4'], ['', 'What is iron?'], ['', 'What is air?']], answers('What is iron?', 'What is air?')],
    [
      [
        ['', 'What is it?'],
        ['iron', ''],
      ],
      ['What is it? for iron, table 1, row 2'],
    ],
    [
      [
        ['', 'What is it?'],
        ['', ''],
      ],
      ['Table 1, row 2, column 1', 'Answer to What is it?'],
    ],
    [
      [
        ['', 'What is it?'],
        ['iron', 'It is a metal.'],
      ],
      [],
    ],
    [[['What is iron?'], ['What is air?']], answers('What is iron?', 'What is air?')],
    [
      [
        ['What is iron?', 'What is air?'],
        ['Where is Lima?', ''],
      ],
      answers('What is iron?', 'What is air?', 'Where is Lima?'),
    ],
    [
      [
        ['What is iron?', 'What is air?'],
        ['', ''],
        ['Where is Lima?', ''],
      ],
      answers('What is iron?', 'What is air?', 'Where is Lima?'),
    ],
    [
      [
        ['What is iron?', 'What is air?'],
        ['tin', ''],
      ],
      ['What is air? where What is iron? is tin, table 1, row 2'],
    ],
    [
      [
        ['What is iron?', ''],
        ['What is air?', ''],
      ],
      answers('What is iron?', 'What is air?'),
    ],
  ] as [string[][], string[]][]) {
    const w = read(words(rows));
    assert.deepEqual([labels(w), withoutSpace(w.blocks)], [names, []], rows.map((row) => row.join(' | ')).join(' // '));
  }
  const [sums] = read(
    words([
      ['', '1. 5 + 7 ='],
      ['', '2. 3 + 4 ='],
    ]),
  ).blocks as TableBlock[];
  assert.deepEqual(
    sums.rows.map((_, r) => isEmptyCell(sums, r, 0)),
    [true, true],
  ); // and not after the sum in the first row alone
});

test('the teacher says what a) to d) are, for one question at a time, and only the boxes of that question change', () => {
  const answers = (w: Worksheet) => (w.blocks as TextBlock[]).map((b) => b.answer ?? 0);
  const w = typedLines(
    '3. Find the area.',
    PICTURE,
    'a) 12',
    'b) 14',
    'c) 16',
    'd) 18',
    '4. Solve for x: 2x = 10.',
    'a) x = 5',
    'b) x = 8',
    '5. Name a river.',
  );
  assert.deepEqual(answers(w), [0, 0, 0, 0, 0, 1, 0, 0, 1, 1]);
  const parts = applyFix(w, [0], { kind: 'letters', are: 'parts' });
  assert.deepEqual(answers(parts), [0, 0, 1, 1, 1, 1, 0, 0, 1, 1]);
  assert.deepEqual(labels(parts).slice(0, 2), ['Answer to 3a) 12', 'Answer to 3b) 14']);
  assert.deepEqual([questions(w), questions(parts)], [['a) to d): choices?', 'a) and b): choices?'], ['a) and b): choices?']]);
  const choices = applyFix(parts, [0], { kind: 'letters', are: 'choices' });
  assert.deepEqual(
    [answers(choices), questions(choices), labels(choices)[0]],
    [answers(w), ['a) and b): choices?'], 'Answer to 3. Find the area.'],
  );
  // Then the lines get boxes even if they read like facts.
  assert.deepEqual(
    answers(
      applyFix(typedLines('1. Photosynthesis', 'a) It happens in the leaves.', 'b) It happens in the roots.'), [0], {
        kind: 'letters',
        are: 'parts',
      }),
    ),
    [0, 1, 1],
  );
  // In a cell of a table that only sets the questions side by side.
  const side = read(
    table([[cell(p(run('1. Find the area.')) + p(run('a) 12')) + p(run('b) 14'))), cell(p(run('2. Name a river.')))]]),
  );
  const { problems } = review(side).blocks[0];
  assert.deepEqual(
    problems.map(({ code, at }) => [code, at]),
    [['choices-or-parts', [0, 0, 0, 0]]],
  );
  assert.deepEqual(
    [labels(side), labels(applyFix(side, problems[0].at!, { kind: 'letters', are: 'parts' }))],
    [
      ['Answer to 1. Find the area.', 'Answer to 2. Name a river.'],
      ['Answer to 1a) 12', 'Answer to 1b) 14', 'Answer to 2. Name a river.'],
    ],
  );
  // The lines were taken out in Word after the teacher had said it.
  assert.deepEqual(
    answers(applyFix(typedLines('3. Find the area.', '4. Name a river.'), [0], { kind: 'letters', are: 'parts' })),
    [1, 1],
  );
});

test('true or false and yes or no to circle, before or after the words, get one box named after the words', () => {
  const said = 'The war began in 1861.';
  const numbered = [
    `T   F   4. ${said}`,
    `T / F  4. ${said}`,
    `T or F 4. ${said}`,
    `(T  F)  4. ${said}`,
    `True   False   4. ${said}`,
    `4.  T   F   ${said}`,
    `4. ${said}   T / F`,
    `4. ${said}   T   F`,
    `4. ${said}\tT\tF`,
    `4. ${said} (True or False)`,
    `4. ${said} TRUE FALSE`,
    `4. ${said}   Yes / No / Maybe`,
    `Yes   No   4. ${said}`,
    `4. ${said}   Y / N`,
    `____ 4. ${said} (T/F)`,
    `4. ${said}   T / F   (1 pt)`,
  ];
  for (const line of numbered) assert.deepEqual(labels(typedLines(line)), [`Answer to 4. ${said}`], line);
  for (const line of [`T   F   ${said}`, `${said}   T   F`, `${said} (yes/no)`])
    assert.deepEqual(labels(typedLines(line)), [`Answer to ${said}`], line);
  assert.deepEqual(
    answered(
      ['Circle T for true or F for false.', 'T   F   1. The sun is a star.', 'T   F   2. The moon makes its own light.']
        .map((l) => p(run(l)))
        .join(''),
    ),
    [0, 1, 1],
  );
  assert.deepEqual(labels(typedLines('1. The sun is a star.', 'T   F', '2. Iron floats.', 'Yes / No')), [
    'Answer to 1. The sun is a star.',
    'Answer to 2. Iron floats.',
  ]);
  assert.deepEqual(labels(typedLines('The sun is a star.', 'True / False')), ['Answer to The sun is a star.']);
  assert.match(toPage(typedLines('Do you like dogs?', 'Yes / No'), 'Test.docx'), /Yes \/ No.*<textarea/s); // the box comes after the words to circle
  assert.deepEqual(labels(typedLines('4. The sun is a star, true or false?', '5. He called it “the war.”  T  F')), [
    'Answer to 4. The sun is a star',
    'Answer to 5. He called it “the war.”',
  ]);
  // Directions and titles above them get none.
  for (const lines of [
    ['Write T for true or F for false.', '____ 1. The sun is a star.', '____ 2. Iron floats.'],
    ['Circle the correct answer: T / F', '1. The sun is a star.', '2. Iron floats.'],
    ['Circle T or F.', 'T   F   1. The sun is a star.', '2. Iron floats.   T   F'],
  ]) {
    const w = typedLines(...lines);
    assert.deepEqual(
      [labels(w), withoutSpace(w.blocks)],
      [['Answer to 1. The sun is a star.', 'Answer to 2. Iron floats.'], []],
      lines[0],
    );
  }
  assert.deepEqual(withoutSpace(typedLines('Circle T or F.', 'T   F   The sun is a star.').blocks), []);
  assert.deepEqual(labels(read(p(run('Part B', '<w:b/>')) + p(run('T   F')) + p(run('1. Why?')))), ['Answer to 1. Why?']);
  assert.deepEqual(
    labels(
      typedLines(
        'What is a mammal?',
        'T   F   Iron floats.',
        'Do you like dogs?',
        'Yes / No',
        'The sun is a star.   T   F',
        '6. Why?',
      ),
    ),
    [
      'Answer to What is a mammal?',
      'Answer to Iron floats.',
      'Answer to Do you like dogs?',
      'Answer to The sun is a star.',
      'Answer to 6. Why?',
    ],
  );
  assert.deepEqual(labels(typedLines('Are these true or false?', 'T   F   Iron floats.')), ['Answer to Iron floats.']);
  assert.deepEqual(
    answered(['5. What is a mammal?', 'True / False', '6. The sun is a star.'].map((l) => p(run(l))).join('')),
    [1, 0, 1],
  ); // a line of its own over the lines that follow
  assert.deepEqual(labels(typedLines('T   F   The answer to 5 + 5 is 10.')), ['Answer to The answer to 5 + 5 is 10.']);
  // What stands under the statement is no place for T or F, unless it is a bare line.
  for (const [lines, names] of [
    [['Correction: ____'], ['Question 4, after Correction']],
    [
      ['If false, correct it: ____', '____'],
      ['Question 4, blank 1 of 2, after If false, correct it', 'Question 4, blank 2 of 2, after If false, correct it'],
    ],
    [['Why? ____'], ['Question 4, after Why?']],
    [['Explain your answer.', '____'], ['Question 4, after Explain your answer']],
    [
      ['a) Explain why.', 'b) Name a star.'],
      ['Answer to 4a) Explain why.', 'Answer to 4b) Name a star.'],
    ],
    [
      ['(1) Explain why.', '(2) Name a star.'],
      ['Answer to 4 part (1) Explain why.', 'Answer to 4 part (2) Name a star.'],
    ],
    [
      [
        words([
          ['Animal', 'Legs'],
          ['Dog', ''],
        ]),
      ],
      ['Legs where Animal is Dog, table 1, row 2'],
    ],
    [['____'], []],
    [['Answer: ____'], []],
  ])
    assert.deepEqual(
      labels(typedLines(`4. ${said}   T   F`, ...lines, '5. Name a river.')),
      [`Answer to 4. ${said}`, ...names, 'Answer to 5. Name a river.'],
      lines[0],
    );
  assert.deepEqual(labels(typedLines(`${said} Yes / No`, 'a) Explain why.', 'b) Name a star.')), [
    `Answer to ${said}`,
    'Answer to a) Explain why.',
    'Answer to b) Name a star.',
  ]);
  // In a table each row is one question, also when the first row names no columns.
  for (const rows of [
    [
      ['The sun is a star.', 'T   F'],
      ['Iron floats.', 'T   F'],
    ],
    [
      ['T / F', 'The sun is a star.'],
      ['T / F', 'Iron floats.'],
    ],
  ])
    assert.deepEqual(labels(read(words(rows))), ['Answer to The sun is a star.', 'Answer to Iron floats.']);
  for (const heads of [
    ['Statement', 'True / False'],
    ['Statement', 'Circle one'],
  ]) {
    const w = read(words([heads, ['1. The sun is a star.', 'T   F'], ['2. Iron floats.', 'T   F']]));
    assert.deepEqual(
      [labels(w), withoutSpace(w.blocks)],
      [['Answer to 1. The sun is a star.', 'Answer to 2. Iron floats.'], []],
      heads[1],
    );
  }
  for (const line of ['True or false questions are on page 4.', 'Plan T needs F more days.', 'He never says yes or no at once.'])
    assert.deepEqual(labels(typedLines(line)), [], line);
});

test('a question that is only a picture gets its box right after it, or is listed so the teacher can give it one', () => {
  const places = (w: Worksheet) =>
    toPage(w, 'Test.docx')
      .split('<section')[0]
      .match(/<img|<textarea/g);
  const homework = typedLines(
    'Do these problems from the book. Show your work.',
    PICTURE,
    PICTURE,
    '16. Is this a function? How do you know?',
  );
  assert.deepEqual(places(homework), ['<img', '<textarea', '<img', '<textarea']);
  assert.equal(homework.blocks[1].answer, 3); // "Show your work."
  assert.deepEqual([labels(homework)[0], withoutSpace(homework.blocks)], ['Answer to picture 1', []]);
  for (const order of ['Solve the following.', 'Describe each picture.'])
    assert.deepEqual(places(typedLines(order, PICTURE, PICTURE)), ['<img', '<textarea', '<img', '<textarea'], order);
  // Lines to write on under each picture are its place to answer.
  for (const above of ['Solve the following.', 'Homework']) {
    const ruled = typedLines(above, PICTURE, '____________________', PICTURE, '____________________');
    assert.deepEqual([labels(ruled), withoutSpace(ruled.blocks)], [['Answer to picture 1', 'Answer to picture 2'], []], above);
  }
  const parts = typedLines('Label the parts of the cell.', PICTURE, '1. ____', '2. ____');
  assert.deepEqual([labels(parts).length, withoutSpace(parts.blocks)], [2, []]);
  assert.deepEqual(withoutSpace(typedLines('Homework', PICTURE, '2. The gas is ____.').blocks), [1]);
  assert.deepEqual(labels(typedLines('Answer these questions about the graph.', PICTURE, 'Which town is furthest north?')), [
    'Answer to Which town is furthest north?',
  ]);
  // The last picture may go with question 7 or be a problem of its own, so the teacher hears about it.
  assert.deepEqual(withoutSpace(typedLines('Do these problems.', PICTURE, PICTURE, '7. Name a river.').blocks), [2]);
  const pasted = typedLines('Homework', PICTURE, PICTURE, '2. Find the speed of the cart in the graph.');
  assert.deepEqual([places(pasted), withoutSpace(pasted.blocks)], [['<img', '<img', '<textarea'], [1]]);
  const given = applyFix(pasted, [1], { kind: 'answer-space', lines: 1 });
  assert.deepEqual(
    [places(given), labels(given)[0], withoutSpace(given.blocks)],
    [['<img', '<textarea', '<img', '<textarea'], 'Answer to picture 1', []],
  );
  // Once it is described, the words say whether it asks anything.
  const described = (text: string) => withoutSpace(applyFix(pasted, [1], { kind: 'describe', part: 0, text }).blocks);
  assert.deepEqual(
    [described('A triangle with sides of 3, 4 and 5. What is its area?'), described('A map of the river.')],
    [[1], []],
  );
  assert.deepEqual(withoutSpace(applyFix(pasted, [1], { kind: 'decorative', part: 0 }).blocks), []);
  assert.deepEqual(
    withoutSpace(typedLines('Homework', p(image(1, 'Picture 1', 4, 3, 'A map of the river')), '2. Name a river.').blocks),
    [],
  ); // described in Word
  // Text boxes on a picture do not hide the line that speaks of it, and a picture alone in a cell is no question.
  const [first, last, page4] = ['Homework', 'Practice', 'This diagram is on page 4.'].map((l) => p(run(l)));
  const labeled = p(image(1, 'Picture 1', 4, 3) + box('nucleus') + box('cell wall'));
  for (const body of [
    first + labeled + page4,
    page4 + p(box('nucleus')) + PICTURE + last,
    first + table([[cell(PICTURE), cell(last)]]),
  ])
    assert.deepEqual(withoutSpace(read(body).blocks), []);
  // A question that speaks of the pictures under it gets its box after them.
  assert.deepEqual(places(typedLines('3. What does this picture show?', PICTURE, PICTURE)), ['<img', '<textarea', '<img']);
  for (const [question, ...pictures] of [
    ['3. What do these pictures show?', PICTURE, PICTURE],
    ['3. The area of this shape', PICTURE],
    ['3. Simplify.', PICTURE],
  ]) {
    const w = typedLines(question, ...pictures);
    assert.deepEqual(
      [places(w), labels(w), withoutSpace(w.blocks)],
      [[...pictures.map(() => '<img'), '<textarea'], [`Answer to ${question}`], []],
    );
  }
  // The teacher moves the box of question 2 to the picture under it.
  const moved = applyFix(
    applyFix(typedLines('2. Find the speed of the cart.', PICTURE), [0], { kind: 'answer-space', lines: 0 }),
    [1],
    { kind: 'answer-space', lines: 1 },
  );
  assert.deepEqual([places(moved), labels(moved)], [['<img', '<textarea'], ['Answer to 2. Find the speed of the cart.']]);
  assert.deepEqual(withoutSpace(typedLines('2. Find the speed of the cart.', PICTURE).blocks), []);
});

test('box names: the number of the question first, a label by itself, a whole question, a cell by its column and row', () => {
  const page = (...lines: string[]) => labels(typedLines(...lines));
  assert.deepEqual(page('Name: ________   Date: ____', 'Period ____', 'Score: ____ / 20'), ['Name', 'Date', 'Period', 'Score']);
  assert.deepEqual(
    page(
      '1. Solve by factoring.',
      'x = ____ or x = ____',
      '2. The speed is ____ m/s.',
      '3. What is the velocity in section A?  ____ m/s',
      '4. Name a river. ____',
    ),
    [
      'Question 1, blank 1 of 2, after x =',
      'Question 1, blank 2 of 2, after or x =',
      'Question 2, after The speed is',
      'Answer to 3. What is the velocity in section A?',
      'Answer to 4. Name a river.',
    ],
  );
  assert.deepEqual(
    page(
      '7. Look at the graph.',
      'a) The slope is ____.',
      'b) What is the speed at 3 s?',
      '8. ____ is the capital of Peru.',
      '9. What is iron?',
      'Answer: ____',
    ),
    [
      'Question 7a, after The slope is',
      'Answer to 7b) What is the speed at 3 s?',
      'Question 8, before is the capital of Peru',
      'Answer to 9. What is iron?',
    ],
  );
  assert.deepEqual(page('3. a) x = ____   b) y = ____', '4. Read.', 'a) Think.', 'i) What is tin?'), [
    'Question 3a, after x =',
    'Question 3b, after y =',
    'Answer to 4a i) What is tin?',
  ]);
  assert.deepEqual(page('2a) What is iron?', '2b) The gas is ____.'), [
    'Answer to 2a) What is iron?',
    'Question 2b, after The gas is',
  ]);
  assert.deepEqual(page('____ 1. secession   a. leaving a union', '____ 2. treaty   b. an agreement'), [
    'Answer to 1. secession',
    'Answer to 2. treaty',
  ]);
  assert.deepEqual(page('The ____ is the brain of the cell. It makes ____.'), [
    'Blank 1 of 2, after The',
    'Blank 2 of 2, after It makes',
  ]);
  assert.deepEqual(page('5. Which is greater, 0.5 or 0.45? A. 0.5  B. 0.45  C. equal (2 points)'), [
    'Answer to 5. Which is greater, 0.5 or 0.45?',
  ]);
  assert.deepEqual(page('7. Is it a mammal? ____ Why or why not? ____', '8. How tall is he?', '____ cm', 'Who is he? ____'), [
    'Question 7, blank 1 of 2, after Is it a mammal?',
    'Question 7, blank 2 of 2, after Why or why not?',
    'Question 8, blank 1 of 2, before cm',
    'Question 8, blank 2 of 2, after Who is he?',
  ]);
  assert.deepEqual(
    page('Who is he? ____', '____ The sun is a star.', '____ is the capital of Peru.', 'Name a river', '____________________'),
    ['Answer to Who is he?', 'Answer to The sun is a star.', 'Blank, before is the capital of Peru', 'Answer to Name a river'],
  );
  assert.deepEqual(page('8. How tall is he?', 'Answer: ____ cm', '9. Read.', 'a) Think.', 'i) What is tin?', 'b) Why? ____'), [
    'Answer to 8. How tall is he?',
    'Answer to 9a i) What is tin?',
    'Answer to 9b) Why?',
  ]);
  // Things to tick or to mark are told apart by their own words.
  assert.deepEqual(page('3. Which is a mammal?', '□ shark', '□ dolphin', '4. Mark each metal.', '____ iron', '____ dry ice'), [
    'Question 3, blank 1 of 2, before shark',
    'Question 3, blank 2 of 2, before dolphin',
    'Question 4, blank 1 of 2, before iron',
    'Question 4, blank 2 of 2, before dry ice',
  ]);
  // An answer may go on under its question, and a numbered line may hold nothing but a blank.
  assert.deepEqual(page('1. What is iron? ____', '____________________', '2. The war began in ____.', '3. ____', '4. ____'), [
    'Question 1, blank 1 of 2, after What is iron?',
    'Question 1, blank 2 of 2, after What is iron?',
    'Question 2, after The war began in',
    'Question 3',
    'Question 4',
  ]);
  assert.deepEqual(
    page('3. Name two rivers.', 'a. ____', 'b. ____', '4. ____', '5. Name two lakes.', '1. ____', '2. ____', '6.', '____'),
    [
      'Question 3a, after Name two rivers',
      'Question 3b, after Name two rivers',
      'Question 4',
      'Question 5, blank 1 of 2, after Name two lakes',
      'Question 5, blank 2 of 2, after Name two lakes',
      'Question 6',
    ],
  );
  assert.deepEqual(page('3. Read this.', 'Name two rivers.', '1. ____', '2. ____'), [
    'Question 3, blank 1 of 2, after Name two rivers',
    'Question 3, blank 2 of 2, after Name two rivers',
  ]);
  assert.deepEqual(page('The brain of the cell is ____.', '____________________'), [
    'Blank, after The brain of the cell is',
    'Answer to The brain of the cell is',
  ]);
  assert.deepEqual(
    page(
      '3. Simplify.',
      p(M.math(M.r('2x+3x')) + run(' = ____')),
      '4. Why?',
      '____________________ (2 points)',
      '5. Explain.',
      'Answer: ____',
    ),
    ['Question 3, after 2 x plus 3 x =', 'Answer to 4. Why?', 'Answer to 5. Explain.'],
  );
  assert.deepEqual(page('3. Solve for x.', p(run('4. ') + M.math(M.r('____+7=10')))), [
    'Answer to 3. Solve for x.',
    'Question 4, equation blank, in blank plus 7 equals 10',
  ]);
  assert.deepEqual(page('Who is he? ____ Why did he go? ____'), [
    'Blank 1 of 2, after Who is he?',
    'Blank 2 of 2, after Why did he go?',
  ]);
  assert.deepEqual(page('Hypothesis: If ____ then ____ because ____.'), [
    'Blank 1 of 3, after Hypothesis: If',
    'Blank 2 of 3, after then',
    'Blank 3 of 3, after because',
  ]);
  assert.deepEqual(page('Question 2', 'What is iron? ____', 'x = ____'), [
    'Question 2, blank 1 of 2, after What is iron?',
    'Question 2, blank 2 of 2, after x =',
  ]);
  assert.deepEqual(page('5. Solve the system.', 'x: ____ y: ____'), [
    'Question 5, blank 1 of 2, after x',
    'Question 5, blank 2 of 2, after y',
  ]);
  assert.deepEqual(page('1.', '2.', 'x = ____'), ['Question 1', 'Question 2', 'Blank, after x =']);
  assert.deepEqual(page('Name: ____', 'Date: ____', '____________________'), ['Name', 'Date', 'Blank']);
  assert.deepEqual(labels(read(p(run('3. Name a river. ____')) + p(run('Part B', '<w:b/>')) + p(run('How does it end? ____')))), [
    'Answer to 3. Name a river.',
    'Answer to How does it end?',
  ]);
  const [first, second] = ['2x=10', '3x=12'].map((text) => p(`<m:oMathPara>${M.math(M.r(text))}</m:oMathPara>`));
  assert.deepEqual(
    page(
      'Solve each equation.',
      first,
      '____________________',
      second,
      '____________________',
      '1. Use this formula.',
      first,
      '____________________',
    ),
    ['Answer to 2 x equals 10', 'Answer to 3 x equals 12', 'Answer to 1. Use this formula.'],
  );
  const inBrackets = NUMBERING.replace(
    '</w:numbering>',
    `<w:abstractNum w:abstractNumId="8">${lvl(0, 'decimal', '(%1)')}${lvl(1, 'lowerLetter', '(%2)')}</w:abstractNum><w:num w:numId="8"><w:abstractNumId w:val="8"/></w:num></w:numbering>`,
  );
  assert.deepEqual(
    labels(
      readDocx(
        makeDocx(p(run('The gas is ____.'), num(8)) + p(run('Is it heavy?'), num(8, 1)), [], {
          'word/numbering.xml': inBrackets,
        }),
        DOMParser,
      ),
    ),
    ['Question 1, after The gas is', 'Answer to 1(a) Is it heavy?'],
  );

  assert.deepEqual(
    labels(
      read(
        words([
          ['Time (s)', 'Distance (m)'],
          ['1', ''],
          ['2', ''],
        ]),
      ),
    ),
    ['Distance (m) where Time (s) is 1, table 1, row 2', 'Distance (m) where Time (s) is 2, table 1, row 3'],
  );
  assert.deepEqual(
    labels(
      read(
        words([
          ['', 'Boys', 'Girls'],
          ['Grade 5', '', '12'],
        ]),
      ),
    ),
    ['Boys for Grade 5, table 1, row 2'],
  ); // nothing names the first column
  assert.deepEqual(
    labels(
      read(
        words([
          ['Metal', 'Use'],
          ['', ''],
        ]),
      ),
    ),
    ['Metal, table 1, row 2', 'Use, table 1, row 2'],
  );
  assert.deepEqual(
    labels(
      read(
        words([
          ['What do I know?', 'What did I learn?'],
          ['', ''],
        ]),
      ),
    ),
    ['Answer to What do I know?', 'Answer to What did I learn?'],
  );
  assert.deepEqual(
    labels(
      read(
        words([
          ['', ''],
          ['', ''],
        ]),
      ),
    ).at(-1),
    'Table 1, row 2, column 2',
  );
  for (const form of [
    [
      ['Name', ''],
      ['Date', ''],
    ],
    [['Name', '', 'Date', '']],
  ])
    assert.deepEqual(labels(read(words(form))), ['Name', 'Date']);
  assert.deepEqual(
    labels(
      read(
        words([
          ['Question', 'My guess', 'Answer'],
          ['1. What is iron?', '', ''],
          ['2. What is tin?', '', 'a metal'],
        ]),
      ),
    ),
    ['My guess for 1. What is iron?, table 1, row 2', 'Answer for 1. What is iron?, table 1, row 2', 'Answer to 2. What is tin?'],
  );
  assert.deepEqual(
    labels(
      read(
        words([
          ['____ 1. osmosis', 'A. how water moves'],
          ['____ 2. photosynthesis', 'B. how plants make food'],
        ]),
      ),
    ),
    ['Answer to 1. osmosis', 'Answer to 2. photosynthesis'],
  );
  assert.deepEqual(
    labels(
      read(
        words([
          ['Word', 'Meaning'],
          ['____ (noun)', ''],
        ]),
      ),
    ),
    ['Blank, before (noun)', 'Meaning, table 1, row 2'],
  );
  assert.deepEqual(
    labels(
      read(
        p(run('3. Complete the table.')) +
          words([
            ['Time', 'Speed'],
            ['1 s', ''],
          ]) +
          p(run('The mean is ____.')),
      ),
    ),
    ['Speed where Time is 1 s, table 1, row 2', 'Question 3, after The mean is'],
  );
});

test('the lines of an answer sheet have the numbers of the questions before it, lines under a question are its own', () => {
  const lines = ['1. ____', '2. ____'];
  const questions = ['1. What is iron?', '2. What is salt?'];
  for (const title of ['Answers', 'Answer sheet:', 'Write your answers here.', p(run('Answers', BOLD))]) {
    assert.deepEqual(labels(typedLines(...questions, title, ...lines)).slice(-2), ['Question 1', 'Question 2'], title);
    const sheet =
      [...questions, '3. What is tin?', title].map((l) => (l.startsWith('<w:p>') ? l : p(run(l)))).join('') +
      words([
        ['1. ____', '3. ____'],
        ['2. ____', ''],
      ]);
    assert.deepEqual(labels(read(sheet)).slice(-3), ['Question 1', 'Question 3', 'Question 2'], title); // and none for the fourth cell
  }
  const own = ['Question 5, blank 1 of 2, after Name two rivers', 'Question 5, blank 2 of 2, after Name two rivers'];
  for (const above of [['5. Name two rivers.'], ['5. Name two rivers.', 'Write your answers on the lines.']]) {
    assert.deepEqual(labels(typedLines(...above, ...lines)), own);
    assert.deepEqual(labels(read(above.map((l) => p(run(l))).join('') + words([lines]))), own);
  }
  const last = (...above: string[]) => labels(typedLines(...above, ...lines)).slice(-2);
  assert.deepEqual(last(...questions, '3. Give two answers.'), [
    'Question 3, blank 1 of 2, after Give two answers',
    'Question 3, blank 2 of 2, after Give two answers',
  ]);
  assert.deepEqual(last('2. Name two rivers.', 'Use your atlas.'), [
    'Question 2, blank 1 of 2, after Use your atlas',
    'Question 2, blank 2 of 2, after Use your atlas',
  ]);
  assert.deepEqual(labels(typedLines('What is your answer?', '____')), ['Answer to What is your answer?']);
  assert.deepEqual(
    labels(typedLines('5. Name them.', 'Two rivers:', ...lines, 'Two lakes:', ...lines)),
    ['Two rivers', 'Two rivers', 'Two lakes', 'Two lakes'].map((of, i) => `Question 5, blank ${i + 1} of 4, after ${of}`),
  );
  assert.deepEqual(
    labels(typedLines('5. Name three rivers.', '____', '2. ____', '1. ____')),
    [1, 2, 3].map((n) => `Question 5, blank ${n} of 3, after Name three rivers`),
  ); // one has no number, so all go by their place
  assert.deepEqual(labels(typedLines('7. What happened?', 'Who did it?', '____')), [
    'Answer to 7. What happened?',
    'Question 7, after Who did it?',
  ]);
  // Another table is not the space of the question before it when a line tells the student what to do there.
  assert.deepEqual(
    labels(
      read(
        p(run('2. What is salt?')) +
          p(run('Write your name on the sheet.')) +
          words([
            ['Time', 'Speed'],
            ['1', ''],
          ]),
      ),
    ),
    ['Answer to 2. What is salt?', 'Speed where Time is 1, table 1, row 2'],
  );
  assert.deepEqual(withoutSpace(typedLines('3. What is iron?', 'Answer:').blocks), []);
});

test('no two boxes have the same name, and the one for the name of the student is still known', () => {
  const page = (...lines: string[]) => labels(typedLines(...lines));
  assert.deepEqual(
    labels(
      read(p(run('Part A'), style('Heading1')) + p(run('1. Why?')) + p(run('Part B'), style('Heading1')) + p(run('1. Why?'))),
    ),
    ['Answer to 1. Why? Part A', 'Answer to 1. Why? Part B'],
  );
  assert.deepEqual(labels(read([1, 2].map(() => p(run('Essay'), num(11)) + p(run('1. Why?'))).join(''))), [
    'Answer to 1. Why? A. Essay',
    'Answer to 1. Why? B. Essay',
  ]);
  assert.deepEqual(page('I. Short Answer', '1. Why?', 'II. Essay', '1. Why?', 'III. Bonus', 'Name a river.', '____'), [
    'Answer to 1. Why? I. Short Answer',
    'Answer to 1. Why? II. Essay',
    'Answer to Name a river.',
  ]);
  assert.deepEqual(page('Reflection: ____', 'Reflection: ____'), ['Reflection, 1 of 2', 'Reflection, 2 of 2']);
  for (const line of ['Name: ____  Date: ____', 'Student Name ____', 'Date: ____ Name: ____']) {
    assert.match(
      toPage(typedLines(line, '1. Why?', 'Name: ____'), 'Test.docx'),
      / id="name"[^>]* aria-label="(?:Student )?Name(?:, 1 of 2)?">/,
      line,
    );
    assert.equal(toPage(typedLines(line, '1. Why?', 'Name: ____'), 'Test.docx').match(/ id="name"/g)!.length, 1, line);
  }
});

test('numbers from a list style, old drop-downs and one ruled line after a label', () => {
  const numbering = NUMBERING.replace(
    '</w:numbering>',
    `<w:abstractNum w:abstractNumId="8">${lvl(0, 'decimal', 'Q%1')}</w:abstractNum><w:abstractNum w:abstractNumId="9"><w:numStyleLink w:val="Questions"/></w:abstractNum><w:num w:numId="8"><w:abstractNumId w:val="8"/></w:num><w:num w:numId="9"><w:abstractNumId w:val="9"/></w:num></w:numbering>`,
  );
  const styles =
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="numbering" w:styleId="Questions"><w:pPr><w:numPr><w:numId w:val="8"/></w:numPr></w:pPr></w:style></w:styles>';
  const w = readDocx(
    makeDocx(p(run('What is iron?'), num(9)) + p(run('What is tin?'), num(9)), [], {
      'word/numbering.xml': numbering,
      'word/styles.xml': styles,
    }),
    DOMParser,
  );
  assert.deepEqual(
    (w.blocks as TextBlock[]).map((b) => b.list?.text),
    ['Q1', 'Q2'],
  );
  const old =
    '<w:r><w:fldChar w:fldCharType="begin"><w:ffData><w:ddList><w:result w:val="0"/><w:listEntry w:val="fish"/><w:listEntry w:val="amphibian"/></w:ddList></w:ffData></w:fldChar></w:r>';
  assert.deepEqual(read(p(run('A frog is a ') + old)).lost, ['drop-down choices: fish, amphibian']);
  const ruled = p('', '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="auto"/></w:pBdr>');
  assert.deepEqual(labels(read(p(run('Reason:')) + ruled)), ['Reason']);
  // The words run past the first stop, so the one tab reaches the dotted line.
  assert.deepEqual(
    labels(
      read(
        p(
          run('The capital city of France is\t'),
          '<w:tabs><w:tab w:val="left" w:pos="720"/><w:tab w:val="right" w:leader="dot" w:pos="9026"/></w:tabs>',
        ),
      ),
    ),
    ['Blank, after The capital city of France is'],
  );
});

test('equations under one order each get a box named after them, and so do sums', () => {
  const eq = (...parts: string[]) => p(`<m:oMathPara>${M.math(...parts)}</m:oMathPara>`);
  const two = eq(M.r('2x+1=7')) + eq(M.r('3x-2=10'));
  for (const order of ['Solve each equation.', 'Solve these equations.', '3. Solve the following equations.']) {
    const w = read(p(run(order)) + two + p(run('4. Name a river.')));
    assert.deepEqual(
      labels(w),
      ['Answer to 2 x plus 1 equals 7', 'Answer to 3 x minus 2 equals 10', 'Answer to 4. Name a river.'],
      order,
    );
    assert.deepEqual(withoutSpace(w.blocks), [], order);
  }
  assert.deepEqual(labels(read(p(run('5. Solve for x.')) + eq(M.r('2x+1=7')))), ['Answer to 5. Solve for x.']);
  assert.deepEqual(labels(read(p(run('This formula will help you:')) + eq(M.r('v=at')))), []);
  assert.equal(labels(read(p(run('Work these out.')) + p(run('5 + 7 =')) + p(run('8 + 6 =')))).length, 2);
  assert.equal(
    labels(
      read(
        words([
          ['5 + 7 =', '8 + 6 ='],
          ['9 + 4 =', '3 + 3 ='],
        ]),
      ),
    ).length,
    4,
  );
});

test('questions in the first person, as a heading, or with only numbers under them', () => {
  const page = (...lines: string[]) => labels(read(lines.map((l) => p(run(l))).join('')));
  assert.equal(page('Write your own ending to the story.', 'Write your opinion in one paragraph.').length, 2);
  assert.equal(page('Write your name at the top.', 'Write your answers in pen.').length, 0);
  assert.deepEqual(page('Name three metals.', '1.', '2.', '3.'), [
    'Answer 1 to Name three metals.',
    'Answer 2 to Name three metals.',
    'Answer 3 to Name three metals.',
  ]);
  assert.equal(page('1.', 'Heat the water.').length, 0);
  assert.deepEqual(
    withoutSpace(read(p(run('1. What is photosynthesis?'), style('Heading2')) + p(run('Rivers'), style('Heading2'))).blocks),
    [0],
  );
});

test('a row of dashes after words is a blank, one that divides the page or points somewhere is not', () => {
  const blanks = (line: string) => labels(read(p(run(line)) + p(run('End')))).length;
  assert.deepEqual(
    [
      'x = -----',
      'Name: ————————',
      'The capital of Spain is – – – – –.',
      '----------',
      'ice ----> water',
      'ice - - - - > water',
      '5 - 3 = 2',
    ].map(blanks),
    [1, 1, 1, 0, 0, 0, 0],
  );
});

test('squares, borders under empty lines, and room after a label are places to write', () => {
  const blanks = (body: string) => labels(read(body));
  assert.deepEqual(blanks(p(run('12 - □ = 7')) + p(run('8 + [   ] = 10'))), [
    'Blank 1 of 2, after 12 -',
    'Blank 2 of 2, after 8 +',
  ]);
  assert.deepEqual(blanks(p(run('Yes ☐   No ☐'))), ['Yes', 'No']);
  assert.deepEqual(blanks(p(run('Name:\t\t\t\tClass:\t\t'))), ['Name', 'Class']);
  assert.deepEqual(
    blanks(p(run('Name:              Class:')) + p(run('You need:\ta beaker')) + p(run('Pick a colour (red or blue).'))),
    ['Name', 'Class'],
  ); // the last label has the rest of the line
  const ruled = p('', '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="auto"/></w:pBdr>');
  assert.deepEqual(blanks(p(run('Explain how the heart moves blood')) + ruled + ruled + ruled), [
    'Answer to Explain how the heart moves blood',
  ]);
  assert.deepEqual(blanks(p(run('1. Name a river.')) + ruled), ['Answer to 1. Name a river.']);
  assert.deepEqual(blanks(p(run('Rivers')) + ruled + p(run('Rivers are long.'))), []); // one line under a title only divides the page
});

test('two sums or more on one line have a place each, also the last one and those with an equation of Word', () => {
  const gap = '          ';
  const sums = (numbers: number[], ...of: string[]) => of.map((sum, i) => `Question ${numbers[i]}, after ${sum}`);
  for (const between of [gap, '   ', '\t', '\t\t', ' ____     ']) {
    assert.deepEqual(
      outcome(`1. 7 × 8 =${between}2. 6 × 9 =`, `3. 3 × 4 =${between}4. 2 × 9 =${gap}`),
      [sums([1, 2, 3, 4], '7 × 8 =', '6 × 9 =', '3 × 4 =', '2 × 9 ='), []],
      between,
    );
    assert.deepEqual(outcome(`5 + 2 =${between}6 + 1 =${between}3 + 3 =`)[0], [
      'Blank 1 of 3, after 5 + 2 =',
      'Blank 2 of 3, after 6 + 1 =',
      'Blank 3 of 3, after 3 + 3 =',
    ]);
    assert.deepEqual(outcome(`1. a) 7 × 8 =${between}b) 6 × 9 =`)[0], [
      'Question 1a, after 7 × 8 =',
      'Question 1b, after 6 × 9 =',
    ]);
  }
  assert.deepEqual(outcome('1. Find both.', `Area =${gap}cm²${gap}Perimeter =${gap}cm`)[0], [
    'Question 1, blank 1 of 2, after Area =',
    'Question 1, blank 2 of 2, after Perimeter =',
  ]);
  const equation = (sum: string) => M.math(M.r(sum));
  assert.deepEqual(outcome(p(run('1. ') + equation('7×8=') + run(`${gap}2. `) + equation('6×9='))), [
    ['Question 1, after 7 times 8 equals', 'Question 2, after 6 times 9 equals'],
    [],
  ]);
  // One alone has a box below it, and an answer that stands there already is no gap.
  assert.deepEqual(outcome('1. 7 × 8 =', '2. 6 × 9 ='), [['Answer to 1. 7 × 8 =', 'Answer to 2. 6 × 9 ='], []]);
  assert.deepEqual(outcome('2 + 3 =   5     4 + 1 =   5', '2 + 3 =\t5\t4 + 1 =\t5', 'If x = 2 and y = 3, then x < y.'), [[], []]);
  // The last label of a name line, unless a line to write on comes next.
  for (const line of [
    'Name: ____ Date: ____ Period:',
    'Name:          Date:          Period:',
    'Name: ____\tDate: ____\tPeriod:',
  ])
    assert.deepEqual(outcome(line)[0], ['Name', 'Date', 'Period'], line);
  assert.deepEqual(outcome('Word: ____ Definition:', '____________________')[0].length, 2);
  assert.deepEqual(outcome('Name: ____ Period:', '1. ____', '2. ____')[0].slice(0, 2), ['Name', 'Period']); // "1. ____" is no line for the period
  assert.deepEqual(outcome('You need: ____', 'Speed: 5 m/s', 'First: rinse it. Then:')[0], ['You need']);
});

test('ruled lines under one question are one box with as many lines, and two blanks on a line stay two', () => {
  const page = (body: string) => toPage(read(body), 'Test.docx');
  const line = p(run('_'.repeat(70)));
  assert.match(
    page(p(run('3. Explain why.')) + line + line + line),
    /<textarea rows="3"[^>]*aria-label="Answer to 3\. Explain why\."/,
  );
  assert.match(page(p(run('_'.repeat(240)))), /<textarea rows="3"/); // one long run that Word wraps over three lines
  assert.equal(labels(read(p(run('____\t\t____')) + line)).length, 3);
  assert.match(page(p(run('The heart has ____ parts.'))), /<input type="text"[^>]*aria-label="Blank, after The heart has">/);
});

test('biology: a labelled diagram with text boxes, underlined tabs and full lines to write on', () => {
  const w = read(SHEETS.biology);
  assert.deepEqual(story(w), [
    'The animal cell [fake-heading]',
    'Name Name, edit Class Class, edit [blank]',
    'graphic, Picture with no description [picture-no-description]',
    'A A, edit [text-box blank]',
    'B B, edit [blank]',
    'C nucleus',
    '1. Label parts A and B on the diagram. Answer to 1. Label parts A and B on the diagram. edit, multi line',
    '2. What does the nucleus do? Answer to 2. What does the nucleus do? edit, multi line',
    '3. Explain why plant cells have a cell wall but animal cells do not.',
    'Answer to 3. Explain why plant cells have a cell wall but animal cells... edit, multi line [blank]',
  ]);
});

test('history: typed a) b) c), and dotted lines numbered under a question', () => {
  const w = read(SHEETS.history);
  assert.deepEqual(story(w).slice(3), [
    'Read Source A and answer the questions.',
    'a) What is the message of Source A? (2 marks) Answer to a) What is the message of Source A? edit, multi line',
    'b) How useful is Source A to a historian? Explain your answer. (4 marks) Answer to b) How useful is Source A to a historian? Explain your answer. edit, multi line',
    'c) Give two other methods the campaigners used. (2 marks)',
    '1. Question c, blank 1 of 2, after two other methods the campaigners used, edit [blank]',
    '2. Question c, blank 2 of 2, after two other methods the campaigners used, edit [blank]',
  ]);
});

test('quiz: one box after the last choice, none when the question has its own blank, letters start again', () => {
  const w = read(SHEETS.quiz);
  assert.deepEqual(labels(w), [
    'Answer to 1. Which of these is a mammal?',
    'Question 2, after Water boils at',
    'Answer to 3. Which gas do plants take in?',
    'Answer to 4. The sun is a star.',
  ]);
  assert.deepEqual(story(w).slice(7, 9), ['A. 50', 'B. 100']);
  assert.match(
    toPage(w, 'Test.docx'),
    /<li value="4">Trout<textarea[^>]*><\/textarea><\/li><\/ol><ol type="1"><li value="2">Water/,
  );
});

test('chemistry: a box in each empty cell and each blank of an equation', () => {
  const w = read(SHEETS.chemistry);
  assert.deepEqual(labels(w), [
    'Protons where Element is Sodium, table 1, row 2',
    'Symbol where Element is Chlorine, table 1, row 3',
    'Electrons where Element is Chlorine, table 1, row 3',
    'Element where Symbol is Mg, table 1, row 4',
    'Electrons where Symbol is Mg, table 1, row 4',
    'Question 1, equation blank 1, in blank 1 H sub 2 plus O sub 2 right arrow blank...',
    'Question 1, equation blank 2, in blank 1 H sub 2 plus O sub 2 right arrow blank...',
  ]);
  assert.equal(
    w.blocks.some((b) => b.kind !== 'table' && b.answer),
    false,
  );
});

test('French word list: dotted tabs become boxes, but French instructions are not understood', () => {
  const w = read(SHEETS.french);
  assert.deepEqual(labels(w), [
    'Question 1, after le fromage',
    'Question 2, after la pomme',
    'Question 3, after des œufs',
    'Anglais where Français is l’eau, table 1, row 3',
  ]); // "Écris trois phrases." gets no box: English only
});

test('numbered headings and nested parts: only the parts get boxes', () => {
  const w = read(SHEETS.mixed);
  assert.deepEqual(
    (w.blocks as TextBlock[]).map((b) => b.answer ?? 0),
    [0, 0, 1, 0, 1, 1],
  );
  assert.match(toPage(w, 'Test.docx'), /<li value="1" class="own">Question 1: Forces<\/li>/);
});

test('the last question before something new keeps its box, and the blanks that follow do not go by its number', () => {
  const [iron, water] = ['1. What is iron?', '2. What is condensation?'];
  const sentence = 'When the sun heats water, it ____.';
  const own = ['Answer to 1. What is iron?', 'Answer to 2. What is condensation?'];
  const after = 'Blank, after When the sun heats water, it';
  for (const between of [
    'Directions: Fill in the blanks with words from the word bank.',
    'Fill in the blanks.',
    'Use the word bank to complete the paragraph.',
    'Read the paragraph and write the missing words.',
    'Part B',
    'Activity 2: The water cycle',
    'Vocabulary',
    'Bonus',
    'The sun is a star. It is very hot.',
  ]) {
    assert.deepEqual(outcome(iron, water, between, sentence), [[...own, after], []], between);
  }
  for (const [line, name] of [
    ['Exit ticket: Today I learned ____.', 'Blank, after Exit ticket: Today I learned'],
    ['Student signature: ____', 'Student signature'],
    ['Extra credit: The largest ocean is the ____.', 'Blank, after credit: The largest ocean is the'],
  ])
    assert.deepEqual(outcome(iron, water, line), [[...own, name], []], line);
  for (const title of ['Spelling words', 'Use the graph to complete the table.', 'Reading log'])
    assert.deepEqual(
      outcome(
        iron,
        water,
        title,
        words([
          ['Day', 'Pages'],
          ['Monday', ''],
        ]),
      ),
      [[...own, 'Pages where Day is Monday, table 1, row 2'], []],
      title,
    );
  // Right under the question it may be its place or something new, so the teacher is told.
  assert.deepEqual(outcome(iron, water, sentence), [[own[0], after], [1]]);
  assert.deepEqual(
    outcome(
      iron,
      water,
      words([
        ['Word', 'Meaning'],
        ['brave', ''],
      ]),
    ),
    [[own[0], 'Meaning where Word is brave, table 1, row 2'], [1]],
  );
  // There is no doubt when more questions follow, when the question before has such a place too, or when the words say so.
  assert.deepEqual(outcome('1. What did he do?', 'The boy ____.', '2. Who saw him?', 'A girl with a dog ____.'), [
    ['Question 1, after The boy', 'Question 2, after A girl with a dog'],
    [],
  ]);
  for (const line of ['Speed: ____ m/s', 'v = ____', 'It is ____.'])
    assert.deepEqual(
      outcome(iron, '2. How fast is the cart?', line),
      [[own[0], `Question 2, after ${line.split(/:? ____/)[0]}`], []],
      line,
    );
  assert.deepEqual(outcome('7. How fast was it?', PICTURE, 'Figure 2. The cart', 'Use d = v x t.', 'Speed: ____ m/s'), [
    ['Question 7, after Speed'],
    [],
  ]);
  assert.deepEqual(
    outcome(
      'I. Conjugate the verb.',
      words([
        ['Pronoun', 'hablar'],
        ['yo', ''],
      ]),
    ),
    [['hablar where Pronoun is yo, table 1, row 2'], []],
  );
});

test('several questions or items in one line each lend their number and words to their own place', () => {
  for (const [lines, names] of [
    [['1)  5 + 3 = ____     2)  9 - 4 = ____'], ['Question 1, after 5 + 3 =', 'Question 2, after 9 - 4 =']],
    [
      ['1.\t3 x 4 = ____\t2.\t6 x 7 = ____\t3.\t8 x 2 = ____'],
      ['Question 1, after 3 x 4 =', 'Question 2, after 6 x 7 =', 'Question 3, after 8 x 2 ='],
    ],
    [
      ['Write the plural under each word.', '1. dog     2. child     3. mouse', '____     ____     ____'],
      ['Answer to 1. dog', 'Answer to 2. child', 'Answer to 3. mouse'],
    ],
    [
      ['Rivers     Lakes', '____     ____'],
      ['Rivers', 'Lakes'],
    ],
    // One box for all the letters in a line goes by the question above them, or by the whole line when there are more such lines.
    [['4. Solve.', 'a) 2x = 10     b) 3x = 12'], ['Answer to 4. Solve.']],
    [
      ['5. Simplify.', 'a) 3(x + 2)     b) 5x - 2x', 'c) 4(x - 1)     d) 7x + x'],
      ['Answer to 5a) 3(x + 2) b) 5x - 2x', 'Answer to 5c) 4(x - 1) d) 7x + x'],
    ],
  ] as const)
    assert.deepEqual(outcome(...lines), [names, []], lines[0]);
});

test('places to put things in order are only counted, and rows to write on go by the question above them', () => {
  const blanks = (question = '') =>
    [1, 2, 3, 4].map((k) => (question ? `Question ${question}, blank ${k} of 4` : `Blank ${k} of 4`));
  const four = '____ ____ ____ ____';
  for (const [lines, names] of [
    [['Put these numbers in order from least to greatest.', '5   3   9   1', four], blanks()],
    [['F. Put the words in ABC order.', 'sun   apple   moon   bear', '1) ____  2) ____  3) ____  4) ____'], blanks('F')],
    [['Sort the words.', 'sun   apple   moon   bear', '1. ____', '2. ____', '3. ____', '4. ____'], blanks()],
    [['3. Order from least to greatest: 5, 3, 9, 1', four], blanks('3')],
    [['3. Put these in order: 5, 3, 9, 1', words([['', '', '', '']])], blanks('3')],
    [['Put the words in ABC order.', 'sun, apple, moon, bear', '________________'], ['Answer to sun, apple, moon, bear']],
    // The next task is another one, and so is one that only uses the word.
    [
      [
        'F. Put the words in ABC order.',
        'sun   apple',
        '____     ____',
        'G. Write the opposite.',
        'hot     big',
        '____     ____',
      ],
      [
        'Question F, blank 1 of 2',
        'Question F, blank 2 of 2',
        'Question G, blank 1 of 2, after hot',
        'Question G, blank 2 of 2, after big',
      ],
    ],
    [
      ['Use the order of operations to solve.', '3 + 4 x 2     5 x 3 - 1', '____     ____'],
      ['Answer to 3 + 4 x 2', 'Answer to 5 x 3 - 1'],
    ],
  ] as const)
    assert.deepEqual(outcome(...lines), [names, []], lines[0]);
  const rows = words([[''], [''], ['']]);
  assert.deepEqual(outcome('1. Explain why the sky is blue.', rows, '2. Why does ice float?', rows), [
    [
      ...[1, 2, 3].map((k) => `Question 1, blank ${k} of 3, after Explain why the sky is blue`),
      ...[1, 2, 3].map((k) => `Question 2, blank ${k} of 3, after Why does ice float?`),
    ],
    [],
  ]);
});

test('a number may stand in many ways, also alone over its question', () => {
  const asks = ['What is iron?', 'Name a river.'];
  for (const sign of ['# ', '#', 'Q', 'Question ', 'Problem ', 'No. ', '[', '*']) {
    const lines = asks.map((ask, i) => `${sign}${i + 1}${sign === '[' ? ']' : sign === '*' ? '.' : ''} ${ask}`);
    assert.deepEqual(outcome(...lines, 'Iron is a metal.'), [lines.map((l) => `Answer to ${l}`), []], sign);
  }
  for (const sign of ['-', ' -', ' –']) assert.deepEqual(outcome(...asks.map((ask, i) => `${i + 1}${sign} ${ask}`))[1], [], sign);
  assert.deepEqual(outcome('1.1 What is iron?', '1.2 Name a river.')[0], [
    'Answer to 1.1 What is iron?',
    'Answer to 1.2 Name a river.',
  ]);
  for (const line of [
    'Question 1 of 5',
    'Problem 2 is hard.',
    '10 - 4 is a sum.',
    '2.5 miles is far.',
    'No 7 is a prime number.',
  ])
    assert.deepEqual(outcome(line), [[], []], line);
  // The words of the question may stand on the next lines.
  for (const [one, two] of [
    ['Question 1', 'Question 2'],
    ['Question 1:', 'Question 2:'],
    ['1.', '2.'],
    ['Question 1 (5 points)', 'Question 2 (5 points)'],
  ]) {
    assert.deepEqual(
      outcome(one, 'What is iron?', two, 'Read the text.', 'Name a river.'),
      [['Answer to 1. What is iron?', 'Answer to 2. Name a river.'], []],
      one,
    );
  }
  assert.deepEqual(outcome('4.', PICTURE, 'What is the area?', '5.', PICTURE, '6. Why?'), [
    ['Answer to 4. What is the area?', 'Answer to 5. picture 2', 'Answer to 6. Why?'],
    [],
  ]);
});

test('"Explain how you know." under a question gets a box that goes by its number', () => {
  for (const line of [
    'Explain how you know.',
    'Explain your answer.',
    'Explain.',
    'Why or why not?',
    'How do you know?',
    'Justify your answer.',
    'Give two reasons.',
    'Describe what you see.',
    'What would happen if it rained?',
  ]) {
    for (const above of [
      ['1. Is 17 a prime number?'],
      ['1. Which is bigger?', 'a) 1/2', 'b) 1/4'],
      ['1. The sun is a star.   T   F'],
    ]) {
      assert.deepEqual(
        outcome(...above, line, '2. What is iron?')[0].slice(1),
        [`Answer to 1. ${line}`, 'Answer to 2. What is iron?'],
        line,
      );
    }
  }
  assert.deepEqual(outcome('3. Is iron a metal?', 'Explain your answer.'), [
    ['Answer to 3. Is iron a metal?', 'Answer to 3. Explain your answer.'],
    [],
  ]);
  assert.deepEqual(
    outcome('1. Is iron a metal? ____', 'Explain how you know.', '____________________', '2. What is tin?')[1],
    [],
  );
  // Lines for the questions below get none. One that may belong to the question above is listed.
  for (const line of [
    'Circle the best answer.',
    'Solve the word problem. Draw a picture to help you.',
    'Answer in complete sentences.',
    'Show your work.',
  ])
    assert.deepEqual(
      outcome('1. What is iron?', line, '2. What is tin?'),
      [['Answer to 1. What is iron?', 'Answer to 2. What is tin?'], []],
      line,
    );
  assert.deepEqual(outcome('1. What is iron?', 'Write the plural.', '2. dog', '3. box'), [
    ['Answer to 1. What is iron?', 'Answer to 2. dog', 'Answer to 3. box'],
    [],
  ]);
  assert.deepEqual(outcome('1. What is 5 x 3?', 'Draw an array.', '2. What is 4 x 2?')[1], [1]);
});

test('a question that does not say what it asks about may have parts under it, so the teacher is asked', () => {
  const under = (question: string, options: string[]) => {
    const w = typedLines(`1. ${question}`, ...options.map((o, i) => `${'abc'[i]}) ${o}`));
    return [questions(w)[0]?.split('? ')[0].split(': ')[1], labels(w).length];
  };
  for (const [question, ...options] of [
    ['Which is greater?', '3/4 or 2/3', '1/2 or 5/8', '0.4 or 0.35'],
    ['What is the plural?', 'child', 'mouse', 'foot'],
    ['What is the chemical symbol?', 'iron', 'gold', 'sodium'],
    ['What is the area?', 'a square with sides of 4 cm', 'a circle with a radius of 3 cm', 'a triangle with a base of 5 cm'],
    ['What does the word mean?', 'brave', 'quiet', 'ancient'],
    ['What is 10% of the number?', '50', '200', '75'],
    ['What is the subject of the sentence?', 'The dog ran home.', 'My sister sings.', 'Paris is beautiful.'],
    ['Who said it?', '“I have a dream.”', '“Give me liberty!”', '“Four score and seven years ago”'],
    ['How many sides does it have?', 'triangle', 'square', 'hexagon'],
    ['Is it a noun or a verb?', 'run', 'dog', 'sing'],
    ['What are the next two numbers?', '2, 4, 6', '5, 10, 15', '1, 4, 9'],
    ['What fraction is shaded?', 'Shape 1', 'Shape 2', 'Shape 3'],
    ['What is the verb?', 'The dog runs.', 'A cat sleeps.', 'The bird sings.'],
    ['What is the noun?', 'The dog runs.', 'A cat sleeps.', 'The bird sings.'],
    ['Which word is the subject?', 'The dog runs.', 'A cat sleeps.', 'The bird sings.'],
    ['What is the adjective?', 'big dog', 'red car', 'old house'],
    ['What is the mistake?', 'He go home.', 'They was late.', 'She have a dog.'],
    ['What is missing?', 'the dog ran home', 'we went to paris', 'she is my friend'],
    ['Who said this?', '“I have a dream.”', '“I like your hat.”', '“We must go now.”'],
  ])
    assert.deepEqual(under(question, options), ['parts?', 3], question);
  const clocks = typedLines(
    '1. What time is it?',
    p(run('a) ') + image(1, 'Picture 1', 4, 3)),
    p(run('b) ') + image(2, 'Picture 2', 4, 3)),
  );
  assert.deepEqual(
    [questions(clocks), labels(clocks)],
    [['a) and b): parts?'], ['Answer to 1a) picture 1', 'Answer to 1b) picture 2']],
  );
  // These say it, or look for one of the lines, so nobody has to be asked.
  for (const [question, ...options] of [
    ['What is the plural of child?', 'childs', 'children', 'childes'],
    ['What does the word brave mean?', 'afraid', 'courageous', 'quiet'],
    ['What is the setting?', 'a farm', 'a city', 'a ship'],
    ['What is the slope?', '2', '3', '-1'],
    ['What is the verb?', 'run', 'table', 'green'],
    ['Which word is the verb?', 'run', 'table', 'green'],
    ['Who said this?', 'Rosa Parks', 'Abraham Lincoln', 'Martin Luther King'],
    ['What is missing?', 'flour', 'sugar', 'salt'],
    ['What is the main idea?', 'Rivers start small.', 'Rivers are long.', 'Rivers are blue.'],
    ['Which sentence is correct?', 'The dog runs.', 'A cat sleep.', 'The bird sing.'],
    ['Which list is in order from least to greatest?', '3, 5, 7', '7, 5, 3', '5, 3, 7'],
    ['Which shape has four sides?', 'Shape 1', 'Shape 2', 'Shape 3'],
    ['Why is it cold in winter?', 'The Earth is tilted.', 'The sun is smaller.', 'The days are longer.'],
    ['What happens to water when it freezes?', 'It expands.', 'It shrinks.', 'It boils.'],
    ['Where is it found?', 'in the nucleus', 'in the cell wall', 'on the outside'],
    ['Is iron a metal or a gas?', 'a metal', 'a gas', 'both'],
    ['What should you do first?', 'Read the directions.', 'Turn on the burner.', 'Clean up.'],
  ]) {
    assert.deepEqual(under(question, options), [undefined, 1], question);
    assert.deepEqual(outcome(`1. ${question}`, ...options.map((o, i) => `${'abc'[i]}) ${o}`)), [
      [`Answer to 1. ${question}`],
      [],
    ]);
  }
});

test('a question without a number keeps its box when points or a note stand after it', () => {
  const question = 'What is the slope of a horizontal line?';
  for (const after of [
    '(2 pts)',
    '[3]',
    '(3)',
    '/4',
    '*',
    '(Use complete sentences.)',
    '(circle one)',
    '(Hint: look at the graph)',
    '(See page 12.) (2 points)',
    'Be specific.',
    'Use the graph.',
  ]) {
    for (const before of ['', 'Bonus: ', '• ']) {
      const [names, without] = outcome('1. What is iron?', `${before}${question} ${after}`);
      assert.deepEqual([names.length, without], [2, []], before + after);
    }
  }
  assert.deepEqual(
    outcome('Have you ever seen a whale? Whales are the largest animals on Earth.', 'It is cold (why?) and dark.'),
    [[], []],
  );
});

test('a line without a number that asks for something is listed when the rules know too little to give it a box', () => {
  for (const line of [
    'Bonus: Use two vocabulary words in one sentence.',
    'Challenge - Make up your own problem.',
    'Shade 3/4 of the circle.',
    'Add 3/4 and 1/8.',
    'Classify each triangle.',
    'Complete the pattern: 2, 4, 6',
    'Use the map to find the distance from Dallas to Austin.',
    'Read the poem and summarize it.',
    'How many apples are there',
    'What do you think will happen next and why',
    'Is 17 prime or composite',
    'My favorite color is',
  ]) {
    assert.deepEqual(outcome('Iron is a metal.', line), [[], [1]], line);
    assert.deepEqual(outcome(line, '____________________')[1], [], line); // a line to write on is its place
  }
  assert.deepEqual(outcome('Iron is a metal.', p(run('Explain the water cycle.', BOLD))), [[], [1]]);
  assert.deepEqual(outcome('Hypothesis:', 'Materials:', 'Conclusion:'), [[], [0, 1, 2]]);
  assert.deepEqual(outcome('How sure are you? Circle one.', '1     2     3     4', 'I need help with: ____')[1], [0]);
  assert.deepEqual(outcome(words([['Main idea:'], ['Detail 1:'], ['Detail 2:']])), [[], [0]]);
  assert.deepEqual(
    outcome(
      words([
        ['Materials:', '3 beakers'],
        ['Time:', '20 minutes'],
      ]),
    ),
    [[], []],
  );
  // Titles, notes, facts and directions over their own list are no tasks.
  for (const lines of [
    ['How plants make food'],
    ['Use complete sentences.'],
    ['Read the story carefully.'],
    ['Materials: beaker, salt, water'],
    ['Materials:', '3 beakers'],
    ['Hypothesis:', '____________________'],
    ['Name:', 'Date:'],
    ['Score:'],
    ['In this lab you will measure and compare three liquids.'],
    ['Plants use sunlight to make food and then store it.'],
    ['Be sure to explain your reasoning.'],
    ['You may use a calculator to check your work.'],
    ['Complete the sentences.', 'The sun is a ____.', 'Ice is ____ water.'],
    ['Change each verb to the past tense.', 'they run ____', 'we sing ____'],
    [
      'Complete the table.',
      words([
        ['Word', 'Meaning'],
        ['brave', ''],
      ]),
    ],
    [
      'Choose the word that best completes each sentence.',
      'abundant     reluctant     peculiar',
      '1. The cat made a ____ sound.',
    ],
    ['Circle the best word for each sentence.', 'Word bank: iron, salt', '1. The heart is ____.'],
  ])
    assert.deepEqual(outcome(...lines)[1], [], lines[0]);
  assert.deepEqual(
    withoutSpace(read(p(run('Compare and Contrast', BOLD)) + p(run('Circle the correct answer.', BOLD))).blocks),
    [],
  );
});

test('directions with a letter or a Roman numeral over their own numbered list are titles, a question there keeps its box', () => {
  const lists = [
    ['1. She (go, goes) to school.', '2. They (was, were) late.'],
    ['3. The dog ran home.', '4. My sister sings.'],
    ['1. iron', '2. salt'],
  ];
  for (const [one, two, three] of [
    ['A.', 'B.', 'C.'],
    ['I.', 'II.', 'III.'],
    ['A)', 'B)', 'C)'],
  ]) {
    const [names, without] = outcome(
      `${one} Circle the correct word in parentheses.`,
      ...lists[0],
      `${two} Underline the verb in the sentence.`,
      ...lists[1],
      `${three} Name a sea.`,
    );
    assert.deepEqual(
      [names, without],
      [[...lists[0], ...lists[1], `${three} Name a sea.`].map((l) => `Answer to ${l}`), []],
      one,
    );
    assert.deepEqual(
      outcome(`${one} Translate the sentences.`, ...lists[0], `${two} Write the symbol for the word.`, ...lists[2])[1],
      [],
    );
  }
  assert.deepEqual(
    outcome(
      'A. What is wrong with these sentences?',
      '1. She go to school.',
      'B. Solve the word problems.',
      '1. Ann buys 2 pens. How many are left?',
    )[0],
    ['Answer to 1. She go to school.', 'Answer to 1. Ann buys 2 pens. How many are left?'],
  );
  // These ask something themselves, or the numbers under them are only lines to write on.
  assert.deepEqual(
    outcome('A. Describe the experiment.', '1. What did you do?', 'B. Name two rivers.', '1. ____', '2. ____')[0],
    [
      'Answer to A. Describe the experiment.',
      'Answer to 1. What did you do?',
      'Question B, blank 1 of 2, after Name two rivers',
      'Question B, blank 2 of 2, after Name two rivers',
    ],
  );
  assert.deepEqual(outcome('3. Read the text.', 'A. Name the hero.', '4. gold', '5. tin')[0], [
    'Answer to 3A. Name the hero.',
    'Answer to 4. gold',
    'Answer to 5. tin',
  ]);
  // The order of one part does not go on in the next.
  assert.deepEqual(outcome('A. Translate the sentences.', '1. I am here.', 'B. The sun is a star.'), [
    ['Answer to 1. I am here.'],
    [2],
  ]);
});

test('true or false without a number gets one box a line in every way teachers write it, and other words to choose from are listed', () => {
  for (const pair of [
    'T   F',
    'T / F',
    '(T/F)',
    '(T or F)',
    'T, F',
    '(T) (F)',
    'TRUE   FALSE',
    '○ True ○ False',
    '☐ True ☐ False',
    'True   False   Not Given',
    'Yes / No',
    'Agree   Disagree',
    'Fact or Opinion',
    'Right   Wrong',
  ])
    assert.deepEqual(
      outcome(`The sun is a star.   ${pair}`, `Iron floats.   ${pair}`),
      [['Answer to The sun is a star.', 'Answer to Iron floats.'], []],
      pair,
    );
  assert.deepEqual(outcome('T   F   The sun is a star.', 'True / False / Not sure   Iron floats.')[0], [
    'Answer to The sun is a star.',
    'Answer to Iron floats.',
  ]);
  assert.deepEqual(outcome('The sun is a star.', 'True / False', 'Iron floats.', 'True / False'), [
    ['Answer to The sun is a star.', 'Answer to Iron floats.'],
    [],
  ]);
  assert.deepEqual(
    outcome(
      words([
        ['The sun is a star.', 'True', 'False'],
        ['Iron floats.', 'True', 'False'],
      ]),
    ),
    [['Answer to The sun is a star.', 'Answer to Iron floats.'], []],
  );
  for (const choice of ['F   O', 'Real   Make-believe', 'Living / Nonliving', 'Always   Sometimes   Never'])
    assert.deepEqual(outcome(`Dogs can fly.   ${choice}`, 'Dogs bark.'), [[], [0]], choice);
  // Nothing next to the facts says that they are questions, so the line that does is listed once.
  for (const order of ['Circle T or F.', 'Write T for true or F for false.'])
    assert.deepEqual(outcome(order, 'The sun is a star.', 'Iron floats.', 'Read page 5.'), [[], [0]], order);
  assert.deepEqual(
    outcome(
      'There is no right or wrong.',
      'Mr. Smith   Room 12',
      'Yes, no one was there.',
      'It is a matter of fact and opinion.',
    ),
    [[], []],
  );
});

test('a place next to a picture goes by that picture, on whichever side it stands, and the last picture gets no box more', () => {
  const [cat, dog] = ['A cat', 'A dog'].map((alt, i) => image(i + 1, `Picture ${i + 1}`, 4, 3, alt));
  const [line, gap] = [run('________'), run('      ')];
  assert.deepEqual(outcome('Name each animal.', p(cat + line), p(dog + line)), [['A cat', 'A dog'], []]);
  assert.deepEqual(outcome('Name each animal.', p(line + cat), p(line + dog)), [
    ['Blank 1 of 2, before A cat', 'Blank 2 of 2, before A dog'],
    [],
  ]);
  assert.deepEqual(outcome('Name each animal.', p(cat), p(line), p(dog), p(line)), [['Answer to A cat', 'Answer to A dog'], []]);
  assert.deepEqual(outcome('Name each animal.', p(run('1. ') + line), p(cat), p(run('2. ') + line), p(dog)), [
    ['Answer 1 to A cat', 'Answer 2 to A dog'],
    [],
  ]);
  assert.deepEqual(outcome('Name each animal.', p(run('1. ') + cat + line + gap + run('2. ') + dog + line)), [
    ['Question 1, after A cat', 'Question 2, after A dog'],
    [],
  ]);
  assert.deepEqual(
    outcome(
      'Name each animal.',
      table([
        [cell(p(cat)), cell(p(line))],
        [cell(p(dog)), cell(p(line))],
      ]),
    ),
    [['A cat, table 1, row 1', 'A dog, table 1, row 2'], []],
  );
  assert.deepEqual(
    outcome(
      'Name each animal.',
      table([
        [cell(p(cat)), cell(p(dog))],
        [cell(p(line)), cell(p(line))],
      ]),
    ),
    [['A cat, table 1, row 2', 'A dog, table 1, row 2'], []],
  );
});

test('an empty table with some cells shaded is a drawing: no boxes in it, and the teacher hears that the shading is lost', () => {
  const tinted = (fill: string, text = '') =>
    cell(p(text && run(text)), `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>`);
  const [grey, white] = [tinted('808080'), tinted('auto')];
  const question = '1. What fraction of the bar is shaded?';
  const spots = (w: Worksheet) => review(w).blocks[1].problems.map(({ code, why }) => [code, why]);
  const sheet = typedLines(question, table([[grey, grey, grey, white]]), '2. What is 1/2 of 10?');
  assert.deepEqual(
    [labels(sheet), withoutSpace(sheet.blocks)],
    [['Answer to 1. What fraction of the bar is shaded?', 'Answer to 2. What is 1/2 of 10?'], []],
  );
  assert.deepEqual(spots(sheet), [
    ['needs-colour', 'The student hears an empty table, and not that 3 of its 4 cells are shaded.'],
  ]);
  // One look for all of it, or shaded cells with words in them, is only how the table looks.
  for (const [rows, boxes] of [
    [[[grey], [grey]], 2],
    [[[white], [white]], 2],
    [
      [
        [tinted('808080', 'Part'), tinted('808080', 'Job')],
        [cell(p(run('Root'))), white],
        [tinted('d9d9d9', 'Stem'), tinted('d9d9d9')],
      ],
      2,
    ],
  ] as [string[][], number][]) {
    const plain = typedLines('1. Complete the table.', table(rows));
    assert.deepEqual([labels(plain).length, spots(plain)], [boxes, []]);
  }
});

test('a picture with a long description goes by its number, as it did before somebody described it', () => {
  const sheet = (alt: string) =>
    labels(
      typedLines(
        '4. Write the name of each part.',
        p(image(1, 'Picture 1', 4, 3, alt)),
        'A. ____',
        'B. ____',
        'What is this?',
        p(run('5. ') + image(2, 'Picture 2', 4, 3, alt)),
        '____',
      ),
    );
  const long = 'An animal cell. Arrow A points to the outer edge, arrow B to the large round part in the middle.';
  assert.deepEqual(sheet(long), ['Question 4A, after picture 1', 'Question 4B, after picture 1', 'Answer to 5. picture 2']);
  assert.deepEqual(sheet(''), sheet(long));
  assert.deepEqual(sheet('An animal cell'), [
    'Question 4A, after An animal cell',
    'Question 4B, after An animal cell',
    'Answer to 5. An animal cell',
  ]);
});

test('a question that looks like a heading is listed, unless its place or its text stands under it', () => {
  const heading = (text: string, level = 2) => p(run(text), style(`Heading${level}`));
  const [iron, water] = ['What is iron?', 'Explain the water cycle.'];
  assert.deepEqual(outcome(heading(iron), heading(water), heading('Name a gas.')), [[], [0, 1, 2]]);
  assert.deepEqual(
    outcome(heading(`1. ${iron}`), heading(`2. ${water}`), 'It never ends.', heading('3. Solve for x.'), '2x = 4'),
    [[], [0, 1, 3]],
  );
  assert.deepEqual(outcome(heading(`1. ${iron}`), '__________', heading(`2. ${water}`), '__________')[1], []);
  assert.deepEqual(
    outcome(
      heading(iron),
      'Iron is a metal.',
      heading('Compare and contrast'),
      heading(water),
      '1. Where does rain come from?',
    )[1],
    [],
  );
  assert.deepEqual(outcome(heading('What is matter?', 1), heading('Solids'), 'A solid keeps its shape.')[1], []);
  // The teacher gives it a box, and the page has it under the heading.
  const worksheet = applyFix(typedLines(heading(iron), heading(water)), [1], { kind: 'answer-space', lines: 3 });
  assert.deepEqual([labels(worksheet), withoutSpace(worksheet.blocks)], [['Answer to Explain the water cycle.'], [0]]);
});

test('a bullet typed by hand counts as little as one of Word, "1.)" as much as "1.", and an order after any other sign is listed', () => {
  for (const sign of ['•', '-', '–', '*', '▪', '\uF0B7'])
    for (const gap of [' ', '\t']) {
      const lines = ['What is iron?', 'Name a gas.', 'Shade 3/4 of the circle.', 'The sun is a ____.'].map(
        (line) => sign + gap + line,
      );
      assert.deepEqual(
        outcome(...lines),
        [['Answer to What is iron?', 'Answer to Name a gas.', 'Blank, after The sun is a'], [2]],
        sign,
      );
    }
  assert.deepEqual(outcome('- x + 3 ='), [['Answer to - x + 3 ='], []]); // a minus
  assert.deepEqual(
    outcome(
      '1.) What is iron?',
      '2.) Name a gas.',
      '3.) The sun is a ____.',
      '4.) Which is a metal?',
      'a.) iron',
      'b.) oxygen',
      '5.) Solve.',
      'a.) 2x = 4',
      'b.) 3x = 9',
    ),
    [
      [
        'Answer to 1.) What is iron?',
        'Answer to 2.) Name a gas.',
        'Question 3, after The sun is a',
        'Answer to 4.) Which is a metal?',
        'Answer to 5a.) 2x = 4',
        'Answer to 5b.) 3x = 9',
      ],
      [],
    ],
  );
  assert.deepEqual(outcome('1.) Which is a metal?', 'a.) iron   b.) oxygen   c.) salt', '2.) What is rain?'), [
    ['Answer to 1.) Which is a metal?', 'Answer to 2.) What is rain?'],
    [],
  ]);
  for (const sign of ['1', '1(a)', '1.a', '1/', '①', '☞'])
    assert.deepEqual(outcome(`${sign} Name a gas.`, 'Iron is a metal.'), [[], [0]], sign);
});

// What a line asks and where the student answers it: a box, a place next to it, or the list for the teacher.
const RIVERS = ['1. Name a river.', '2. Where does a river end?'];
const FOR_RIVERS = RIVERS.map((line) => `Answer to ${line}`);
const STORIES = ['1. Tom has 3 pens. How many does he need?', '2. Ana has 8 pens. How many are left?'];

test('a question over a chart with places of its own has a box or is listed, unless it is about the chart', () => {
  const chart = words([
    ['River', 'Length'],
    ['Nile', ''],
    ['Amazon', ''],
  ]);
  const cells = ['Length where River is Nile, table 1, row 2', 'Length where River is Amazon, table 1, row 3'];
  for (const question of [
    '1. Why did the Nile flood every year?',
    '1. What does the narrator find under the stairs?',
    '1. Explain why the Nile flooded.',
    '1. Describe the Nile. Use complete sentences.',
    'What do you know about rivers?',
    'Draw a river.',
  ]) {
    assert.deepEqual(
      outcome(question, chart, '2. How does it end?'),
      [[...cells, 'Answer to 2. How does it end?'], [0]],
      question,
    );
    assert.deepEqual(
      withRoom(`${question}¶¶¶`, chart, '2. How does it end?'),
      [[`Answer to ${question}`, ...cells, 'Answer to 2. How does it end?'], []],
      question,
    );
  }
  for (const about of [
    '1. Complete the table.',
    '1. What is missing?',
    '1. What does the chart show about each river?',
    '1. Use the chart to compare the rivers.',
    '1. How long is each river?',
    '1. Write one fact about each river.',
    '1. Fill in what you know.',
    '1. Find the length.',
    'Record what you see.',
    'Explain.',
    'List the following lengths.',
  ])
    assert.deepEqual(outcome(about, chart, '2. How does it end?'), [[...cells, 'Answer to 2. How does it end?'], []], about);
});

test('a line over a numbered list is listed when it asks something of its own, has a box with room under it, and gets nothing when it is for the list', () => {
  for (const own of [
    'What do you already know about rivers?',
    'Explain why rivers are important.',
    'Warm-up: Why do rivers flood every year?',
    'Write a summary of the story.',
    'Write a letter to a friend.',
    'Draw and label a plant cell.',
    'In your own words, explain what a river is.',
    'List three facts about rivers.',
  ]) {
    assert.deepEqual(outcome(own, ...RIVERS), [FOR_RIVERS, [0]], own);
    assert.deepEqual(
      outcome(
        own,
        words([
          ['1. Name a river.', ''],
          ['2. Name a sea.', ''],
        ]),
      )[1],
      [0],
      own,
    );
    assert.deepEqual(withRoom(`${own}¶¶¶¶`, ...RIVERS), [[`Answer to ${own}`, ...FOR_RIVERS], []], own);
  }
  for (const directions of [
    'Answer the questions.',
    'Write in complete sentences.',
    'Write your answers on the lines.',
    'Write the correct letter.',
    'Write the letter of the correct answer.',
    'Write T or F.',
    'Explain your answers.',
    'Explain your thinking.',
    'Explain how you know.',
    'Show your work.',
    'Draw a picture to help you.',
    'Draw a picture. Then solve.',
    'Write an equation and solve.',
    'Write a number sentence.',
    'Read the story and answer the questions.',
    'Look at the picture. Write the word.',
    'Can you solve these?',
    'True or false?',
    'Solve each problem.',
    'Word problems',
  ])
    assert.deepEqual(outcome(directions, ...STORIES), [STORIES.map((line) => `Answer to ${line}`), []], directions);
  // Over plain words the list has no questions of its own. It may be for them, unless the line says what it is about.
  const [plain, boxes] = [
    ['1. delta', '2. spring'],
    ['Answer to 1. delta', 'Answer to 2. spring'],
  ];
  for (const own of [
    'What do you already know about rivers?',
    'Why do rivers flood?',
    'What is a river?',
    'Who was Rosa Parks?',
    'How does the story end?',
    'Explain why rivers flood.',
    'Write a paragraph about rivers.',
  ])
    assert.deepEqual(outcome(own, ...plain), [boxes, [0]], own);
  for (const ofThem of [
    'What is the plural?',
    'What does the word mean?',
    'What do these words mean?',
    'How many syllables?',
    'Noun or verb?',
    'Which word rhymes?',
    'What number comes next?',
    'What would you do?',
    'Who am I?',
    'How do you spell it?',
    'What is the main idea?',
    'Write the meaning.',
    'Write how many.',
    'Write a sentence.',
    'Explain why.',
  ])
    assert.deepEqual(outcome(ofThem, ...plain), [boxes, []], ofThem);
});

test('words to match have nowhere to be matched, unless the lines under them are for that', () => {
  const pairs = words([
    ['velocity', 'speed with a direction'],
    ['rodent', 'a small animal that gnaws'],
  ]);
  for (const order of [
    'Match each word with its meaning.',
    'Match each word with its meaning',
    'Draw a line from each word to its meaning.',
    'Connect the words that go together.',
  ]) {
    for (const look of ['', BOLD, style('Heading2')]) {
      const line = look.startsWith('<w:pStyle') ? p(run(order), look) : p(run(order, look));
      assert.deepEqual([outcome(line, pairs)[1], outcome(line, pairs, ...RIVERS)], [[0], [FOR_RIVERS, [0]]], order);
      assert.deepEqual(outcome(line, pairs, '1. ____', '2. ____')[1], [], order);
    }
  }
  assert.deepEqual(
    outcome(
      'Match each word with its meaning.',
      words([
        ['velocity', ''],
        ['rodent', ''],
      ]),
    )[1],
    [],
  );
});

test('a label with room under it is listed, and a title, a text or a word bank is not', () => {
  const title = p(run('Rivers'), style('Heading1'));
  const heading = (text: string) => p(run(text), style('Heading2'));
  // A lab report, an exit ticket, a journal, and orders that ask nothing but have room under them.
  assert.deepEqual(
    withRoom(title, ...['Question', 'Hypothesis', 'Materials', 'Results', 'Conclusion'].map((t) => heading(`${t}¶¶¶`))),
    [[], [1, 2, 3, 4, 5]],
  );
  assert.deepEqual(withRoom(title, 'Today I learned¶¶', 'One thing I still wonder:¶¶', 'My question for the teacher¶¶'), [
    [],
    [1, 2, 3],
  ]);
  for (const line of ['My best day at school', 'Summary', 'Show your work.', 'Write your answer in the space below.', '12 + 7']) {
    assert.deepEqual(withRoom(title, `${line}¶¶¶¶`), [[], [1]], line);
    assert.deepEqual(withRoom(title, line), [[], []], line);
  }
  assert.deepEqual(withRoom(title, '1. 7 × 8 = ____', 'Show your work.¶¶¶¶', '2. 6 × 9 = ____')[1], [2]);
  for (const lines of [
    [p(run('Rivers¶¶'), style('Heading1')), heading('Part A'), RIVERS[0]],
    ['Name: ____ Date: ____', p(run('Rivers¶¶'), style('Heading1')), heading('Part A'), RIVERS[0]],
    [title, heading('Part A¶¶'), RIVERS[0]],
    [title, heading('Part A¶¶'), 'Rivers start in hills.', RIVERS[0]],
    [title, 'Word bank: key, mat, door¶¶', heading('Part A'), RIVERS[0]],
    [title, 'Materials: 3 beakers, water¶¶', heading('Part A'), RIVERS[0]],
    [title, 'Rivers start in hills.¶¶', heading('Part A'), RIVERS[0]],
    [title, RIVERS[0], 'Total points¶¶'],
    [title, RIVERS[0], 'Good luck!¶¶'],
    [title, 'Hypothesis¶'],
  ])
    assert.deepEqual(withRoom(...lines)[1], [], lines.join(' ').replace(/<[^>]*>/g, ''));
});

test('a cell of a chart with only a label and room under it gets one box', () => {
  const rooms = (...rows: string[][]) => words(rows.map((row) => row.map((label) => `${label}¶¶¶`)));
  const frayer = [
    ['Definition', 'Facts'],
    ['Examples', 'Non-examples'],
  ];
  const boxes = frayer.flat().map((label) => `Answer to ${label}`);
  assert.deepEqual(withRoom('Complete the chart.', rooms(...frayer)), [boxes, []]);
  assert.deepEqual(withRoom(rooms(['Characters:', 'Setting:'], ['Problem:', 'Solution:'])), [
    ['Characters:', 'Setting:', 'Problem:', 'Solution:'].map((label) => `Answer to ${label}`),
    [],
  ]);
  assert.deepEqual(withRoom(rooms(['What I know', 'What I want to know', 'What I learned']))[0].length, 3);
  assert.deepEqual(withRoom('1. What is a prime number?', rooms(...frayer), '2. Name a river.'), [
    [...boxes, 'Answer to 2. Name a river.'],
    [0],
  ]);
  // The empty cells next to it or under it are the places, and a cell with a sentence or with one empty line is finished.
  assert.deepEqual(
    withRoom(
      words([
        ['Animal', 'Home'],
        ['Frog¶¶¶', ''],
        ['Bear¶¶¶', ''],
      ]),
    )[0],
    ['Home where Animal is Frog, table 1, row 2', 'Home where Animal is Bear, table 1, row 3'],
  );
  assert.deepEqual(
    withRoom(
      words([
        ['Cause¶¶¶', 'Effect¶¶¶'],
        ['', ''],
      ]),
    )[0],
    ['Cause, table 1, row 2', 'Effect, table 1, row 2'],
  );
  assert.deepEqual(
    withRoom(
      words([
        ['The nucleus holds the DNA.¶¶¶', 'The cell wall is stiff.¶¶¶'],
        ['Sodium¶', 'Na¶'],
      ]),
    ),
    [[], []],
  );
});

test('whether there is any place to answer on a sheet: the line for the name is none', () => {
  const some = (...lines: string[]) => hasPlaceToAnswer(typedLines(...lines).blocks);
  const [name, title] = ['Name: ____ Date: ____', p(run('Lab report'), style('Heading1'))];
  for (const lines of [
    [title, 'Hypothesis', 'Results'],
    [name, title, 'Rivers start in hills.'],
    ['Score: ____ / 10'],
    [words([['Name:', '']]), title],
  ])
    assert.equal(some(...lines), false, lines.at(-1));
  for (const lines of [
    [title, RIVERS[0]],
    ['The sun is a ____.'],
    [
      name,
      words([
        ['River', 'Length'],
        ['Nile', ''],
      ]),
    ],
    [words([['1. Name a river.']])],
    ['____________________'],
  ])
    assert.equal(some(...lines), true, lines.at(-1));
  // One box that the teacher puts on any line is enough.
  assert.equal(hasPlaceToAnswer(applyFix(typedLines(title, 'Hypothesis'), [1], { kind: 'answer-space', lines: 3 }).blocks), true);
});

test('the examples in the README', () => {
  const small = run('2', '<w:vertAlign w:val="superscript"/>');
  /** The lines that go with one press, and what is left for the teacher. */
  const piles = (...lines: string[]) => {
    const w = typedLines(...lines);
    const { sure, yours } = groupsOf(w, boxesOf(w.blocks));
    return [
      sure.flatMap(({ kind, spots }) => (kind === 'boxes' ? [] : spots.map(({ path }) => path[0]))),
      yours.map(({ path, problem }) => `${path[0]} ${problem.code}`),
    ];
  };
  assert.equal(say(typedLines('Speed: ____ m/s').blocks[0]), 'Speed: m slash s');
  assert.deepEqual(piles('Triangle ABC ~ triangle DEF.', 'The interval is [3, 5].'), [[], ['0 sign', '1 sign']]);
  assert.deepEqual(
    piles(
      'Use the red line.',
      'Look at the graph on the right.',
      p(run('What does the underlined word mean: ') + run('big', LINE) + run(' dog?')),
      'Circle the verb.',
    ),
    [[], ['0 needs-colour', '1 needs-position', '2 needs-look', '3 needs-pen']],
  );
  assert.deepEqual(piles(p(run('x') + small + run(' - 5x + 6 = 0')), p(run('9.8 m/s') + small), '3^x+1'), [
    [0, 1],
    ['2 typed-math'],
  ]);
  const lines = [
    'Part B',
    'Rivers are long.',
    'Name: ____',
    'What is a river?',
    'Read the text',
    'It is long.',
    'delta',
    'spring',
    'valley',
  ];
  assert.deepEqual(
    piles(p(run('Rivers'), style('Heading1')), ...lines.map((line) => (line.endsWith('.') ? line : p(run(line, BOLD))))),
    [[1], [5, 7, 8, 9].map((i) => `${i} fake-heading`)],
  );
  assert.deepEqual(
    story(typedLines('1. x = ____ or x = ____'))[0],
    '1. x equals Question 1, blank 1 of 2, after x equals, edit or x equals Question 1, blank 2 of 2, after or x equals, edit [blank]',
  );
  assert.deepEqual(outcome('4. Why did the war begin?')[0], ['Answer to 4. Why did the war begin?']);
  assert.equal(
    labels(
      read(
        table([
          [cell(p(run('Motion')), '<w:gridSpan w:val="2"/>')],
          ...[
            ['Time (s)', 'Distance (m)'],
            ['1', ''],
          ].map((row) => row.map((t) => cell(p(t && run(t))))),
        ]),
      ),
    )[0],
    'Distance (m) where Time (s) is 1, table 1, row 3',
  );
  const verbs = typedLines('What is the verb?', 'a) The dog runs.', 'b) A cat sleeps.', 'c) The bird sings.');
  assert.deepEqual([questions(verbs), labels(verbs).length], [['a) to c): parts?'], 3]);
  assert.deepEqual(outcome('II. True or false? Circle T or F.', '1. The sun is a star.', '2. Iron floats.'), [
    ['Answer to 1. The sun is a star.', 'Answer to 2. Iron floats.'],
    [],
  ]);
});
