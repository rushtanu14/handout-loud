// The fixes in a copy of the Word file. That the copy reads as the fixed worksheet is proved for random ones in
// properties.test.ts.
// Here is what the reader does not see: the order of things, the look of the words, and what has to stay.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { startSpeech } from './listen.ts';
import { image, M, makeDocx, p, run, style } from './sample.ts';
import type { Fix, Path } from './types.ts';
import { writeDocx } from './write-docx.ts';

type Step = [path: number | Path, fix: Fix | null];
const { r, math } = M;
const write = (bytes: Uint8Array<ArrayBuffer>, ...steps: Step[]) =>
  writeDocx(
    bytes,
    steps.map(([path, fix]) => ({ path: [path].flat(), fix })),
    DOMParser,
  );
const partOf = (bytes: Uint8Array, name: string) => strFromU8(unzipSync(bytes)[name]);
const bodyOf = (bytes: Uint8Array) => partOf(bytes, 'word/document.xml').replace(/^[^]*?<w:body>|<w:sectPr>[^]*$/g, '');
/** The body after the fixes, with every line of it written. */
const fixed = (body: string, ...steps: Step[]) => {
  const { bytes, left } = write(makeDocx(body), ...steps);
  assert.deepEqual(left, []);
  return bodyOf(bytes);
};
const heading = (level: number): Fix => ({ kind: 'heading', level });
const reword = (text: string, part = 0): Fix => ({ kind: 'reword', part, text });
const equation = (part = 0, mathml = '<mi>v</mi><mo>=</mo><mfrac><mi>d</mi><mi>t</mi></mfrac>'): Fix => ({
  kind: 'equation',
  part,
  mathml,
});
const describe = (text: string, part = 0): Fix => ({ kind: 'describe', part, text });
const decorative = (part = 0): Fix => ({ kind: 'decorative', part });
const LOOK = p(run('Look at this.')); // a file with only pictures is not a worksheet
const BOLD = '<w:b/>';

const LOOKS =
  '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
  '<w:style w:type="paragraph" w:default="1" w:styleId="a"><w:name w:val="Normal"/></w:style>' +
  '<w:style w:type="paragraph" w:styleId="b1"><w:name w:val="heading 1"/><w:basedOn w:val="a"/><w:pPr><w:keepNext/><w:numPr><w:numId w:val="1"/></w:numPr><w:spacing w:before="240" w:after="0"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:rFonts w:ascii="Cambria"/><w:b/><w:color w:val="2F5496"/><w:sz w:val="32"/></w:rPr></w:style>' +
  '<w:style w:type="paragraph" w:styleId="big"><w:name w:val="Sheet title"/><w:basedOn w:val="a"/><w:pPr><w:spacing w:before="80"/><w:jc w:val="center"/></w:pPr><w:rPr><w:i/><w:sz w:val="40"/></w:rPr></w:style>' +
  '<w:style w:type="character" w:styleId="loud"><w:name w:val="Loud"/><w:rPr><w:sz w:val="60"/></w:rPr></w:style></w:styles>';

test('a heading is a Word heading that looks the way the line did', () => {
  // Heading 2 of the sample is bold and 14 points, and this line was neither.
  assert.equal(
    fixed(p(run('Part B'), '<w:jc w:val="center"/><w:outlineLvl w:val="4"/>'), [0, heading(2)]),
    p(
      run('Part B', '<w:b w:val="0"/><w:sz w:val="22"/>'),
      '<w:pStyle w:val="Heading2"/><w:jc w:val="center"/><w:rPr><w:b w:val="0"/><w:sz w:val="22"/></w:rPr>',
    ),
  );
  // Whatever the old style and the defaults gave is set by hand: from the line, from the words, and from both kinds of style.
  const { bytes, left } = write(
    makeDocx(p(run('One ') + run('two', '<w:rStyle w:val="loud"/><w:u w:val="single"/>') + math(r('x')), style('big')), [], {
      'word/styles.xml': LOOKS,
    }),
    [0, heading(1)],
  );
  assert.deepEqual(left, []);
  const look = (size: number, more = '') =>
    `<w:rFonts w:ascii="Calibri"/><w:b w:val="0"/><w:i/><w:color w:val="auto"/><w:sz w:val="${size}"/>${more}`;
  assert.equal(
    bodyOf(bytes),
    `<w:p><w:pPr><w:pStyle w:val="b1"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="0"/></w:numPr><w:spacing w:after="160" w:before="80"/><w:jc w:val="center"/><w:rPr>${look(40)}</w:rPr></w:pPr>` +
      run('One ', look(40)) +
      run('two', `<w:rStyle w:val="loud"/>${look(60, '<w:u w:val="single"/>')}`) +
      '<m:oMath><m:r><w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/><w:b w:val="0"/><w:color w:val="auto"/><w:sz w:val="40"/></w:rPr><m:t xml:space="preserve">x</m:t></m:r></m:oMath></w:p>',
  );
  assert.equal(partOf(bytes, 'word/styles.xml'), LOOKS); // a style that is there is used as it is
});

