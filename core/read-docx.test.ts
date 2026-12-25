// What a Word file holds besides plain lines: words nobody can see, fields, links, drawings, and numbers that go on.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { boxesOf } from './boxes.ts';
import { review, say, startSpeech } from './listen.ts';
import { toPage } from './page.ts';
import { readDocx } from './read-docx.ts';
import { image, makeDocx, p, run } from './sample.ts';
import type { TextBlock, Worksheet } from './types.ts';
import { writeDocx } from './write-docx.ts';

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
const read = (...args: Parameters<typeof makeDocx>) => readDocx(makeDocx(...args), DOMParser);
const heard = ({ blocks }: Worksheet) => blocks.map((b) => say(b, { boxes: boxesOf(blocks) }));
const main = (w: Worksheet) => /<main>([^]*)<section id="hand-in"/.exec(toPage(w, 'Test.docx'))![1];
const names = ({ blocks }: Worksheet) =>
  Array.from(boxesOf(blocks).values())
    .flat()
    .map(({ name }) => name);
const codes = (w: Worksheet) => review(w).blocks.map(({ problems }) => problems.map(({ code }) => code));
before(() => startSpeech());

const ink = (hex: string, more = '') => `<w:color w:val="${hex}"${more}/>`;
const shade = (hex: string) => `<w:shd w:val="clear" w:color="auto" w:fill="${hex}"/>`;
/** The Text Fill of Word's text effects. */
const filled = (inner: string) =>
  `<w14:textFill xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml">${inner}</w14:textFill>`;
const solid = (hex: string, alpha = '') =>
  filled(
    `<w14:solidFill><w14:srgbClr w14:val="${hex}">${alpha && `<w14:alpha w14:val="${alpha}"/>`}</w14:srgbClr></w14:solidFill>`,
  );
const marker = (name: string) => `<w:highlight w:val="${name}"/>`;
const cell = (inner: string, pr = '') => `<w:tc>${pr && `<w:tcPr>${pr}</w:tcPr>`}${inner}</w:tc>`;
/** One column under a dark head row, as in Word's "Grid Table 4". */
const darkHead = (head: string, body: string, look = 'w:val="0420"') =>
  `<w:tbl><w:tblPr><w:tblStyle w:val="Dark"/><w:tblLook ${look}/></w:tblPr><w:tr>${cell(head)}</w:tr><w:tr>${cell(body)}</w:tr></w:tbl>`;
const STYLES = {
  'word/styles.xml': `<w:styles ${W}><w:style w:type="character" w:styleId="Key"><w:rPr>${ink('FFFFFF')}</w:rPr></w:style><w:style w:type="paragraph" w:styleId="KeyLine"><w:rPr>${ink('FFFFFF')}</w:rPr></w:style>
    <w:style w:type="table" w:styleId="Dark"><w:tblStylePr w:type="firstRow"><w:rPr>${ink('FFFFFF')}</w:rPr><w:tcPr>${shade('000000')}</w:tcPr></w:tblStylePr><w:tblStylePr w:type="band1Horz"><w:tcPr>${shade('D9E2F3')}</w:tcPr></w:tblStylePr></w:style></w:styles>`,
};
const wsp = (inner: string, geometry = 'rect', fill = '', about = '') =>
  `<wps:wsp>${about}<wps:spPr><a:xfrm ${A}><a:ext cx="5486400" cy="0"/></a:xfrm><a:prstGeom ${A} prst="${geometry}"/>${fill && (fill === 'none' ? `<a:noFill ${A}/>` : `<a:solidFill ${A}><a:srgbClr val="${fill}"/></a:solidFill>`)}</wps:spPr>${inner}</wps:wsp>`;
const words = (inner: string) => `<wps:txbx><w:txbxContent>${inner}</w:txbxContent></wps:txbx>`;
/** Low and wide, as a picture of an equation would be. */
const drawing = (inner: string, about = 'name="Group 2"') =>
  `<w:r><w:drawing><wp:anchor><wp:extent cx="2743200" cy="457200"/><wp:docPr id="5" ${about}/>${inner}</wp:anchor></w:drawing></w:r>`;

