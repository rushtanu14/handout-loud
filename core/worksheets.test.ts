// Worksheets written the way teachers and Word really write them, and sentences for the open question rules.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { boxesOf } from './boxes.ts';
import { review, say, startSpeech } from './listen.ts';
import { applyFix } from './fix.ts';
import { toPage } from './page.ts';
import { withoutSpace } from './questions.ts';
import { readDocx } from './read-docx.ts';
import { image, M, makeDocx, p, run, style } from './sample.ts';
import type { TextBlock, Worksheet } from './types.ts';

before(() => startSpeech());

// Word cuts a sentence into runs at spelling marks and edits, with revision ids and language tags on each.
const LANG = '<w:lang w:val="en-GB"/>';
const typed = (text: string, pr = '') =>
  text.split(/(?<=\s)(?=\S{5})/).map((piece, i) => `${i % 2 ? '<w:proofErr w:type="spellStart"/>' : ''}${run(piece, `<w:rFonts w:ascii="Comic Sans MS" w:hAnsi="Comic Sans MS"/>${pr}<w:sz w:val="24"/>${LANG}`).replace('<w:r>', '<w:r w:rsidRPr="00A1B2C3">')}${i % 2 ? '<w:proofErr w:type="spellEnd"/>' : ''}`).join('');