test('nothing of a heading style moves a line or changes its font', () => {
  const styles = (heading: [line: string, words: string], sheet: [line: string, words: string] = ['', '']) =>
    `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cstheme="minorBidi"/></w:rPr></w:rPrDefault></w:docDefaults>${[
      ['a" w:default="1', 'Normal', sheet],
      ['b1', 'heading 1', heading],
    ]
      .map(
        ([id, name, [line, words]]) =>
          `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:pPr>${line}</w:pPr><w:rPr>${words}</w:rPr></w:style>`,
      )
      .join('')}</w:styles>`;
  const after = (sheet: string, line = '', words = '') => {
    const { bytes, left } = write(makeDocx(p(run('Unit 4', words), line) + LOOK, [], { 'word/styles.xml': sheet }), [
      0,
      heading(1),
    ]);
    assert.deepEqual(left, []);
    const [, now, own, look] =
      /^<w:p><w:pPr><w:pStyle w:val="b1"\/>(.*?)(?:<w:rPr>(.*?)<\/w:rPr>)?<\/w:pPr><w:r>(?:<w:rPr>(.*?)<\/w:rPr>)?/.exec(
        bodyOf(bytes),
      )!;
    if (!words) assert.equal(own, look); // the end of the line, which has none of its own, looks like its words
    return [now, look];
  };
  const NO_SHADE = '<w:shd w:val="clear" w:color="auto" w:fill="auto"/>';
  assert.deepEqual(
    after(
      styles([
        '<w:pageBreakBefore/><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9000"/></w:tabs>',
        '<w:highlight w:val="yellow"/><w:bdr w:val="single"/><w:shd w:val="clear" w:fill="1F3864"/>',
      ]),
    ),
    [
      '<w:pageBreakBefore w:val="0"/><w:tabs><w:tab w:val="clear" w:leader="dot" w:pos="9000"/></w:tabs>',
      `<w:highlight w:val="none"/><w:bdr w:val="nil"/>${NO_SHADE}`,
    ],
  );
  // A yellow line in the old style would count as one the teacher marked by hand, so it is not set. A gray one is.
  assert.deepEqual(after(styles(['', ''], ['', '<w:highlight w:val="yellow"/><w:shd w:val="clear" w:fill="D9D9D9"/>'])), [
    '',
    '<w:shd w:val="clear" w:fill="D9D9D9"/>',
  ]);
  // The first line goes in or out, never both: Word would only look at the second.
  const out = styles(['<w:ind w:left="432" w:hanging="432"/>', '']);
  assert.deepEqual(after(out, '<w:ind w:firstLine="1440"/>')[0], '<w:ind w:firstLine="1440" w:left="0"/>');
  assert.deepEqual(after(out)[0], '<w:ind w:left="0" w:firstLine="0"/>');
  assert.deepEqual(
    after(styles(['<w:ind w:hanging="432"/>', ''], ['<w:ind w:firstLine="720"/>', '']))[0],
    '<w:ind w:firstLine="720"/>',
  );
  // Every kind of font by itself, by its name or by its name in the theme.
  const serif = styles(['', '<w:rFonts w:asciiTheme="majorHAnsi" w:hAnsi="Cambria" w:eastAsia="Cambria" w:cs="Cambria"/>']);
  assert.deepEqual(
    after(serif)[1],
    '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cstheme="minorBidi" w:eastAsia="Times New Roman"/>',
  );
  assert.deepEqual(
    after(serif, '', '<w:rFonts w:cs="Arial" w:asciiTheme="minorHAnsi"/>')[1],
    '<w:rFonts w:cs="Arial" w:asciiTheme="minorHAnsi" w:hAnsi="Arial" w:eastAsia="Times New Roman"/>',
  );
});

test('a heading style that the file does not have is added once, without a look of its own', () => {
  const bytes = makeDocx(p(run('Part A', BOLD)) + p(run('Part B', BOLD)) + LOOK);
  const copy = write(bytes, [0, heading(4)], [1, heading(4)]).bytes;
  assert.equal(bodyOf(copy), p(run('Part A', BOLD), style('Heading4')) + p(run('Part B', BOLD), style('Heading4')) + LOOK);
  assert.equal(
    partOf(copy, 'word/styles.xml'),
    partOf(bytes, 'word/styles.xml').replace(
      '</w:styles>',
      '<w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="heading 4"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:unhideWhenUsed/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:outlineLvl w:val="3"/></w:pPr></w:style></w:styles>',
    ),
  );
  // The name of the style counts in Word, and its id can already be in use for something else.
  const taken = partOf(bytes, 'word/styles.xml').replaceAll('Heading1', 'Heading4').replaceAll('heading 1', 'Quote');
  assert.match(
    bodyOf(write(makeDocx(p(run('Part A')), [], { 'word/styles.xml': taken }), [0, heading(4)]).bytes),
    /<w:pStyle w:val="Heading4a"\/>/,
  );
});