test('words in the colour of what is behind them stay with the teacher, wherever the colour comes from', () => {
  const white = 'white text';
  const hidden = 'hidden text';
  const line = (pr: string) => p(run('5 + 7 = ') + run('TWELVE', pr) + run(' apples'));
  const cases: [name: string, body: string, where: string][] = [
    ['white', line(ink('FFFFFF')), white],
    ['by a character style', line('<w:rStyle w:val="Key"/>'), white],
    ['by a paragraph style', p(run('TWELVE'), '<w:pStyle w:val="KeyLine"/>'), white],
    ['the white of the theme', line(ink('auto', ' w:themeColor="background1"')), white],
    [
      'the white of the theme next to other digits, as python-docx writes it',
      line(ink('000000', ' w:themeColor="background1"')),
      white,
    ],
    ['nearly white', line(ink('FEFEFE')), white],
    ['a white marker', line(ink('FFFFFF') + marker('white')), white],
    ['no marker', line(ink('FFFFFF') + marker('none')), white],
    ['under a dark head row', darkHead(p(run('Metal')), p(run('TWELVE', ink('FFFFFF')))), white],
    ['a white text box', p(run('Sum') + drawing(wsp(words(p(run('TWELVE', ink('FFFFFF')))), 'rect', 'FFFFFF'))), white],
    ['a clear text box', p(run('Sum') + drawing(wsp(words(p(run('TWELVE', ink('FFFFFF')))), 'rect', 'none'))), white],
    ['a white Text Fill', line(ink('000000') + solid('FFFFFF')), white],
    ['no Text Fill at all', line(filled('<w14:noFill/>')), white],
    ['a Text Fill that is all clear', line(solid('000000', '100000')), white],
    ['black under a black marker', line(ink('000000') + marker('black')), hidden],
    ['the usual black under a black marker', line(marker('black')), hidden],
    ['black on a black shade', line(ink('000000') + shade('000000')), hidden],
    ['yellow under a yellow marker', line(ink('FFFF00') + marker('yellow')), hidden],
    [
      'blue in a blue cell',
      `<w:tbl><w:tr>${cell(p(run('TWELVE', ink('4472C4'))), shade('4472C4'))}${cell(p(run('Sum')))}</w:tr></w:tbl>`,
      hidden,
    ],
  ];
  for (const [name, body, where] of cases) {
    const w = read(p(run('1. What is 5 + 7?')) + body, [], STYLES);
    assert.doesNotMatch(main(w), /TWELVE/, name);
    assert.deepEqual([w.elsewhere, w.lost], [[[where, 'TWELVE']], []], name);
  }
  const seen: [name: string, body: string][] = [
    ['white in the dark head row', darkHead(p(run('TWELVE', ink('FFFFFF'))), p(run('Iron')))],
    ['white in the head row by the style of the table', darkHead(p(run('TWELVE')), p(run('Iron')))],
    ['the usual black on a dark shade, which Word turns white', line(shade('1F3864'))],
    ['white under a blue marker', line(ink('FFFFFF') + marker('blue'))],
    ['white in a dark text box', p(run('Sum') + drawing(wsp(words(p(run('TWELVE', ink('FFFFFF')))), 'rect', '1F3864')))],
    [
      'white in a clear box on a picture',
      p(image(1, 'Map', 4, 3, 'A map') + drawing(wsp(words(p(run('TWELVE', ink('FFFFFF')))), 'rect', 'none'))),
    ],
    ['a black Text Fill on white letters', line(ink('FFFFFF') + solid('000000'))],
    ['a Text Fill that is half clear', line(solid('000000', '50000'))],
    ['grey letters to trace', line(ink('D9D9D9'))],
    ['white letters with a line around them', line(ink('FFFFFF') + '<w:outline/>')],
  ];
  for (const [name, body] of seen) {
    const w = read(body, [], STYLES);
    assert.match(main(w), /TWELVE/, name);
    assert.deepEqual(w.elsewhere, [], name);
  }
});