const BOLD = '<w:b/><w:bCs/>';
const LINE = '<w:u w:val="single"/>';
const num = (id: number, level = 0) => `${style('ListParagraph')}<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr>`;
const dots = '<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9026"/></w:tabs>';
const cell = (content: string, pr = '') => `<w:tc><w:tcPr><w:tcW w:w="2254" w:type="dxa"/>${pr}</w:tcPr>${content}</w:tc>`;
const table = (rows: string[][]) => `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/></w:tblPr>${rows.map((c) => `<w:tr w:rsidR="00A1">${c.join('')}</w:tr>`).join('')}</w:tbl>`;
const words = (rows: string[][]) => table(rows.map((row) => row.map((t) => cell(p(t ? typed(t) : '')))));
const lvl = (i: number, format: string, text: string) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/></w:lvl>`;
const NUMBERING = `<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0">${lvl(0, 'decimal', '%1.')}${lvl(1, 'lowerLetter', '%2)')}${lvl(2, 'lowerRoman', '(%3)')}</w:abstractNum><w:abstractNum w:abstractNumId="1">${lvl(0, 'upperLetter', '%1.')}</w:abstractNum><w:abstractNum w:abstractNumId="2">${lvl(0, 'bullet', '\uF0B7')}</w:abstractNum><w:abstractNum w:abstractNumId="3">${lvl(0, 'decimal', 'Question %1:')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${[11, 12, 13].map((id) => `<w:num w:numId="${id}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('')}<w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num><w:num w:numId="3"><w:abstractNumId w:val="3"/></w:num></w:numbering>`;
const read = (body: string) => readDocx(makeDocx(body, [], { 'word/numbering.xml': NUMBERING }), DOMParser);

/** One line per block: what is heard on the student page, and the problems. */
const story = (w: Worksheet, boxes = boxesOf(w.blocks)) => review(w).blocks.map(({ block, problems }) => `${say(block, { boxes })}${problems.length ? ` [${[...new Set(problems.map((q) => q.code))].join(' ')}]` : ''}`);
const labels = (w: Worksheet) => Array.from(toPage(w, 'Test.docx').matchAll(/aria-label="((?:Blank|Answer)[^"]*)"/g), (m) => m[1]);

const box = (text: string) => `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor><wp:docPr id="7" name="Text Box 7"/><wps:wsp><wps:txbx><w:txbxContent>${p(typed(text))}</w:txbxContent></wps:txbx></wps:wsp></wp:anchor></w:drawing></mc:Choice></mc:AlternateContent></w:r>`;
const SHEETS: Record<string, string> = {
  biology: [
    p(typed('The animal cell', BOLD + LINE)),
    p(typed('Name') + run('\t', LINE) + typed(' Class') + run('\t', LINE), '<w:tabs><w:tab w:val="left" w:pos="5000"/><w:tab w:val="left" w:pos="9000"/></w:tabs>'),
    p(image(1, 'Picture 1', 4, 3) + box('A ________') + box('B ________') + box('C nucleus')),
    p(typed('Label parts A and B on the diagram.'), num(1)),
    p(typed('What does the nucleus do?'), num(1)),
    p(''), p(''),
    p(typed('Explain why plant cells have a cell wall but animal cells do not.'), num(1)),
    p(run('_'.repeat(70))), p(run('_'.repeat(70))),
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
    words([['Element', 'Symbol', 'Protons', 'Electrons'], ['Sodium', 'Na', '', '11'], ['Chlorine', '', '17', ''], ['', 'Mg', '12', '']]),
    p(typed('Write the formula of water: ') + typed('H') + run('2', '<w:vertAlign w:val="subscript"/>') + typed('O')),
    p(typed('Balance this equation.'), num(1)),
    p(M.math(M.r('__'), M.sub(M.r('H'), M.r('2')), M.r('+'), M.sub(M.r('O'), M.r('2')), M.r('→'), M.r('__'), M.sub(M.r('H'), M.r('2')), M.r('O'))),
  ].join(''),
  french: [
    p(typed('Le vocabulaire : la nourriture'), style('Heading1')),
    p(typed('Traduis les mots en anglais.')),
    p(typed('le fromage') + run('\t'), num(1) + dots),
    p(typed('la pomme') + run('\t'), num(1) + dots),
    p(typed('des œufs') + run('\t'), num(1) + dots),
    words([['Français', 'Anglais'], ['le pain', 'bread'], ['l’eau', '']]),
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
  [['Directions: Solve each equation.', '1. x + 3 = 5', '2. 2x = 14'], [0, 1, 1]],
  [['1. Put the beaker on the tripod.', '2. Light the burner.', '3. Wait two minutes.'], [0, 0, 0]],
  [['4. In your own words, say what a metaphor is.'], [3]],
  [['Q1. Which river runs through Paris?'], [1]],
  [['5. Read the poem on page 12.'], [0]],
  [['6. Using the graph, estimate the speed at 4 seconds.'], [1]],
  [['Correct the mistakes in these sentences.', '1. She go to school.', '2. They was late.'], [0, 1, 1]],
  [['7. A triangle has sides of 3 cm, 4 cm and 5 cm. Show that it has a right angle.'], [1]],
  [['Homework due Friday. No late work.'], [0]],
  [['Write your name at the top.'], [0]],
  [['8. Which word is a verb?', 'A) run', 'B) table', 'C) green'], [0, 0, 0, 1]],
  [['9. The opposite of hot is ____.'], [0]],
  [['10. Explain the joke.', '____________________'], [0, 0]],
  [['11. Simplify:', 'a) 3x + 2x', 'b) 7y - y'], [0, 1, 1]],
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
  [['1. Always wear goggles.', '2. Tie back long hair.'], [0, 0]],
  [['17. 3(x + 2) = 21'], [1]],
  [['Look at the map on page 9.'], [0]],
  [['Look at the map. Which town is furthest north?'], [1]],
  [['Match each word to its meaning.'], [0]],
  [['18. Put these events in order: war, treaty, election.'], [1]],
  [['i) State Ohm’s law.', 'ii) Calculate the current.'], [1, 1]],
  [['19. Is 91 a prime number? Give a reason.'], [1]],
  [['Extension: Research another planet and write a paragraph about it.'], [3]],
  [['20. Rewrite the sentence in the past tense: She walks home.'], [1]],
  [['Use the words in the box to help you.'], [0]],
  [['Which of these is NOT a fuel?', 'a) coal', 'b) oil', 'c) sand', 'd) gas'], [0, 0, 0, 0, 1]],
  [['Tom has 5 apples. He gives 2 away.'], [0]],
  [['21. Tom has 5 apples. He gives 2 away. How many are left?'], [1]],
  [['Set A', '22. 6 x 7'], [0, 1]],
  [['Please hand this in by 3 pm.'], [0]],
  [['23. Justify your choice.'], [3]],
  [['Summarise the chapter in three sentences.'], [3]],
  [['Learning goal: I can explain how rivers erode land.'], [0]],
  [['24. Draw a food chain with four living things.'], [1]],
  [['Name:', 'Date:'], [0, 0]],
  [['Reflection: what did you find hard today?'], [1]],
  [['25. The boiling point of ethanol is 78 degrees.', '26. Gold is a metal.'], [0, 0]],
  [['Record your results.'], [0]],
];

test('choices followed by an unrelated blank equation still get a box', () => {
  const lines = ['1. Which is a mammal?', 'a) shark', 'b) dolphin'].map((l) => p(run(l))).join('');
  assert.deepEqual(answered(lines + p(M.math(M.r('x='), M.r('___')))), [0, 0, 1, 0]);
  assert.deepEqual(answered(lines + p(run('Answer: ____'))), [0, 0, 0, 0]);
});

test('a finished table with joined cells is not answer space, one with a gap is', () => {
  const metals = (last: string) => table([[cell(p(run('Metal')), '<w:vMerge w:val="restart"/>'), cell(p(run('Test')))], [cell(p(''), '<w:vMerge/>'), cell(p(last && run(last)))]]);
  assert.deepEqual(answered(p(run('1. Which metal is it?')) + metals('Acid')), [1, 0]);
  assert.deepEqual(answered(p(run('1. Which metal is it?')) + metals('')), [0, 0]);
});

const misses = (batch: typeof LINES) => batch.filter(([lines, want]) => String(answered(lines.map((l) => p(run(l))).join(''))) !== String(want)).map(([lines]) => lines[0]);

// Found by a teacher, a student and a reviewer who tried the tool, together with lines close to them that must not get a box.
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
  [['2. Explain why rivers bend.', 'Speed of the water: ____ m/s'], [3, 0]],
  [['2. Explain why rivers bend.', '____________________'], [0, 0]],
  [['Do you agree with the writer?   ☐ Yes   ☐ No   ☐ Not sure'], [1]],
  [['Do you agree with the writer?', '□ Yes   □ No'], [0, 1]],
  [['4. The sun is a star.', '[ ] True   [ ] False'], [0, 1]],
  [['Check your work:', '□ I used capital letters   □ I used full stops'], [0, 0]],
  [['Which is a mammal?', '□ shark', '□ dolphin'], [0, 0, 0]], // each square is a blank of its own
];

test('open questions: 76 kinds of line get the right space', () => {
  assert.deepEqual(misses(LINES), []);
  assert.deepEqual(misses(FRESH), []); // 28 of 30 at first. Putting things in order, and doing one thing and then writing, were added later.
  assert.deepEqual(misses(REPORTED), []);
});

test('numbered lines and orders with nowhere to answer are listed, and lines with an answer place, parts or choices are not', () => {
  const listed = (...lines: string[]) => withoutSpace(read(lines.map((l) => p(run(l))).join('')).blocks);
  assert.deepEqual(listed('4. Fill in the missing word: The end of a river is called its mouth', '5. Name a river.', '6. The longest river is ____.', '7. Heat the water.'), [0, 3]);
  assert.deepEqual(listed('1. Work these out.', 'a) 2 + 2 =', 'b) 3 + 3 =', '2. Which is a mammal?', 'a) shark', 'b) dolphin', 'Take care.'), []);
  assert.deepEqual(listed('Write three facts about the Nile below', 'Use the map to help you.', 'Answer the questions.', '1. Name a river.', 'The State of Israel, which lists its rivers, gave names to them.'), [0]);
  const w = read(p(run('7. Heat the water.')));
  assert.deepEqual(withoutSpace(applyFix(w, [0], { kind: 'answer-space', lines: 0 }).blocks), []); // the teacher has decided
});

test('squares inside a sum or a word are places to write, and squares that start a line are one choice', () => {
  const count = (...lines: string[]) => labels(read(lines.map((l) => p(run(l))).join(''))).length;
  assert.equal(count('4 cm = □ mm   7 m = □ cm'), 2);
  assert.equal(count('c□t  d□g'), 2);
  assert.equal(count('3 miles = [ ] km = [ ] m'), 2);
  assert.equal(count('The sun is a star. ☐ True ☐ False', 'Water is an element. ☐ True ☐ False'), 2);
  assert.equal(count('1. The sun is a star. ☐ True ☐ False', '2. Water is an element. ☐ True ☐ False', '3. Iron floats. ☐ True ☐ False'), 3);
  assert.equal(count('1. Tick true or false.', 'a) The sun is a star. ☐ True ☐ False', 'b) Iron floats. ☐ True ☐ False'), 2);
  assert.equal(count('1. The sun is a star.', '☐ True ☐ False', '2. Iron floats.', '☐ True ☐ False'), 2);
  assert.equal(count('Tick the mammals: ☐ shark ☐ dolphin ☐ whale'), 1);
  assert.equal(count('I can add fractions. ☐ yes ☐ not yet'), 0);
  assert.equal(count('I feel: ☐ happy ☐ sad ☐ angry'), 1);
  assert.deepEqual(labels(read(words([['Statement', 'Your answer'], ['The sun is a star.', '☐ True ☐ False'], ['Water is an element.', '☐ True ☐ False']]))), ['Answer for table 1, row 2, The sun is a star., Your answer', 'Answer for table 1, row 3, Water is an element., Your answer']);
});

test('questions in a table: every one has a place to answer, also in the first row and next to an empty cell', () => {
  const grid = words([['1. Solve 3x + 5 = 20', '2. Solve 2x - 1 = 9'], ['3. Solve x + 4 = 11', '4. Solve 5x = 45'], ['5. Solve 7x = 49', '']]);
  const names = ['Answer to 1. Solve 3x + 5 = 20, table 1, row 1, column 1', 'Answer to 2. Solve 2x - 1 = 9, table 1, row 1, column 2', 'Answer to 3. Solve x + 4 = 11, table 1, row 2, column 1', 'Answer to 4. Solve 5x = 45, table 1, row 2, column 2', 'Answer for table 1, row 3, 5. Solve 7x = 49, column 2'];
  assert.deepEqual(labels(read(grid)), names);
  // Its first row names no columns, whatever the file says, and nobody is asked which row does.
  assert.deepEqual(review(read(grid)).blocks[0].problems, []);
  const marked = read(grid.replace('<w:tr w:rsidR="00A1">', '<w:tr><w:trPr><w:tblHeader/></w:trPr>'));
  assert.deepEqual(labels(marked), names);
  assert.doesNotMatch(toPage(marked, 'Test.docx'), /<th\b/);
  assert.match(story(marked)[0], /row 2, column 1, 3\. Solve/);
  // Numbers can name columns too.
  assert.deepEqual(labels(read(words([['Question', '1.', '2.'], ['Answer', '', '']]))), ['Answer for table 1, row 2, Answer, 1.', 'Answer for table 1, row 2, Answer, 2.']);
  assert.equal(labels(read(words([['Question', 'Points'], ['What is a mammal?', '2'], ['Name a river.', '1']]))).length, 2); // the names of the columns are no questions
  assert.equal(labels(read(words([['1. The capital of Peru is ____.', '2. What is the capital of Chile?']]))).length, 2);
  assert.equal(labels(read(words([['What is a mammal?', 'Answer: ____']]))).length, 1);
  // Not understood as a question, so the teacher hears about it.
  assert.deepEqual(withoutSpace(read(p(run('Try these.')) + words([['1. Heat the water.', '2. Name a river.']])).blocks), [1]);
});

test('a score line, a signature or a table to complete is not the answer space of the question above it', () => {
  const page = (...lines: string[]) => labels(read(lines.map((l) => p(run(l))).join('')));
  assert.deepEqual(page('1. What is the capital of Peru?', '2. What is the capital of Chile?', 'Score: ____ / 2'), ['Answer to 1. What is the capital of Peru?', 'Answer to 2. What is the capital of Chile?', 'Blank 1, after Score']);
  assert.equal(page('1. What is a mammal?', 'Parent signature: ____').length, 2);
  assert.equal(labels(read(p(run('3. What is a mammal?')) + p(run('Complete the table.')) + words([['Animal', 'Legs'], ['Dog', '']]))).length, 2);
  assert.equal(page('2. Find the speed of the cart.', 'Speed: ____ m/s').length, 1); // this one is
});

test('numbers with nothing after them are places to write, and keep the numbers after them right', () => {
  const list = (id: number, ...lines: string[]) => lines.map((l) => p(l && run(l), num(id))).join('');
  const w = read(p(run('Name three metals.')) + list(1, '', '', '', 'Which metal rusts?'));
  assert.deepEqual(story(w).map((l) => l.replace(/ edit.*/, '')), ['Name three metals.', '1. Blank 1, after 1, space for Name three metals.', '2. Blank 2, after 2, space for Name three metals.', '3. Blank 3, after 3, space for Name three metals.', '4. Which metal rusts? Answer to 4. Which metal rusts?']);
  assert.match(toPage(w, 'Test.docx'), /<li value="4">Which metal rusts\?/);
  assert.deepEqual(labels(read(list(1, 'What is iron?', ''))), ['Answer to 1. What is iron?']); // left over from pressing Enter
  assert.equal(read(list(1, 'What is iron?') + p(run('2, but hidden', '<w:vanish/>'), num(1)) + list(1, 'What is tin?')).blocks.length, 2);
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

test('numbers from a list style, old drop-downs and one ruled line after a label', () => {
  const numbering = NUMBERING.replace('</w:numbering>', `<w:abstractNum w:abstractNumId="8">${lvl(0, 'decimal', 'Q%1')}</w:abstractNum><w:abstractNum w:abstractNumId="9"><w:numStyleLink w:val="Questions"/></w:abstractNum><w:num w:numId="8"><w:abstractNumId w:val="8"/></w:num><w:num w:numId="9"><w:abstractNumId w:val="9"/></w:num></w:numbering>`);
  const styles = '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="numbering" w:styleId="Questions"><w:pPr><w:numPr><w:numId w:val="8"/></w:numPr></w:pPr></w:style></w:styles>';
  const w = readDocx(makeDocx(p(run('What is iron?'), num(9)) + p(run('What is tin?'), num(9)), [], { 'word/numbering.xml': numbering, 'word/styles.xml': styles }), DOMParser);
  assert.deepEqual((w.blocks as TextBlock[]).map((b) => b.list?.text), ['Q1', 'Q2']);
  const old = '<w:r><w:fldChar w:fldCharType="begin"><w:ffData><w:ddList><w:result w:val="0"/><w:listEntry w:val="fish"/><w:listEntry w:val="amphibian"/></w:ddList></w:ffData></w:fldChar></w:r>';
  assert.deepEqual(read(p(run('A frog is a ') + old)).lost, ['drop-down choices: fish, amphibian']);
  const ruled = p('', '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="auto"/></w:pBdr>');
  assert.deepEqual(labels(read(p(run('Reason:')) + ruled)), ['Blank 1, space for Reason:']);
  // The words run past the first stop, so the one tab reaches the dotted line.
  assert.deepEqual(labels(read(p(run('The capital city of France is\t'), '<w:tabs><w:tab w:val="left" w:pos="720"/><w:tab w:val="right" w:leader="dot" w:pos="9026"/></w:tabs>'))), ['Blank 1, after The capital city of France is']);
});

test('equations under one order each get a box named after them, and so do sums', () => {
  const eq = (...parts: string[]) => p(`<m:oMathPara>${M.math(...parts)}</m:oMathPara>`);
  const two = eq(M.r('2x+1=7')) + eq(M.r('3x-2=10'));
  for (const order of ['Solve each equation.', 'Solve these equations.', '3. Solve the following equations.']) {
    const w = read(p(run(order)) + two + p(run('4. Name a river.')));
    assert.deepEqual(labels(w), ['Answer to 2 x plus 1 equals 7', 'Answer to 3 x minus 2 equals 10', 'Answer to 4. Name a river.'], order);
    assert.deepEqual(withoutSpace(w.blocks), [], order);
  }
  assert.deepEqual(labels(read(p(run('5. Solve for x.')) + eq(M.r('2x+1=7')))), ['Answer to 5. Solve for x.']);
  assert.deepEqual(labels(read(p(run('This formula will help you:')) + eq(M.r('v=at')))), []);
  assert.equal(labels(read(p(run('Work these out.')) + p(run('5 + 7 =')) + p(run('8 + 6 =')))).length, 2);
  assert.equal(labels(read(words([['5 + 7 =', '8 + 6 ='], ['9 + 4 =', '3 + 3 =']]))).length, 4);
});

test('questions in the first person, as a heading, or with only numbers under them', () => {
  const page = (...lines: string[]) => labels(read(lines.map((l) => p(run(l))).join('')));
  assert.equal(page('Write your own ending to the story.', 'Write your opinion in one paragraph.').length, 2);
  assert.equal(page('Write your name at the top.', 'Write your answers in pen.').length, 0);
  assert.deepEqual(page('Name three metals.', '1.', '2.', '3.'), ['Blank 1, after 1, space for Name three metals.', 'Blank 2, after 2, space for Name three metals.', 'Blank 3, after 3, space for Name three metals.']);
  assert.equal(page('1.', 'Heat the water.').length, 0);
  assert.deepEqual(withoutSpace(read(p(run('1. What is photosynthesis?'), style('Heading2')) + p(run('Rivers'), style('Heading2'))).blocks), [0]);
});

test('a row of dashes after words is a blank, one that divides the page or points somewhere is not', () => {
  const blanks = (line: string) => labels(read(p(run(line)) + p(run('End')))).length;
  assert.deepEqual(['x = -----', 'Name: ————————', 'The capital of Spain is – – – – –.', '----------', 'ice ----> water', 'ice - - - - > water', '5 - 3 = 2'].map(blanks), [1, 1, 1, 0, 0, 0, 0]);
});

test('squares, borders under empty lines, and room after a label are places to write', () => {
  const blanks = (body: string) => labels(read(body)).filter((name) => name.startsWith('Blank'));
  assert.deepEqual(blanks(p(run('12 - □ = 7')) + p(run('8 + [   ] = 10'))), ['Blank 1, after 12 -', 'Blank 2, after 8 +']);
  assert.deepEqual(blanks(p(run('Yes ☐   No ☐'))), ['Blank 1, after Yes', 'Blank 2, after No']);
  assert.deepEqual(blanks(p(run('Name:\t\t\t\tClass:\t\t'))), ['Blank 1, after Name', 'Blank 2, after Class']);
  assert.deepEqual(blanks(p(run('Name:              Class:')) + p(run('You need:\ta beaker')) + p(run('Pick a colour (red or blue).'))), ['Blank 1, after Name']);
  const ruled = p('', '<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="auto"/></w:pBdr>');
  assert.deepEqual(blanks(p(run('Explain how the heart moves blood')) + ruled + ruled + ruled), ['Blank 1, space for Explain how the heart moves blood']);
  assert.deepEqual(blanks(p(run('1. Name a river.')) + ruled), ['Blank 1, space for 1. Name a river.']);
  assert.deepEqual(blanks(p(run('Rivers')) + ruled + p(run('Rivers are long.'))), []); // one line under a title only divides the page
});

test('ruled lines under one question are one box with as many lines, and two blanks on a line stay two', () => {
  const page = (body: string) => toPage(read(body), 'Test.docx');
  const line = p(run('_'.repeat(70)));
  assert.match(page(p(run('3. Explain why.')) + line + line + line), /<textarea rows="3"[^>]*aria-label="Blank 1, space for 3\. Explain why\."/);
  assert.match(page(p(run('_'.repeat(240)))), /<textarea rows="3"/); // one long run that Word wraps over three lines
  assert.equal(labels(read(p(run('____\t\t____')) + line)).length, 3);
  assert.match(page(p(run('The heart has ____ parts.'))), /<input type="text"[^>]*aria-label="Blank 1, after The heart has">/);
});

test('biology: a labelled diagram with text boxes, underlined tabs and full lines to write on', () => {
  const w = read(SHEETS.biology);
  assert.deepEqual(story(w), [
    'The animal cell [fake-heading]', 'Name Blank 1, after Name, edit Class Blank 2, after Class, edit [blank]', 'graphic, Picture with no description [picture-no-description]', 'A Blank 3, after A, edit [text-box blank]', 'B Blank 4, after B, edit [blank]', 'C nucleus',
    '1. Label parts A and B on the diagram. Answer to 1. Label parts A and B on the diagram. edit, multi line', '2. What does the nucleus do? Answer to 2. What does the nucleus do? edit, multi line',
    '3. Explain why plant cells have a cell wall but animal cells do not.', 'Blank 5, space for 3. Explain why plant cells have a cell wall but... edit, multi line [blank]',
  ]);
});

test('history: typed a) b) c), and dotted lines numbered under a question', () => {
  const w = read(SHEETS.history);
  assert.deepEqual(story(w).slice(3), [
    'Read Source A and answer the questions.', 'a) What is the message of Source A? (2 marks) Answer to a) What is the message of Source A? (2 marks), edit, multi line',
    'b) How useful is Source A to a historian? Explain your answer. (4 marks) Answer to b) How useful is Source A to a historian? Explain your answer... edit, multi line', 'c) Give two other methods the campaigners used. (2 marks)',
    '1. Blank 1, after 1, space for c) Give two other methods the campaigners used. (2 marks), edit [blank]', '2. Blank 2, after 2, space for c) Give two other methods the campaigners used. (2 marks), edit [blank]',
  ]);
});

test('quiz: one box after the last choice, none when the question has its own blank, letters start again', () => {
  const w = read(SHEETS.quiz);
  assert.deepEqual(labels(w), ['Answer to 1. Which of these is a mammal?', 'Blank 1, after Water boils at', 'Answer to 3. Which gas do plants take in?', 'Answer to 4. The sun is a star. True / False']);
  assert.deepEqual(story(w).slice(7, 9), ['A. 50', 'B. 100']);
  assert.match(toPage(w, 'Test.docx'), /<li value="4">Trout<textarea[^>]*><\/textarea><\/li><\/ol><ol type="1"><li value="2">Water/);
});

test('chemistry: a box in each empty cell and each blank of an equation', () => {
  const w = read(SHEETS.chemistry);
  assert.deepEqual(labels(w), ['Answer for table 1, row 2, Sodium, Protons', 'Answer for table 1, row 3, Chlorine, Symbol', 'Answer for table 1, row 3, Chlorine, Electrons', 'Answer for table 1, row 4, Element', 'Answer for table 1, row 4, Electrons']);
  assert.match(toPage(w, 'Test.docx'), /aria-label="Equation blank 2, in blank 1 H sub 2 plus O sub 2 right arrow blank 2 H sub 2 of O"/);
  assert.equal(w.blocks.some((b) => b.kind !== 'table' && b.answer), false);
});

test('French word list: dotted tabs become boxes, but French instructions are not understood', () => {
  const w = read(SHEETS.french);
  assert.deepEqual(labels(w), ['Blank 1, after le fromage', 'Blank 2, after la pomme', 'Blank 3, after des œufs', 'Answer for table 1, row 3, l’eau, Anglais']); // "Écris trois phrases." gets no box: English only
});

test('numbered headings and nested parts: only the parts get boxes', () => {
  const w = read(SHEETS.mixed);
  assert.deepEqual((w.blocks as TextBlock[]).map((b) => b.answer ?? 0), [0, 0, 1, 0, 1, 1]);
  assert.match(toPage(w, 'Test.docx'), /<li value="1" class="own">Question 1: Forces<\/li>/);
});