test('a file without styles gets them, and Word is told where they are', () => {
  const file = unzipSync(makeDocx(p(run('Part A', BOLD))));
  delete file['word/styles.xml'];
  delete file['word/_rels/document.xml.rels'];
  file['[Content_Types].xml'] = strToU8(
    strFromU8(file['[Content_Types].xml']).replace(/<Override PartName="\/word\/styles.xml"[^>]*>/, ''),
  );
  const { bytes, left } = write(zipSync(file), [0, heading(1)]);
  assert.deepEqual(left, []);
  assert.equal(bodyOf(bytes), p(run('Part A', BOLD), style('Heading1')));
  assert.match(
    partOf(bytes, 'word/styles.xml'),
    /^<\?xml [^>]*>\n<w:styles xmlns:w="[^"]*"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"\/><w:qFormat\/><\/w:style><w:style w:type="paragraph" w:styleId="Heading1">/,
  );
  assert.match(
    partOf(bytes, 'word/_rels/document.xml.rels'),
    /<Relationships [^>]*><Relationship xmlns="[^"]*" Id="rIdStyles" Type="[^"]*\/styles" Target="styles.xml"\/><\/Relationships>$/,
  );
  assert.match(
    partOf(bytes, '[Content_Types].xml'),
    /<Override xmlns="[^"]*" PartName="\/word\/styles.xml" ContentType="[^"]*styles\+xml"\/><\/Types>$/,
  );
});

const EXT =
  '<a:ext uri="{C183D7F6-B498-43B3-948B-1728B52AA6E4}"><adec:decorative xmlns:adec="http://schemas.microsoft.com/office/drawing/2017/decorative" val="1"/></a:ext>';
const MARK = `<a:extLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${EXT}</a:extLst>`;
test('a description is the alternative text, and a decoration is marked the way Word marks it', () => {
  const picture = p(image(1, 'Graph', 4, 3)) + LOOK;
  const about = (inner: string) => picture.replace('<wp:docPr id="1" name="Graph"/>', inner);
  const described = about('<wp:docPr id="1" name="Graph" descr="A &#34;line&#34; &#60;up&#62; &#38; &#39;on&#39;"/>');
  assert.equal(fixed(picture, [0, describe(` A "line" <up> & 'on' `)]), described);
  assert.equal(fixed(described, [0, describe('A curve')]), about('<wp:docPr id="1" name="Graph" descr="A curve"/>'));
  const marked = about(`<wp:docPr id="1" name="Graph" descr="">${MARK}</wp:docPr>`);
  assert.equal(fixed(described, [0, decorative()]), marked);
  assert.equal(
    fixed(marked, [0, describe('A curve')]),
    about(`<wp:docPr id="1" name="Graph" descr="A curve">${MARK.replace('val="1"', 'val="0"')}</wp:docPr>`),
  );
  // A link and other extensions of the picture stay, and there is one list of extensions.
  const linked = (list: string) =>
    about(
      `<wp:docPr id="1" name="Graph"${list.includes(EXT) ? ' descr=""' : ''}><a:hlinkClick xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" r:id="x"/><a:extLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${list}</a:extLst></wp:docPr>`,
    );
  assert.equal(fixed(linked('<a:ext uri="{1}"/>'), [0, decorative()]), linked(`<a:ext uri="{1}"/>${EXT}`));
});

test('each picture in a group and a picture from an old Word gets its own description', () => {
  const pic = (n: number, more = '/>') =>
    `<pic:pic xmlns:pic="p"><pic:cNvPr id="${n}" name="P${n}"${more}<a:blip xmlns:a="a" r:embed="rIdImg${n}"/></pic:pic>`;
  const group = (one: string, two: string) =>
    p(`<w:r><w:drawing><wp:docPr id="9" name="Group"/>${one}${two}</w:drawing></w:r>`) + LOOK;
  assert.equal(
    fixed(group(pic(1), pic(2)), [0, describe('A leaf', 1)], [0, decorative(0)]),
    group(pic(1, ` descr="">${MARK}</pic:cNvPr>`), pic(2, ' descr="A leaf"/>')),
  );
  const old = (alt: string) =>
    p(`<w:r><w:pict><v:shape id="_x0000_i1" style="width:60pt"${alt}><v:imagedata r:id="rIdImg1"/></v:shape></w:pict></w:r>`) +
    LOOK;
  assert.equal(fixed(old(''), [0, describe('A leaf')]), old(' alt="A leaf"'));
  assert.deepEqual(write(makeDocx(old('')), [0, decorative()]).left, [[0]]); // old Word had no way to say it
});