test('the colour of the page counts where Word shows it', () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const on = (hex: string, body: string, shown = '<w:displayBackgroundShape/>') => {
    const files = unzipSync(
      makeDocx(p(run('1. What is 5 + 7?')) + body, [['rIdSet', 'settings', 'settings.xml']], {
        'word/settings.xml': `<w:settings ${W}>${shown}</w:settings>`,
      }),
    );
    const w = readDocx(
      zipSync({
        ...files,
        'word/document.xml': strToU8(
          strFromU8(files['word/document.xml']).replace('<w:body>', `<w:background w:color="${hex}"/><w:body>`),
        ),
      }),
      DOMParser,
    );
    return [/TWELVE/.test(main(w)), w.elsewhere.length];
  };
  const answer = (hex: string) => p(run('TWELVE', ink(hex)));
  assert.deepEqual(
    [
      on('C6E0B4', answer('C6E0B4')),
      on('C6E0B4', answer('C6E0B4'), ''),
      on('1F3864', answer('FFFFFF')),
      on('FFFFFF', answer('FFFFFF')),
    ],
    [
      [false, 1],
      [true, 0],
      [true, 0],
      [false, 1],
    ],
  );
});

test('letters that sit higher or lower are powers and indices, whichever way Word was told', () => {
  const moved = (points: number) => `<w:position w:val="${points}"/>`;
  assert.deepEqual(
    codes(
      read(
        p(run('Solve x') + run('2', moved(6)) + run(' - 5x = 0.')) +
          p(run('Name the gas CO') + run('2', moved(-6)) + run('.')) +
          p(run('Read the ') + run('note', moved(6)) + run(' first.')),
      ),
    ).map((all) => all.includes('typed-math')),
    [true, false, false],
  );
  assert.equal(
    heard(read(p(run('CO') + run('2', moved(-6)) + run(' and O') + run('2', '<w:vertAlign w:val="subscript"/>'))))[0],
    'CO2 and O2',
  );
  const { blocks } = read(p(run('H') + run('2', moved(-6)) + run('O and x') + run('2', moved(6))));
  assert.deepEqual(
    (blocks[0] as TextBlock).parts.flatMap((q) => (q.type === 'text' && q.script ? [q.script] : [])),
    ['sub', 'sup'],
  );
});

test('what stands in the header is told, with its words apart, and the number of the page is not', () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const told = (inner: string) =>
    read(p(run('Look')), [['rId9', 'footer', 'footer1.xml']], {
      'word/footer1.xml': `<w:ftr ${W}>${inner}</w:ftr>`,
    }).elsewhere.map(([, text]) => text);
  assert.deepEqual(
    told(p(run('Ms. Raman') + '<w:r><w:tab/></w:r>' + run('Room 12')) + p(run('Unit') + '<w:r><w:br/></w:r>' + run('3'))),
    ['Ms. Raman Room 12 Unit 3'],
  );
  assert.deepEqual(
    ['3', 'Page 3', 'Page 3 of 4', '- 3 -', 'p. 3', '3/4'].flatMap((number) => told(p(run(number)))),
    [],
  );
  assert.deepEqual(told(p(run('Page 3: Rivers'))), ['Page 3: Rivers']);
});

test('words that nobody can see leave their place: a line to write on, a number with room, and the picture next to them', () => {
  const white = (text: string, more = '') => run(text, ink('FFFFFF') + more);
  assert.deepEqual(heard(read(p(run('Rust is ') + white('iron oxide', '<w:u w:val="single" w:color="000000"/>') + run('.')))), [
    'Rust is Blank, after Rust is, edit.',
  ]);
  const item = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>';
  const list = read(p(run('Name three metals.')) + ['iron', 'zinc', 'lead'].map((metal) => p(white(metal), item)).join(''));
  assert.deepEqual([names(list).length, list.elsewhere], [3, [['white text', 'iron zinc lead']]]);
  const metals = read(p(white('TW') + white('ELVE') + run('\t') + white('Cu')) + p(run('Look')));
  assert.deepEqual(metals.elsewhere, [['white text', 'TWELVE Cu']]);
  // A picture has no colour of its own, so white ink does not hide it.
  const owl = read(
    p(run('1. What animal is this?')) + p(image(1, 'Picture 1', 2, 2).replace('<w:r>', `<w:r><w:rPr>${ink('FFFFFF')}</w:rPr>`)),
  );
  assert.deepEqual(codes(owl)[1], ['picture-no-description']);
});

