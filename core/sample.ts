// Builds a one-page physics worksheet, with a math warm-up, as a real .docx, with the mistakes teachers actually make.
import { readFileSync, writeFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';

const x = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---- Word math, written the way Word 365 writes it (control properties, "1" for on)
const ctrl = '<m:ctrlPr><w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/><w:i/></w:rPr></m:ctrlPr>';
export const M = {
  r: (t: string, pr = ''): string =>
    `<m:r>${pr}<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr><m:t xml:space="preserve">${x(t)}</m:t></m:r>`,
  plain: (t: string) => M.r(t, '<m:rPr><m:sty m:val="p"/></m:rPr>'),
  text: (t: string) => M.r(t, '<m:rPr><m:nor/></m:rPr>'),
  frac: (a: string, b: string, type = '') =>
    `<m:f><m:fPr>${type && `<m:type m:val="${type}"/>`}${ctrl}</m:fPr><m:num>${a}</m:num><m:den>${b}</m:den></m:f>`,
  sup: (e: string, s: string) => `<m:sSup><m:sSupPr>${ctrl}</m:sSupPr><m:e>${e}</m:e><m:sup>${s}</m:sup></m:sSup>`,
  sub: (e: string, s: string) => `<m:sSub><m:sSubPr>${ctrl}</m:sSubPr><m:e>${e}</m:e><m:sub>${s}</m:sub></m:sSub>`,
  sqrt: (e: string) => `<m:rad><m:radPr><m:degHide m:val="1"/>${ctrl}</m:radPr><m:deg/><m:e>${e}</m:e></m:rad>`,
  root: (e: string, n: string) => `<m:rad><m:radPr>${ctrl}</m:radPr><m:deg>${n}</m:deg><m:e>${e}</m:e></m:rad>`,
  nary: (chr: string, lo: string, hi: string, e: string) =>
    `<m:nary><m:naryPr>${chr && `<m:chr m:val="${chr}"/>`}<m:limLoc m:val="undOvr"/>${ctrl}</m:naryPr><m:sub>${lo}</m:sub><m:sup>${hi}</m:sup><m:e>${e}</m:e></m:nary>`,
  paren: (open: string, close: string, ...e: string[]) =>
    `<m:d><m:dPr><m:begChr m:val="${open}"/><m:endChr m:val="${close}"/>${ctrl}</m:dPr>${e.map((i) => `<m:e>${i}</m:e>`).join('')}</m:d>`,
  matrix: (rows: string[][]) =>
    `<m:m><m:mPr>${ctrl}</m:mPr>${rows.map((r) => `<m:mr>${r.map((c) => `<m:e>${c}</m:e>`).join('')}</m:mr>`).join('')}</m:m>`,
  lines: (rows: string[]) => `<m:eqArr><m:eqArrPr>${ctrl}</m:eqArrPr>${rows.map((r) => `<m:e>${r}</m:e>`).join('')}</m:eqArr>`,
  func: (name: string, e: string) => `<m:func><m:funcPr>${ctrl}</m:funcPr><m:fName>${name}</m:fName><m:e>${e}</m:e></m:func>`,
  accent: (chr: string, e: string) => `<m:acc><m:accPr><m:chr m:val="${chr}"/>${ctrl}</m:accPr><m:e>${e}</m:e></m:acc>`,
  math: (...parts: string[]) => `<m:oMath>${parts.join('')}</m:oMath>`,
};
const { r, frac, sup, sqrt, math } = M;
const QUADRATIC = math(r('x='), frac(r('-b±') + sqrt(sup(r('b'), r('2')) + r('-4ac')), r('2a')));
const FRACTION = math(frac(sup(r('x'), r('2')) + r('+1'), r('2x')));

// ---- document pieces
export const run = (t: string, pr = '') =>
  `<w:r>${pr && `<w:rPr>${pr}</w:rPr>`}${t
    .split('\t')
    .map((s) => (s ? `<w:t xml:space="preserve">${x(s)}</w:t>` : ''))
    .join('<w:tab/>')}</w:r>`;
export const p = (content: string, pr = '') => `<w:p>${pr && `<w:pPr>${pr}</w:pPr>`}${content}</w:p>`;
export const style = (id: string) => `<w:pStyle w:val="${id}"/>`;
const item = (n = 0) => `${style('ListParagraph')}<w:numPr><w:ilvl w:val="${n}"/><w:numId w:val="1"/></w:numPr>`;
export const image = (id: number, name: string, wide: number, high: number, descr = '') =>
  `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${Math.round(wide * 914400)}" cy="${Math.round(high * 914400)}"/><wp:docPr id="${id}" name="${x(name)}"${descr ? ` descr="${x(descr)}"` : ''}/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${x(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${Math.round(wide * 914400)}" cy="${Math.round(high * 914400)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
const table = (rows: string[][]) =>
  `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>${rows[0].map(() => '<w:gridCol w:w="2400"/>').join('')}</w:tblGrid>${rows.map((c) => `<w:tr>${c.map((t) => `<w:tc><w:tcPr><w:tcW w:w="2400" w:type="dxa"/></w:tcPr>${p(run(t))}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;

const BOLD = '<w:b/>';
const BODY = [
  p(run('Motion Practice'), style('Heading1')),
  p(run('Name: ____________________  Date: __________')),
  p(run('Part A: Math warm-up'), style('Heading2')),
  p(run('Use the formula below to solve x'), item()).replace(
    '</w:p>',
    `${run('2', '<w:vertAlign w:val="superscript"/>')}${run(' - 5x + 6 = 0.')}</w:p>`,
  ),
  p(`<m:oMathPara>${QUADRATIC}</m:oMathPara>`),
  p(run('x = ________ or x = ________')),
  p(`${run('Find the value of ')}${FRACTION}${run(' when x = 3. Show your work.')}`, item()),
  p('').repeat(4),
  p(run('Part B: Reading a graph', BOLD)),
  p(image(1, 'Picture 1', 4, 3), '<w:jc w:val="right"/>'),
  p(run('Use the red line in the graph on the right to find the speed of the cart.'), item()),
  p(run('Speed: ') + run('\t\t', '<w:u w:val="single"/>') + run(' m/s')),
  p(run('This formula will help:')),
  p(image(2, 'Picture 2', 1.75, 0.6)),
  p(run('Copy your readings into the table.'), item()),
  table([
    ['Time (s)', 'Distance (m)'],
    ['0', '0'],
    ['1', ''],
    ['2', ''],
  ]),
  p(''),
].join('');

// ---- the package
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
type Rel = [id: string, type: string, target: string, mode?: string];
const rels = (list: Rel[]) =>
  `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, type, target, mode]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${x(target)}"${mode ? ` TargetMode="${mode}"` : ''}/>`).join('')}</Relationships>`;
const STYLES = `${XML}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${[1, 2, 3].map((n) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${36 - n * 4}"/></w:rPr></w:style>`).join('')}<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720"/></w:pPr></w:style><w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((e) => `<w:${e} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join('')}</w:tblBorders></w:tblPr></w:style></w:styles>`;
const NUMBERING = `${XML}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%2)"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="1440" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;

const picture = (name: string) => new Uint8Array(readFileSync(new URL(`sample-${name}.png`, import.meta.url)));

/** A .docx as bytes. Tests pass their own body, extra relationships and extra files. */
export function makeDocx(body = BODY, extraRels: Rel[] = [], extraFiles: Record<string, string | Uint8Array> = {}) {
  const document = `${XML}<w:document ${W} xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:r="${REL}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const files: Record<string, string | Uint8Array> = {
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>${[
      ['document', 'document.main'],
      ['styles', 'styles'],
      ['numbering', 'numbering'],
    ]
      .map(
        ([f, t]) =>
          `<Override PartName="/word/${f}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${t}+xml"/>`,
      )
      .join('')}</Types>`,
    '_rels/.rels': rels([['rId1', 'officeDocument', 'word/document.xml']]),
    'word/document.xml': document,
    'word/styles.xml': STYLES,
    'word/numbering.xml': NUMBERING,
    'word/_rels/document.xml.rels': rels([
      ['rId1', 'styles', 'styles.xml'],
      ['rId2', 'numbering', 'numbering.xml'],
      ['rIdImg1', 'image', 'media/image1.png'],
      ['rIdImg2', 'image', 'media/image2.png'],
      ...extraRels,
    ]),
    ...extraFiles,
  };
  const zip = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v]));
  return zipSync({ ...zip, 'word/media/image1.png': picture('graph'), 'word/media/image2.png': picture('formula') });
}

if (import.meta.main) {
  writeFileSync(new URL('../public/sample.docx', import.meta.url), makeDocx());
  console.log('wrote public/sample.docx');
}