test('new words take the place and the look of the old ones, and all that stands between them stays', () => {
  const RED = '<w:rFonts w:ascii="Arial"/><w:sz w:val="28"/>';
  const [open, close] = [
    '<w:bookmarkStart w:id="1" w:name="q1"/><w:commentRangeStart w:id="2"/>',
    '<w:commentRangeEnd w:id="2"/><w:r><w:commentReference w:id="2"/></w:r><w:bookmarkEnd w:id="1"/>',
  ];
  const gone = '<w:del w:id="3" w:author="T"><w:r><w:delText>old</w:delText></w:r></w:del>';
  const text = (s: string) => `<w:t xml:space="preserve">${s}</w:t>`;
  assert.equal(
    fixed(p(`${run('Use the ', RED)}${open}${run('red', BOLD + RED)}${close}${run(' line', RED)}${gone}${run('.', RED)}`), [
      0,
      reword('Use the steep line: ____.'),
    ]),
    p(`${run('Use the ', RED)}${open}${run('steep', BOLD + RED)}${close}${run(' line: ____', RED)}${gone}${run('.', RED)}`),
  );
  // Words in a link stay in it, and a tab and a new line are what Word makes of them.
  const link = (inner: string) => `<w:hyperlink r:id="k">${inner}</w:hyperlink>`;
  const { bytes, left } = write(
    makeDocx(p(run('See ') + link(run('the red page', '<w:u w:val="single"/>'))), [
      ['k', 'hyperlink', 'https://example.org/', 'External'],
    ]),
    [0, reword('page 4', 1)],
    [0, reword('Go\tto\n', 0)],
  );
  assert.deepEqual(
    [left, bodyOf(bytes)],
    [
      [],
      p(
        `<w:r>${text('Go')}<w:tab/>${text('to')}<w:br/></w:r>${link(`<w:r><w:rPr><w:u w:val="single"/></w:rPr>${text('page 4')}</w:r>`)}`,
      ),
    ],
  );
  // What nobody else in the line has is taken off, also when it comes from a style. A sign that XML cannot hold is left out.
  assert.equal(
    fixed(p(run('All bold', BOLD) + run(' and red', `${BOLD}<w:i/><w:color w:val="C00000"/>`)), [0, reword('New\u0001 & old')]),
    p(run('New & old', BOLD).replace('&amp;', '&#38;')),
  );
  assert.equal(
    fixed(p(run('A') + run('B', '<w:rStyle w:val="x"/>'), style('Heading1')), [0, reword('C')]),
    p(`<w:r>${text('C')}</w:r>`, style('Heading1')),
  );
  // The title of a part is known by its letter, and "(1) oxygen" by its number, so without it the copy reads as another kind of
  // line.
  const [essay, gas] = ['1. Why is the sky blue?', '3. Which gas is it?'].map((line) => p(run(line)));
  assert.equal(fixed(p(run('B. Essay')) + essay, [0, reword('Essay')]), p(run('Essay')) + essay);
  assert.equal(
    fixed(gas + p(run('(1) oxygen')) + p(run('(2) helium')), [1, reword('oxygen')]),
    gas + p(run('oxygen')) + p(run('(2) helium')),
  );
});

test('only the words that differ are written, and everything between the others stays where it was', () => {
  const BIG = '<w:rFonts w:ascii="Arial Black"/><w:b/><w:sz w:val="28"/>';
  const note = '<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="2"/></w:r>';
  const [SMALL, CROSSED, UNCROSSED] = ['<w:sz w:val="16"/>', '<w:strike/>', '<w:strike w:val="0"/><w:dstrike w:val="0"/>'];
  const line = (find: string, speed: string, of: string, marks: string) =>
    p(
      `${run('3. ', BIG)}${run(find)}<w:commentRangeStart w:id="2"/>${speed && run(speed, '<w:u w:val="single"/>')}<w:commentRangeEnd w:id="2"/>${note}${run(of)}${run('ANSWER 5', '<w:vanish/>')}${marks}`,
    );
  const [FIND, OF, MARKS] = ['Use the red line to find the ', ' of the red cart. ', run('(2 marks)', CROSSED + SMALL)];
  const after = (words: string, part = 0) => fixed(line(FIND, 'speed', OF, MARKS), [0, reword(words, part)]);
  assert.equal(
    after('3. Use the steep line to find the speeds of the last cart. (2 marks)'),
    line('Use the steep line to find the ', 'speeds', ' of the last cart. ', MARKS),
  );
  // New words are not crossed out. Only the fix for that spot takes the line off the others, and it takes nothing else.
  assert.equal(
    after('3. Use the red line to find the top speed of the red cart. (3 marks)'),
    line(
      `${FIND}top `,
      'speed',
      OF,
      `${run('(', CROSSED + SMALL)}${run('3', UNCROSSED + SMALL)}${run(' marks)', CROSSED + SMALL)}`,
    ),
  );
  assert.equal(
    after('3. Use the red line to find the of the red cart. (2 marks', 4),
    line(FIND, '', 'of the red cart. ', run('(2 marks', UNCROSSED + SMALL)),
  );
  // Next to words that Word fills in by itself, new ones go into the words of the teacher.
  const see = (front: string, back: string) =>
    p(`${run(front)}<w:fldSimple w:instr=" REF q1 ">${run('Figure 1 on page 2')}</w:fldSimple>${run(back)}`);
  assert.equal(fixed(see('See ', '.'), [0, reword('See also Figure 1 on page 2 first.')]), see('See also ', ' first.'));
});