test('what only Word can show is named, and a simple fraction of the old kind is read', () => {
  const field = (code: string, result = '') =>
    `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r>${result && `<w:r><w:fldChar w:fldCharType="separate"/></w:r>${result}`}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const simple = (code: string, result = '') => `<w:fldSimple w:instr=" ${code} ">${result}</w:fldSimple>`;
  for (const kind of [field, simple]) {
    const most = read(p(run('Fill ') + kind('EQ \\f(3,4)') + run(' of the cup.')));
    assert.deepEqual([heard(most), most.lost], [['Fill three fourths of the cup.'], []]);
    const lost = (code: string, result?: string) => read(p(run('Look: ') + kind(code, result))).lost;
    assert.deepEqual(lost('EQ \\r(2,x+1)'), ['an old kind of equation: \\r(2,x+1)']);
    assert.deepEqual(lost('MACROBUTTON NoMacro [Click and type your name]'), ['words to click on: [Click and type your name]']);
    assert.deepEqual(lost('PAGE', run('3')), []); // what it shows is kept next to its code
  }
  const sign = (font: string, letter: string) =>
    read(p(run(letter, `<w:rFonts w:ascii="${font}" w:hAnsi="${font}"/>`) + run(' 4 + 4 = 8')));
  assert.deepEqual([heard(sign('Wingdings 2', 'P')), sign('Wingdings 2', 'P').lost], [['check 4 plus 4 equals 8'], []]);
  for (const [font, letter] of [
    ['Wingdings 2', 'N'],
    ['Wingdings 3', 'z'],
    ['Webdings', 'x'],
  ]) {
    const w = sign(font, letter);
    assert.deepEqual(
      [heard(w)[0], w.lost],
      ['4 plus 4 equals 8', [`symbol ${letter.charCodeAt(0).toString(16).toUpperCase()} in font ${font}`]],
    );
  }
  const more = read(
    p(run('Look')) + '<w:subDoc r:id="sub"/>',
    [
      ['sub', 'subDocument', 'part2.docx', 'External'],
      ['h', 'header', 'header1.xml'],
      ['f', 'footnotes', 'footnotes.xml'],
    ],
    {
      'word/header1.xml': `<w:hdr ${W} xmlns:wp="wp" xmlns:r="r">${p(image(1, 'Picture 1', 1, 1, 'Map of the class') + image(2, 'Logo', 1, 1).replace('name="Logo"/>', 'name="Logo"><x:decorative xmlns:x="x" val="1"/></wp:docPr>'))}</w:hdr>`,
      'word/footnotes.xml': `<w:footnotes ${W} xmlns:wp="wp" xmlns:r="r"><w:footnote>${p(image(1, 'Picture 2', 1, 1))}</w:footnote></w:footnotes>`,
    },
  );
  assert.deepEqual(more.lost, [
    'another document that belongs to this one: part2.docx',
    'picture in the header: Map of the class',
    'picture in the footnotes: Picture 2',
  ]);
});

test('a link reaches the student page however Word keeps it, and one that cannot is named', () => {
  const VIDEO = 'https://example.org/watch?v=1';
  const begin = (code: string) =>
    `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> HYPERLINK ${code} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`;
  const end = '<w:r><w:fldChar w:fldCharType="end"/></w:r>';
  const quoted = (code: string) => code.replaceAll('"', '&quot;');
  const page = (body: string) => {
    const w = read(body, [
      ['video', 'hyperlink', VIDEO, 'External'],
      ['file', 'hyperlink', 'file:///C:\\Users\\T\\data.xlsx', 'External'],
    ]);
    return [main(w).match(/<a .*?<\/a>/g), w.lost];
  };
  const video = [[`<a href="${VIDEO}">the video</a>`], []];
  assert.deepEqual(page(p(run('Watch ') + `<w:hyperlink r:id="video">${run('the video')}</w:hyperlink>`)), video);
  assert.deepEqual(page(p(run('Watch ') + begin(`"${VIDEO}"`) + run('the video') + end + run(' first.'))), video);
  assert.deepEqual(
    page(p(run('Watch ') + `<w:fldSimple w:instr="HYPERLINK ${quoted(`"${VIDEO}"`)}">${run('the video')}</w:fldSimple>`)),
    video,
  );
  assert.deepEqual(page(p(begin(`"${VIDEO}" \\l "part2"`) + run('one')) + p(run('two') + end + run(' three'))), [
    [`<a href="${VIDEO}#part2">one</a>`, `<a href="${VIDEO}#part2">two</a>`],
    [],
  ]);
  const linked = image(1, 'Picture 1', 1, 1, 'A video about cells').replace(
    /(<wp:docPr [^>]*)\/>/,
    `$1><a:hlinkClick ${A} r:id="video"/></wp:docPr>`,
  );
  const [[picture], lost] = page(p(linked) + p(run('Look'))) as [string[], string[]];
  assert.match(
    picture,
    /^<a href="https:\/\/example\.org\/watch\?v=1"><img src="[^"]+" alt="A video about cells" width="96"><\/a>$/,
  );
  assert.deepEqual(
    [lost, heard(read(p(linked) + p(run('Look')), [['video', 'hyperlink', VIDEO, 'External']]))[0]],
    [[], 'link graphic, A video about cells'],
  );
  assert.deepEqual(page(p(`<w:hyperlink r:id="file">${run('the data')}</w:hyperlink>`)), [null, ['link to data.xlsx']]);
  assert.deepEqual(page(p(begin('"javascript:alert(1)"') + run('the data') + end)), [null, ['link to javascript:alert(1)']]);
  assert.deepEqual(page(p(`<w:hyperlink w:anchor="_Ref1">${run('see page 2')}</w:hyperlink>`)), [
    null,
    ['link to another place in this file'],
  ]);
  assert.deepEqual(
    review(read(p(`<w:hyperlink w:anchor="_Ref1">${run('see page 2')}</w:hyperlink>`))).file.map(({ why }) => why),
    ['The words are there, but this link is not: "link to another place in this file".'],
  );
  assert.deepEqual(page(p(`<w:hyperlink w:anchor="_Toc1">${run('Part A')}</w:hyperlink>`)), [null, []]); // the lines of a table of contents
});

test('a drawing made of shapes is a picture, a line across the page is nothing, and an empty text box is room to write', () => {
  const label = (text: string) => wsp(words(p(run(text))));
  const triangle = (about?: string) =>
    read(
      p(
        run('Look here.') +
          drawing(`<wpg:wgp xmlns:wpg="wpg">${wsp('', 'rtTriangle')}${label('3 cm')}${label('x')}</wpg:wgp>`, about),
      ),
    );
  assert.deepEqual(heard(triangle('name="Group 2" descr="A right triangle."')), [
    'Look here. Picture: A right triangle.',
    '3 cm',
    'x',
  ]);
  assert.ok(codes(triangle())[0].includes('picture-no-description'));
  assert.deepEqual(heard(read(p(run('Look here.') + drawing(label('3 cm'))))), ['Look here.', '3 cm']); // a text box is only its words

  const old =
    '<w:r><w:pict><v:rect style="width:0;height:1.5pt" o:hralign="center" o:hrstd="t" o:hr="t" fillcolor="#a0a0a0" stroked="f"/></w:pict></w:r>';
  for (const rule of [old, drawing(wsp('', 'line'))])
    assert.deepEqual(heard(read(p(run('Part 1')) + p(rule) + p(run('Part 2')))), ['Part 1', 'Part 2']);
  const spot = (shape: string) => codes(read(p(run('Name')) + p(drawing(shape)) + p(run('Look'))))[1];
  assert.deepEqual(spot(wsp('', 'line').replace('5486400', '1828800')), ['picture-no-description']); // a short one may be a line to write on
  assert.deepEqual(spot(wsp(`<a:ln ${A}><a:tailEnd type="triangle"/></a:ln>`, 'line')), ['picture-no-description']);

  for (const box of [
    drawing(wsp(words(p('')))),
    '<w:r><w:pict><v:shape type="#_x0000_t202"><v:textbox><w:txbxContent><w:p/></w:txbxContent></v:textbox></v:shape></w:pict></w:r>',
  ]) {
    const w = read(p(run('1. Show your work in the box.')) + p(box));
    assert.deepEqual([names(w), codes(w).flat()], [['Answer to 1. Show your work in the box.'], []]);
  }
  // Switched off with the eye in Word's Selection Pane: one shape of a group.
  const eye = '<wps:cNvPr id="3" name="Box 3" hidden="1"/>';
  const key = read(
    p(
      run('Look here.') +
        drawing(`<wpg:wgp xmlns:wpg="wpg">${label('3 cm')}${wsp(words(p(run('x is 5 cm'))), 'rect', '', eye)}</wpg:wgp>`),
    ),
  );
  assert.deepEqual([heard(key), key.elsewhere], [['Look here.', '3 cm'], [['hidden text', 'x is 5 cm']]]);
});

test('numbers that go on across sections go on', () => {
  const level = (l: number, text: string, more = '') =>
    `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="${l ? 'decimal' : 'upperLetter'}"/>${more}<w:lvlText w:val="${text}"/></w:lvl>`;
  const numbers = (restart: string) => {
    const item = (l: number, text: string) => p(run(text), `<w:numPr><w:ilvl w:val="${l}"/><w:numId w:val="7"/></w:numPr>`);
    const w = read(
      [item(0, 'Rocks'), item(1, 'What is lava?'), item(1, 'What is sand?'), item(0, 'Water'), item(1, 'What is rain?')].join(''),
      [],
      {
        'word/numbering.xml': `<w:numbering ${W}><w:abstractNum w:abstractNumId="7">${level(0, 'Section %1')}${level(1, '%2.', restart)}</w:abstractNum><w:num w:numId="7"><w:abstractNumId w:val="7"/></w:num></w:numbering>`,
      },
    );
    return w.blocks.map((b) => b.kind !== 'table' && b.list?.text);
  };
  assert.deepEqual(numbers('<w:lvlRestart w:val="0"/>'), ['Section A', '1.', '2.', 'Section B', '3.']);
  assert.deepEqual(numbers(''), ['Section A', '1.', '2.', 'Section B', '1.']);
});

test('the last label of a form, or one alone on its line, has room after it', () => {
  const w = read(p(run('Name: ________ Date: ________ Period:')) + p(run('Teacher:')) + p(run('1. What is a noun?')));
  assert.deepEqual(names(w), ['Name', 'Date', 'Period', 'Teacher', 'Answer to 1. What is a noun?']);
  assert.equal(heard(w)[1], 'Teacher: Teacher, edit');
  assert.deepEqual(names(read(p(run('Name:\t\t\tDate:')))), ['Name', 'Date']);
  const none = (body: string) => assert.deepEqual(names(read(body)), []);
  none(p(run('You will need:')) + p(run('a lamp')));
  none(p(run('Date: May 5')));
  assert.equal(names(read(p(run('Name:')) + p(run('________')))).length, 1); // the line under it is the room
  assert.equal(names(read(`<w:tbl><w:tr>${cell(p(run('Name:')))}${cell(p(''))}</w:tr></w:tbl>`)).length, 1); // so is the next cell
});

test('a line with thousands of tabs is read as quickly as its length allows', () => {
  const { user } = process.cpuUsage();
  read(p('<w:r><w:t>a</w:t><w:tab/></w:r>'.replace(/<w:t>.*\/>/, (piece) => piece.repeat(8000))));
  const time = (process.cpuUsage().user - user) / 1000;
  assert.ok(time < 4000, `${time} ms`);
});

test('a fix elsewhere in the file leaves all of this as it was, and only the drawing that is described changes', () => {
  const body =
    p(run('1. What is 5 + 7?')) +
    p(run('TWELVE', ink('FFFFFF')) + run('Cu', marker('black')) + run(' or ____')) +
    p(`${run('Half is ')}<w:fldSimple w:instr="EQ \\f(1,2)"/>`) +
    p(drawing(`<wpg:wgp xmlns:wpg="wpg">${wsp('', 'rtTriangle')}${wsp(words(p(run('3 cm'))))}</wpg:wgp>`)) +
    p(drawing(wsp(words(p('')))));
  const bytes = makeDocx(body);
  const copy = writeDocx(
    bytes,
    [
      { path: [0], fix: { kind: 'reword', part: 0, text: '1. What is 6 + 7?' } },
      { path: [3], fix: { kind: 'describe', part: 0, text: 'A right triangle.' } },
    ],
    DOMParser,
  );
  assert.deepEqual(copy.left, []);
  const [was, now] = [bytes, copy.bytes].map((file) => strFromU8(unzipSync(file)['word/document.xml']));
  assert.equal(now, was.replace('5 + 7', '6 + 7').replace('name="Group 2"/>', 'name="Group 2" descr="A right triangle."/>'));
  const again = readDocx(copy.bytes, DOMParser);
  assert.deepEqual([again.elsewhere, heard(again)[3]], [read(body).elsewhere, 'Picture: A right triangle.']);
});