test('the right one of two columns goes under the left one, line by line, and nothing is lost', () => {
  const TAB = '<w:r><w:tab/></w:r>';
  const line = (left: string, right: string) => p(run(left) + TAB + run(right, BOLD));
  const body = line('1. newton', 'A. unit of mass') + line('2. kilogram', 'B. unit of force') + p(run('3. Why?'));
  assert.equal(
    fixed(body, [0, { kind: 'columns' }]),
    p(run('1. newton')) +
      p(
        run('2. kilogram').replace('</w:r>', `<w:br/>${/<w:t.*<\/w:t>/.exec(run('A. unit of mass'))![0]}<w:br/></w:r>`) +
          run('B. unit of force', BOLD),
      ) +
      p(run('3. Why?')),
  );
  // Also when another fix of the second line came first, and in a frame around the whole exercise.
  assert.match(
    fixed(body, [1, reword('2. gram\tB. unit of force')], [0, { kind: 'columns' }]),
    /2\. gram.*A\. unit of mass.*B\. unit of force/,
  );
  assert.match(
    fixed(`<w:tbl><w:tr><w:tc>${body}</w:tc></w:tr></w:tbl>${LOOK}`, [[0, 0, 0, 0], { kind: 'columns' }]),
    /2\. kilogram.*A\. unit of mass.*B\. unit of force/,
  );
});

test('white words in a box or a shaded cell stay white, and no other words turn white', () => {
  const WHITE = '<w:color w:val="FFFFFF"/>';
  const line = (question: string, answer: string) =>
    p(`${run('3. ', BOLD)}${run(question)}${run(answer, WHITE)}${run(' (2 marks)', '<w:i/>')}`);
  const box = (inner: string) =>
    p(
      `${run('Main')}<w:r><w:drawing><wps:wsp><wps:spPr><a:solidFill xmlns:a="a"><a:srgbClr val="1F3864"/></a:solidFill></wps:spPr><wps:txbx><w:txbxContent>${inner}</w:txbxContent></wps:txbx></wps:wsp></w:drawing></w:r>`,
    );
  const cell = (inner: string) =>
    `<w:tbl><w:tr><w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="D9D9D9"/></w:tcPr>${inner}</w:tc></w:tr></w:tbl>`;
  for (const [around, path] of [
    [box, [1]],
    [cell, [0, 0, 0, 0]],
  ] as const) {
    const after = (question: string, answer: string) =>
      fixed(around(line('Is the red line steep? ', 'It climbs 5 m every second.')), [
        [...path],
        reword(`3. ${question}${answer} (2 marks)`),
      ]);
    for (const [question, answer] of [
      ['Is the first line steep? ', 'It climbs 5 m every second.'],
      ['Is the red line steep? ', 'It climbs 6 m every second.'],
      ['Is the red line steep? Explain. ', 'It climbs 5 m every second.'],
    ])
      assert.equal(after(question, answer), around(line(question, answer)));
  }
});

test('a typed equation is a real Word equation, in the line or on a line of its own', () => {
  const LOOKED = '<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr>';
  const sign = (t: string, look = LOOKED) => `<m:r>${look}<m:t xml:space="preserve">${t}</m:t></m:r>`;
  const V = (look = LOOKED) =>
    `<m:oMath>${sign('v=', look)}<m:f><m:fPr><m:ctrlPr>${look}</m:ctrlPr></m:fPr><m:num>${sign('d', look)}</m:num><m:den>${sign('t', look)}</m:den></m:f></m:oMath>`;
  const own = (side: string) => `<m:oMathPara><m:oMathParaPr><m:jc m:val="${side}"/></m:oMathParaPr>${V()}</m:oMathPara>`;
  const BIG = '<w:color w:val="C00000"/><w:sz w:val="28"/>';
  assert.equal(
    fixed(p(run('Use x^2 = 9 to find it.', BIG)), [0, equation()]),
    p(`${run('Use ', BIG)}${V(LOOKED.replace('</w:rPr>', `${BIG}</w:rPr>`))}${run(' to find it.', BIG)}`),
  );
  assert.equal(fixed(p(run('v = d/t')) + LOOK, [0, equation()]), p(own('left')) + LOOK);
  assert.equal(
    fixed(p(image(2, 'Formula', 1, 1), '<w:jc w:val="center"/>') + LOOK, [0, equation()]),
    p(own('center'), '<w:jc w:val="center"/>') + LOOK,
  );
  const item = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>';
  assert.equal(fixed(p(image(2, 'Formula', 1, 1), item) + LOOK, [0, equation()]), p(V(), item) + LOOK);
  // A wide space keeps two equations apart, and an unseen one two letters that are not one word.
  assert.match(
    fixed(p(run('y = 2')) + LOOK, [
      0,
      equation(0, '<mi>x</mi><mo>=</mo><mi>a</mi><mi>b</mi><mspace width="1em"/><mi>y</mi><mo>=</mo><mn>2</mn>'),
    ]),
    /<m:t xml:space="preserve">x=a\u200Bb\u2003y=2<\/m:t>/,
  );
  // In the place of another one, with the group around it. The copy of a picture for older programs goes with the picture.
  assert.equal(fixed(p(`<m:oMathPara>${math(r('x'))}</m:oMathPara>`), [0, equation()]), p(`<m:oMathPara>${V()}</m:oMathPara>`));
  const both = image(2, 'Formula', 1, 1)
    .replace('<w:drawing>', '<mc:AlternateContent><mc:Choice Requires="wps"><w:drawing>')
    .replace('</w:drawing>', '</w:drawing></mc:Choice><mc:Fallback><w:pict/></mc:Fallback></mc:AlternateContent>');
  assert.equal(fixed(p(run('Use ') + both + run('.')), [0, equation(1)]), p(`${run('Use ')}${V()}${run('.')}`));
  // The shape a picture fills, the outline it is cut to and the frame of an old equation are the picture itself.
  const shaped =
    '<w:drawing><wp:docPr id="7" name="Formula"/><wps:wsp><a:custGeom xmlns:a="a"><a:rect/></a:custGeom><a:blip xmlns:a="a" r:embed="rIdImg1"/></wps:wsp></w:drawing>';
  const old =
    '<w:object><v:shapetype/><v:shape><v:imagedata r:id="rIdImg1"/></v:shape><o:OLEObject ProgID="Equation.3"/></w:object>';
  for (const picture of [shaped, old])
    assert.equal(fixed(p(`${run('Use ')}<w:r>${picture}</w:r>`), [0, equation(1)]), p(run('Use ') + V()));
  // Old Word equations and new words can change places in one line.
  assert.equal(
    fixed(p(math(r('x')) + run(' is x.')), [0, reword('So it is.', 1)], [0, equation(0)]),
    p(`${V()}${run('So it is.')}`),
  );
});

test('the equations of three problems on one line go in, and the room between the problems stays', () => {
  // Such a line is cut at its gaps when it is read. It still has to be found in the file, and to read the same with an equation
  // right before a gap.
  const raised = run('2', '<w:vertAlign w:val="superscript"/>');
  for (const gap of ['\t\t\t', '        ']) {
    const line = [1, 2, 3].map((n) => run(`${n}) x`) + raised + run(` = ${n * n}`)).join(run(gap));
    const steps = [3, 2, 1].map((n): Step => [
      1,
      {
        kind: 'equation',
        part: 4 * n - 4,
        from: 3,
        found: `x2 = ${n * n}`,
        mathml: `<msup><mi>x</mi><mn>2</mn></msup><mo>=</mo><mn>${n * n}</mn>`,
      },
    ]);
    const body = fixed(p(run('Solve each equation.')) + p(line), ...steps);
    assert.equal(body.split('<m:oMath>').length - 1, 3);
    assert.equal(
      body.replaceAll('<w:tab/>', '\t').replace(/<[^>]*>/g, ''),
      `Solve each equation.1) x2=1${gap}2) x2=4${gap}3) x2=9`,
    );
  }
});

test('naming the columns marks every row down to the names, and only those', () => {
  const row = (text: string, pr = '') =>
    `<w:tr>${pr && `<w:trPr>${pr}</w:trPr>`}<w:tc>${p(run(text))}</w:tc><w:tc>${p(run(text))}</w:tc></w:tr>`;
  const table = (...rows: string[]) => `<w:tbl><w:tblPr/>${rows.join('')}</w:tbl>`;
  const H = '<w:tblHeader/>';
  assert.equal(fixed(table(row('Metal'), row('Iron')), [0, { kind: 'header-row' }]), table(row('Metal', H), row('Iron')));
  assert.equal(
    fixed(
      table(
        row('Results', '<w:cantSplit/><w:trHeight w:val="300"/><w:jc w:val="center"/>'),
        row('Hidden', '<w:hidden/>'),
        row('Metal', '<w:tblHeader w:val="0"/>'),
        row('Iron', H),
        row('Zinc', H),
        row('Lead'),
      ),
      [0, { kind: 'header-row', row: 1 }],
    ),
    table(
      row('Results', `<w:cantSplit/><w:trHeight w:val="300"/>${H}<w:jc w:val="center"/>`),
      row('Hidden', `${H}<w:hidden/>`),
      row('Metal', H),
      row('Iron'),
      row('Zinc'),
      row('Lead'),
    ),
  );
  // A fix inside a cell, next to one on the table around it.
  assert.equal(
    fixed(table(row('Metal'), row('Iron')), [[0, 1, 1, 0], reword('Steel')], [0, { kind: 'header-row' }]),
    table(row('Metal', H), row('Iron').replace(/Iron(?!.*Iron)/, 'Steel')),
  );
});

test('words in a text box are written there and in its copy for older programs', () => {
  const box = (text: string) => `<w:txbxContent>${p(run(text))}</w:txbxContent>`;
  const line = (text: string) =>
    p(
      `${run('Main')}<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wps:txbx>${box(text)}</wps:txbx></w:drawing></mc:Choice><mc:Fallback><w:pict><v:shape><v:textbox>${box(text)}</v:textbox></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r>`,
    );
  assert.equal(
    fixed(line('Use the red line'), [1, reword('Use the steep line')], [0, reword('Next')]),
    line('Use the steep line').replace('Main', 'Next'),
  );
});

test('what has no safe place is left alone and named, and the other lines are still written', () => {
  const box = (pr: string, look = '') =>
    `<w:sdt><w:sdtPr>${pr}</w:sdtPr><w:sdtContent>${run('red', look)}</w:sdtContent></w:sdt>`;
  const char = (type: string) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;
  const field = `${char('begin')}<w:r><w:instrText> REF q1 </w:instrText></w:r>${char('separate')}${run('red')}${char('end')}`;
  const NEW = reword('Use the steep line');
  const shape = `<w:r><w:drawing><wp:docPr id="7" name="Box"/><a:blip xmlns:a="a" r:embed="rIdImg1"/><wps:txbx><w:txbxContent>${p(run('Hint'))}</w:txbxContent></wps:txbx></w:drawing></w:r>`;
  const photo = '<pic:pic xmlns:pic="pic"><a:blip xmlns:a="a" r:embed="rIdImg1"/></pic:pic>';
  const group = (other: string) =>
    `<w:r><w:drawing><wp:docPr id="7" name="Group"/><wpg:wgp xmlns:wpg="wpg">${photo}${other}</wpg:wgp></w:drawing></w:r>`;
  const old = (other: string) => `<w:r><w:pict><v:shape><v:imagedata r:id="rIdImg1"/></v:shape>${other}</w:pict></w:r>`;
  const ODD: [name: string, line: string, fix: Fix][] = [
    ['words that Word works out', field, NEW],
    ['the same in short', `<w:fldSimple w:instr=" REF q1 ">${run('red')}</w:fldSimple>`, NEW],
    ['a box that takes its words from somewhere else', box('<w:dataBinding w:xpath="/a"/><w:text/>'), NEW],
    ['a list to pick from', box('<w:comboBox/>'), NEW],
    ['an equation in a box for words', box('<w:text/>', BOLD), equation(1)],
    ['the start of a page', '<w:r><w:br w:type="page"/></w:r>', NEW],
    ['half of the words in a symbol font', run('abc d', '<w:rFonts w:ascii="Symbol"/>'), reword('Use the αβχ π')], // drawn as αβχ δ
    ['a picture with a text box in it', shape, equation(1)],
    ['a picture with a circle drawn on it', group('<wps:wsp><wps:spPr/></wps:wsp>'), equation(1)],
    ['a picture with a chart next to it', group('<wpg:graphicFrame/>'), equation(1)],
    ['a picture with a line drawn on it by hand', group('<w:contentPart/>'), equation(1)],
    ['a picture with another one next to it', group(photo), equation(1)],
    ['an old picture with an arrow drawn on it', old('<v:line/>'), equation(1)],
    ['a Word equation that cannot be made', '', equation(0, '<mmultiscripts><mi>x</mi><mn>1</mn><mn>2</mn></mmultiscripts>')],
    ['an accent that is a number', '', equation(0, '<mover accent="true"><mi>A</mi><mo>730</mo></mover>')],
  ];
  for (const [name, odd, fix] of ODD) {
    const line = p(run('Use the ') + odd);
    const { bytes, left } = write(
      makeDocx(line + p(run('Part B', BOLD)) + LOOK),
      [0, fix],
      [0, heading(1)],
      [[line.includes('Hint') ? 2 : 1], heading(4)],
    );
    assert.deepEqual(left, [[0]], name);
    assert.equal(bodyOf(bytes), line + p(run('Part B', BOLD), style('Heading4')) + LOOK, name);
  }
});

test('a file in the strict format gets only addresses of that format', () => {
  const strict = (bytes: Uint8Array) =>
    zipSync(
      Object.fromEntries(
        Object.entries(unzipSync(bytes)).map(([name, part]) => [
          name,
          /\.(?:xml|rels)$/.test(name)
            ? strToU8(
                strFromU8(part).replace(
                  /http:\/\/schemas\.openxmlformats\.org\/(?!package)(\w+)\/2006/g,
                  'http://purl.oclc.org/ooxml/$1',
                ),
              )
            : part,
        ]),
      ),
    );
  const file = unzipSync(strict(makeDocx(p(run('Part A', BOLD)) + p(run('y = 2')) + p(image(1, 'Line', 4, 3)) + LOOK)));
  delete file['word/styles.xml'];
  file['word/_rels/document.xml.rels'] = strToU8(
    strFromU8(file['word/_rels/document.xml.rels']).replace(/<Relationship [^>]*styles[^>]*>/, ''),
  );
  const { bytes, left } = write(zipSync(file), [0, heading(1)], [1, equation()], [2, decorative()]);
  assert.deepEqual(left, []);
  for (const name of ['word/document.xml', 'word/styles.xml', 'word/_rels/document.xml.rels'])
    assert.doesNotMatch(partOf(bytes, name), /openxmlformats\.org\/(?!package)\w+\/2006/, name);
  assert.match(bodyOf(bytes), /<m:oMath>.*<a:extLst xmlns:a="http:\/\/purl\.oclc\.org\/ooxml\/drawingml\/main">/);
});

test('nothing to write gives the same file back, and writing the same fixes again changes nothing', () => {
  const bytes = makeDocx();
  for (const steps of [[], [[1, null]], [[6, { kind: 'answer-space', lines: 1 }]]] as Step[][])
    assert.equal(write(bytes, ...steps).bytes, bytes);
  const steps: Step[] = [
    [7, heading(2)],
    [8, describe('A line that goes up')],
    [14, { kind: 'header-row' }],
    [9, reword('Use the steep line.')],
  ];
  const once = write(bytes, ...steps).bytes;
  assert.notEqual(partOf(once, 'word/document.xml'), partOf(bytes, 'word/document.xml'));
  assert.deepEqual(unzipSync(write(once, ...steps).bytes), unzipSync(once));
});

test('the receipt counts the lines that say what was fixed and the parts that are the same, in the finished file', async () => {
  await startSpeech();
  const filledIn = p('<w:fldSimple w:instr="AUTHOR"><w:r><w:t>Use the blue line.</w:t></w:r></w:fldSimple>'); // Word writes these words, so they cannot be changed
  const bytes = makeDocx(
    p(run('Part B')) + p(run('Use the red line.')) + p(image(1, 'graph', 1, 1)) + filledIn + p(run('x^2 = 9')) + LOOK,
  );
  const parts = Object.keys(unzipSync(bytes)).length;
  const all: Step[] = [
    [0, heading(2)],
    [1, reword('Use the steep line.')],
    [2, describe('Two lines.')],
    [3, reword('Use the flat line.')],
    [
      4,
      equation(
        0,
        '<math xmlns="http://www.w3.org/1998/Math/MathML"><msup><mi>x</mi><mn>2</mn></msup><mo>=</mo><mn>9</mn></math>',
      ),
    ],
  ];
  const { left, proof } = write(bytes, ...all);
  assert.deepEqual(left, [[3]]);
  assert.deepEqual(proof, {
    lines: 6,
    right: 5,
    parts,
    same: parts - 1,
    changed: [
      { line: 1, was: 'Part B', now: 'heading level 2, Part B' },
      { line: 2, was: 'Use the red line.', now: 'Use the steep line.' },
      { line: 3, was: 'graphic', now: 'graphic, Two lines.' },
      { line: 5, was: 'x 2 equals 9', now: 'x squared equals 9' },
    ],
  });
  assert.deepEqual(write(bytes, [1, null]).proof, { lines: 6, right: 6, parts, same: parts, changed: [] });
  // A file without styles gets a part for them, and two others name it.
  const { ['word/styles.xml']: _, ...plain } = unzipSync(bytes);
  assert.deepEqual((({ parts, same }) => [parts, same])(write(zipSync(plain), [0, heading(2)]).proof), [parts, parts - 4]);
});

test('a file with other names, other quotes, comments and a byte order mark is cut in the right places', () => {
  const file = unzipSync(
    makeDocx(
      `<!-- <w:p> ' --><?x <w:p>?>${p('<w:r ><w:t>1 > 0 <![CDATA[<w:p>]]></w:t ></w:r >')}${p(run('Use x^2 = 9'))}${p(image(1, 'a > b', 1, 1))}`,
    ),
  );
  const xml = strFromU8(file['word/document.xml'])
    .replace(/ xmlns:m="[^"]*"/, '')
    .replace(/(<\/?)w:/g, '$1x:')
    .replace(/ w:/g, ' x:')
    .replace('xmlns:w=', 'xmlns:x=')
    .replace('name="a &gt; b"', "name='a > b' descr = 'old'");
  file['word/document.xml'] = strToU8(`\uFEFF${xml}`);
  const { bytes, left } = write(zipSync(file), [1, equation()], [0, heading(1)], [2, describe('new')]);
  assert.deepEqual(left, []);
  const after = strFromU8(unzipSync(bytes)['word/document.xml'], true); // as it is, byte for byte
  assert.ok(after.startsWith('\xEF\xBB\xBF<?xml'));
  assert.match(
    after,
    /<x:document [^>]* xmlns:w="http:\/\/schemas.openxmlformats.org\/wordprocessingml\/2006\/main" xmlns:m="[^"]*\/math">/,
  );
  assert.match(
    after,
    /<!-- <x:p> ' --><\?x <x:p>\?><x:p><w:pPr><w:pStyle w:val="Heading1"\/>.*?<\/w:pPr><x:r ><w:rPr>.*?<\/w:rPr><x:t>1 > 0 <!\[CDATA\[<x:p>\]\]><\/x:t ><\/x:r ><\/x:p>/,
  );
  assert.match(after, /<x:p><x:r><w:t xml:space="preserve">Use <\/w:t><\/x:r><m:oMath>/);
  assert.match(after, / name='a > b' descr="new"\/>/);
});
