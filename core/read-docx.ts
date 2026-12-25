// .docx bytes -> a list of blocks. No network, no server. Pass xmldom's DOMParser in Node; browsers use their own.
import { strFromU8, unzipSync, type Unzipped, zipSync } from 'fflate';
import { alike, coloursOf, hueOf, isDark, marker } from './ink.ts';
import { attr, flat, HIDDEN, kid, kids, ommlToMathml, on, tag } from './omml.ts';
import { asks, asksFor, cutSums, FORM_WORDS, label, lacksLast, markAsked, markQuestions, markAbout } from './questions.ts';
import {
  cutBlanks,
  flatText,
  LONE_LABEL,
  type Look,
  NotReadable,
  PRICE_OR_PAGE,
  sameLook,
  textBlocks,
  type TextPart,
} from './text.ts';
import type { Block, ListInfo, Part, Picture, TableBlock, TextBlock, Worksheet } from './types.ts';

export { NotReadable };
export const MAX_FILE = 50 * 1024 * 1024;
const MAX_UNZIPPED = 200 * 1024 * 1024;
const MAX_TEXT = 20 * 1024 * 1024; // a full novel in Word is under 5 MB of this

type Maybe<T> = T | null | undefined;
export type Parser = new () => { parseFromString(text: string, type: 'text/xml'): unknown };

// Looked up with words from the file, so they must not answer to inherited names such as "constructor".
const IMAGE = new Map([
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['gif', 'image/gif'],
  ['webp', 'image/webp'],
  ['bmp', 'image/bmp'],
]);
const roman = (n: number) =>
  [
    ['m', 1000],
    ['cm', 900],
    ['d', 500],
    ['cd', 400],
    ['c', 100],
    ['xc', 90],
    ['l', 50],
    ['xl', 40],
    ['x', 10],
    ['ix', 9],
    ['v', 5],
    ['iv', 4],
    ['i', 1],
  ].reduce((out, [s, v]) => {
    while (n >= +v) ((out += s), (n -= +v));
    return out;
  }, '');
const letter = (n: number) => String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.ceil(n / 26));
const LETTERS = new Map([
  ['lowerLetter', letter],
  ['upperLetter', (n: number) => letter(n).toUpperCase()],
  ['lowerRoman', roman],
  ['upperRoman', (n: number) => roman(n).toUpperCase()],
]);
// What the old symbol fonts draw at each place. Word keeps the number of the place, often with F0 in front, and not the sign.
const signs = (letters: string, others: string) =>
  new Map([
    ...Array.from(letters, (sign, i): [number, string] => [i < 26 ? 65 + i : 71 + i, sign]),
    ...others.split(' ').map((pair): [number, string] => [parseInt(pair, 16), pair.slice(2)]),
  ]);
const SYMBOL_FONTS = new Map([
  [
    'Symbol',
    signs(
      'ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖαβχδεφγηιϕκλμνοπθρστυϖωξψζ',
      '2d− 5c∴ 5e⊥ a2′ a3≤ a5∞ ab↔ ac← ad↑ ae→ af↓ b0° b1± b2″ b3≥ b4× b5∝ b6∂ b7• b8÷ b9≠ ba≡ bb≈ c6∅ c7∩ c8∪ cc⊂ cd⊆ ce∈ cf∉ d0∠ d5∏ d6√ d7⋅ db⇔ de⇒ e5∑ f2∫',
    ),
  ],
  ['Wingdings', signs('', '6f□ 70□ 71□ 72□ a8□ 6c● 6e■ a7▪ df← e0→ e1↑ e2↓ fb✗ fc✓ fd☒ fe☑')],
  ['Wingdings 2', signs('', '2a□ 4f✗ 50✓ 51☒ 52☑ 53☒ 54☒ a3□')],
  ['Wingdings 3', signs('', '22→ 67→')],
  ['Webdings', signs('', '61✓ 63□ 72✗')],
]);
const SAME = /[\s\d.,:;+=()[\]/%<>!?{|}_&#]/;
/** The words as they look in Word, and the signs in them that a web page cannot show. */
function readSigns(text: string, font = ''): [text: string, unknown: string[]] {
  const unknown: string[] = [];
  const read = Array.from(text, (sign) => {
    const code = sign.charCodeAt(0);
    if (!(code >= 0xf000 && code <= 0xf0ff) && !(code < 0x100 && SYMBOL_FONTS.has(font))) return sign;
    const plain = String.fromCharCode(code & 0xff);
    const drawn =
      SYMBOL_FONTS.get(font)?.get(code & 0xff) ?? (SAME.test(plain) && (font === 'Symbol' || plain === ' ') ? plain : undefined);
    if (!drawn) unknown.push(`symbol ${code.toString(16).toUpperCase()} in font ${font || 'unknown'}`);
    return drawn ?? '';
  });
  return [read.join(''), unknown];
}
/** The same for a sign that Word keeps as a number and a font: <w:sym w:font="Wingdings" w:char="F0FC"/>. */
const signOf = (n: Element) => readSigns(String.fromCharCode(parseInt(attr(n, 'char') ?? '', 16)), attr(n, 'font'));
const FULL_LINE = '_'.repeat(70);
const room = (raw = FULL_LINE): Part => ({ type: 'blank', raw, n: 0, added: true });
export const val = (n: Maybe<Element>) => attr(n, 'val');
export const all = (n: Maybe<Node>, name: string) => (n ? Array.from((n as Element).getElementsByTagNameNS('*', name)) : []);
export const inside = (n: Node, test: (up: Element) => boolean) => {
  for (let up = n.parentNode as Maybe<Element>; up?.localName; up = up.parentNode as Maybe<Element>) if (test(up)) return up;
};
const shown = (n: Node) => !inside(n, (up) => HIDDEN.has(up.localName));
/** What a drawing holds itself, without what is in a text box of it. */
export const within = (n: Element, name: string) =>
  all(n, name).filter((c) => shown(c) && inside(c, (up) => up === n || up.localName === 'txbxContent') === n);
/** A shape, in the format of today and in the one from before Word 2007. */
export const isOld = (n: Element) => /:vml$/.test(n.namespaceURI ?? '');
export const drawn = (n: Element) =>
  /^(?:wsp|sp|cxnSp|graphicFrame|contentPart)$/.test(n.localName) ||
  (isOld(n) && /^(?:shape|oval|line|rect|roundrect|arc|curve|polyline)$/.test(n.localName));
const geometry = (shape: Element) => attr(all(shape, 'prstGeom')[0], 'prst') ?? shape.localName;
/** A box to write in, and not the empty text that Google Docs puts into every shape. */
const isBox = (shape: Element) => /^(?:rect|roundrect)$/i.test(geometry(shape)) || /_t202$/.test(attr(shape, 'type') ?? '');
/**
 * A line that only divides the page: Word's own, or one drawn across it without an arrowhead. A shorter one may be a line to
 * write on.
 */
function isRule(shape: Element): boolean {
  const size = all(shape, 'ext').find((n) => attr(n, 'cx'));
  const [wide, high] = ['cx', 'cy'].map((side) => +(attr(size, side) ?? 0) / 914400); // in inches
  const arrow = [...all(shape, 'headEnd'), ...all(shape, 'tailEnd')].some(
    (end) => !['none', undefined].includes(attr(end, 'type')),
  );
  return attr(shape, 'hr') === 't' || (/^(?:line|straightConnector1)$/.test(geometry(shape)) && !arrow && wide > 5 && high < 0.1);
}
// Word keeps a link in a list of the file, or in the code of a field: { HYPERLINK "https://example.org/page" \l "part2" }.
const LINK = /^\s*HYPERLINK\b(?:\s+(?:"([^"]*)"|([^\s"\\]\S*)))?/i;
const PLACE = /\\l\s+(?:"([^"]*)"|(\S+))/i;
/** The one old equation that is read, { EQ \f(3,4) }: a number or a letter over another one. */
const FRACTION = /^\s*EQ\s+\\f\s*\(\s*([\d.]+|[a-z])\s*[,;]\s*([\d.]+|[a-z])\s*\)\s*$/i;
/**
 * What only Word can work out from the code of a field, in words for the teacher. Other fields keep what they show next to their
 * code.
 */
function fieldName(code = ''): string | undefined {
  const [, kind = '', rest = ''] = /^\s*(\S+)\s*([^]*?)\s*$/.exec(code) ?? [];
  if (/^EQ$/i.test(kind)) return `an old kind of equation: ${rest}`;
  if (/^(?:MACRO|GOTO)BUTTON$/i.test(kind)) return `words to click on: ${rest.replace(/^\S+\s*/, '')}`;
  if (/^(?:AUTONUM\w*|LISTNUM|SYMBOL|(?:DISPLAY|MERGE)?BARCODE)$/i.test(kind))
    return `something that only Word works out: ${kind}`;
}
/** A field that is open at some place in the text: its code, and how much stood in the line when its words began. */
interface Field {
  code: string;
  from?: number;
}
const joined = (nodes: Element[]) =>
  nodes
    .map((n) => n.textContent)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

function refuseOtherFiles(bytes: Uint8Array): void {
  const start = strFromU8(bytes.subarray(0, 16), true);
  const saveAs = 'Open it in Word, choose Save As, pick Word Document (.docx), and try that file.';
  if (!bytes.length)
    throw new NotReadable('This file is empty. Open it in Word, check your worksheet is there, save it and try again.');
  if (bytes.length > MAX_FILE)
    throw new NotReadable(
      'This file is over 50 MB. In Word, compress the pictures or split the worksheet in two, then try again.',
    );
  if (start.startsWith('%PDF')) throw new NotReadable('This is a PDF. Use the Word file (.docx) it was made from.');
  if (start.startsWith('\xD0\xCF\x11\xE0')) {
    // A locked .docx is an old-style container with a stream called EncryptedPackage.
    if (strFromU8(bytes, true).includes('E\0n\0c\0r\0y\0p\0t\0e\0d\0P\0a\0c\0k\0a\0g\0e'))
      throw new NotReadable(
        'This file has a password. Open it in Word, remove the password under File, Info, Protect Document, and save it again.',
      );
    throw new NotReadable(`This is an old Word file (.doc). ${saveAs}`);
  }
  if (/^(?:\xFF\xD8\xFF|\x89PNG|GIF8|BM|II\*\0|MM\0\*|RIFF[^]{4}WEBP|[^]{4}ftyp)/.test(start))
    throw new NotReadable('This is a picture, not a Word file. Use the Word file (.docx) with the worksheet in it.');
  if (start.startsWith('{\\rtf')) throw new NotReadable(`This is a rich text file. ${saveAs}`);
  // A Word file that is damaged at its start looks the same here as a file of another kind.
  if (!start.startsWith('PK'))
    throw new NotReadable('This file cannot be opened. If it ends in .docx, open it in Word, save it again, and try once more.');
}

function unzip(bytes: Uint8Array): Unzipped {
  let room = MAX_UNZIPPED;
  try {
    return Object.assign(
      Object.create(null),
      unzipSync(bytes, {
        filter: (f) => {
          if ((room -= f.originalSize) < 0 || (/\.(?:xml|rels)$/i.test(f.name) && f.originalSize > MAX_TEXT))
            throw new NotReadable(TOO_LARGE);
          return true;
        },
      }),
    );
  } catch (error) {
    if (error instanceof NotReadable) throw error;
    throw new NotReadable(DAMAGED);
  }
}
/**
 * The same file, packed again from the parts that were measured, for a reader that does not measure them. A part can lie about
 * its size.
 */
export const repack = (bytes: Uint8Array) => zipSync(unzip(bytes), { level: 0 });
const TOO_LARGE = 'This file is too large once it is unpacked. Take out some pictures in Word, save it and try again.';
const DAMAGED = 'This file is damaged. Open it in Word, save a new copy and try that one.';

const resolve = (from: string, target: string) => {
  const path = target.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const step of target.split('/')) {
    if (step === '..') path.pop();
    else if (step && step !== '.') path.push(step);
  }
  return path.join('/');
};

/** Where everything in a worksheet was read from, for the writer. */
export interface Trace {
  zip: Unzipped;
  main: string;
  root: Element;
  rels: Map<string | undefined, { type: string; external: boolean; target: string }>;
  /** By the parts of a line: its paragraph, and the elements its words came from, in order. */
  lines: Map<Part[], { p: Element; pieces: [from: Element, text: string][] }>;
  /** By the parts of a line that is only there to write on: the paragraphs it was made from. */
  ruled: Map<Part[], Element[]>;
  /** By the rows of a table: the ones that Word shows. */
  tables: Map<Block[][][], { t: Element; rows: Element[] }>;
  /** Pictures and equations. `about` holds the description of a picture. */
  parts: Map<Part, { from: Element; about?: Element }>;
  /** The runs whose words nobody can see. */
  unseen: Set<Element>;
  /** The colours of words and of cells that come from a style or from the theme, for a page that knows neither. */
  inks: Map<Element, string>;
  shades: Map<Element, string>;
}

export function readDocx(bytes: Uint8Array, DOMParser: Parser = globalThis.DOMParser, trace: Partial<Trace> = {}): Worksheet {
  refuseOtherFiles(bytes);
  const zip = unzip(bytes);

  const xml = (path: Maybe<string>): Element | null => {
    if (!path || !zip[path]) return null;
    if (zip[path].length > MAX_TEXT) throw new NotReadable(TOO_LARGE);
    const text = strFromU8(zip[path]);
    if (/<!DOCTYPE/i.test(text)) throw new NotReadable(DAMAGED); // the format forbids DTDs; this stops entity bombs
    let doc: Document;
    try {
      doc = new DOMParser().parseFromString(text, 'text/xml') as Document;
    } catch {
      throw new NotReadable(DAMAGED);
    }
    if (all(doc, 'parsererror').length) throw new NotReadable(DAMAGED);
    return doc.documentElement;
  };
  const relsOf = (path: string) => {
    const cut = path.lastIndexOf('/') + 1;
    return new Map(
      kids(xml(`${path.slice(0, cut)}_rels/${path.slice(cut)}.rels`)).map((r) => {
        const external = attr(r, 'TargetMode') === 'External';
        const target = attr(r, 'Target') ?? '';
        return [
          attr(r, 'Id'),
          { type: attr(r, 'Type')?.split('/').pop() ?? '', external, target: external ? target : resolve(path, target) },
        ];
      }),
    );
  };
  const main = [...relsOf('').values()].find((r) => r.type === 'officeDocument')?.target;
  const root = xml(main);
  const body = root?.localName === 'document' ? kid(root, 'body') : undefined;
  if (!main || !root || !body) {
    if (Object.keys(zip).some((name) => /\.iwa$|^Index\.zip$/.test(name)))
      throw new NotReadable('This is a Pages file. In Pages, choose File, Export To, Word, and use the file it makes.');
    throw new NotReadable('This is not a Word file. Use a file that ends in .docx.');
  }
  const rels = relsOf(main);
  const trail = Object.assign(trace, {
    zip,
    main,
    root,
    rels,
    lines: new Map(),
    ruled: new Map(),
    tables: new Map(),
    parts: new Map(),
    unseen: new Set(),
    inks: new Map(),
    shades: new Map(),
  }) as Trace;
  const ofType = (type: string) =>
    [...rels.values()]
      .filter((r) => r.type === type && !r.external)
      .map((r) => xml(r.target))
      .find((n) => !!n);
  const byId = (parent: Maybe<Element>, name: string, id: string) =>
    new Map(
      kids(parent)
        .filter((n) => tag(n) === name)
        .map((n) => [attr(n, id), n]),
    );

  // ---- styles and list numbers
  const styleSheet = ofType('styles');
  const styles = byId(styleSheet, 'style', 'styleId');
  function inherit<T>(id: Maybe<string>, pick: (style: Element) => T | undefined): T | undefined {
    for (let s = styles.get(id ?? undefined), hops = 0; s && hops < 20; s = styles.get(val(kid(s, 'basedOn'))), hops++) {
      const found = pick(s);
      if (found !== undefined) return found;
    }
  }
  const numbering = ofType('numbering');
  const nums = byId(numbering, 'num', 'numId');
  const abstracts = byId(numbering, 'abstractNum', 'abstractNumId');
  const counters = new Map<Maybe<string>, number[]>();
  const restarted = new Set<string>();
  function listLabel(numPr: Maybe<Element>): ListInfo | null {
    const id = val(kid(numPr, 'numId'));
    const level = +(val(kid(numPr, 'ilvl')) ?? 0);
    const num = nums.get(id);
    if (!num || !(level >= 0 && level <= 8)) return null; // numId 0 means "not a list"
    // The numbers of a list style are kept with the style.
    const named = styles.get(val(kid(abstracts.get(val(kid(num, 'abstractNumId'))), 'numStyleLink')));
    const abs = val(kid(nums.get(val(kid(kid(kid(named, 'pPr'), 'numPr'), 'numId'))) ?? num, 'abstractNumId'));
    const at = (parent: Maybe<Element>, name: string, l: number) =>
      kids(parent).find((n) => tag(n) === name && +(attr(n, 'ilvl') ?? -1) === l);
    const def = (l: number) => kid(at(num, 'lvlOverride', l), 'lvl') ?? at(abstracts.get(abs), 'lvl', l);
    const override = val(kid(at(num, 'lvlOverride', level), 'startOverride'));
    let count = counters.get(abs);
    if (!count) counters.set(abs, (count = []));
    if (override !== undefined && !restarted.has(`${id}/${level}`)) count[level] = +override - 1;
    restarted.add(`${id}/${level}`);
    count[level] = (count[level] ?? +(val(kid(def(level), 'start')) ?? 1) - 1) + 1;
    // Deeper numbers start again, unless the list says that they go on (0), or only stop for a level further up.
    for (let l = level + 1; l < count.length; l++) if (level < +(val(kid(def(l), 'lvlRestart')) ?? l)) delete count[l];
    const format = (l: number) => val(kid(def(l), 'numFmt')) ?? 'decimal';
    if (format(level) === 'bullet') return { level, format: 'bullet', text: 'bullet' };
    const text = (val(kid(def(level), 'lvlText')) ?? '').replace(/%([1-9])/g, (_, k) => {
      const n = count[k - 1] ?? 1;
      return n > 0 && n < 4000 ? (LETTERS.get(format(k - 1)) ?? String)(n) : String(n);
    });
    return { level, format: format(level), number: count[level], text };
  }

  // ---- what can be seen on the paper
  const ink = coloursOf(ofType('theme'));
  /** The style of the table around a cell, and the parts of that style that are for this cell, the strongest first. */
  const styled = new Map<Element, { style?: string; parts: string[] }>();
  function byTable(cell: Element, group: 'tblPr' | 'tcPr' | 'rPr', name: string): Element | undefined {
    const { style, parts } = styled.get(cell)!;
    return inherit(style, (s) => {
      const own = new Map(kids(s).map((n) => [attr(n, 'type'), n]));
      return [...parts.map((part) => own.get(part)), s].map((n) => kid(kid(n, group), name)).find((n) => n);
    });
  }
  /** Whether it holds a picture or a filled shape, which something clear may lie on. */
  const covers = (n: Element) =>
    within(n, 'blip').length + within(n, 'imagedata').length > 0 ||
    within(n, '*').some((c) => drawn(c) && ink.filling(c) !== undefined);
  const placeAround = (n: Node) => inside(n, (up) => up.localName === 'tc' || up.localName === 'txbxContent');
  const grounds = new Map<Element, string>();
  /** The colour that the page has in Word. */
  const page =
    (on(kid(ofType('settings'), 'displayBackgroundShape')) && ink.colour(kid(root, 'background'), 'color')) || 'ffffff';
  /**
   * What a line stands on, as six digits: the shade of its cell, the fill of its text box, or else white paper. '' when the file
   * does not tell.
   */
  function ground(n: Node): string {
    const place = placeAround(n);
    if (!place) return page;
    let is = trail.shades.get(place) ?? grounds.get(place);
    if (is !== undefined) return is;
    const shape = place.localName === 'tc' ? undefined : inside(place, drawn);
    const line = shape && inside(shape, (up) => up.localName === 'p');
    is = (shape && ink.filling(shape)) ?? (line && covers(line) ? '' : ground(shape ?? place));
    grounds.set(place, is);
    return is;
  }

  // ---- text, equations and pictures inside a paragraph
  const seen = new Set<Node>();
  const hidden: string[] = [];
  const white: string[] = [];
  /** Words with something between them on the paper are not one word in the list. */
  const apart = () => {
    for (const list of [hidden, white]) list.push(' ');
  };
  const unknown: string[] = [];
  /** Fields, links and pictures that cannot be passed on, in words for the teacher. */
  const named = new Set<string>();
  /** Words that nobody can see on the paper, though they take up room there. */
  const faded = new Set<Node>();
  /** What is switched off with the eye in Word's Selection Pane: a whole drawing, or one shape of it. */
  const off = new Set<Element>();
  const isOff = (n: Element) => off.size > 0 && (off.has(n) || !!inside(n, (up) => off.has(up)));
  /** Where a link goes, when the student page can go there too. */
  function follow(address = '', place = ''): string | undefined {
    if (/^(https?:|mailto:)/i.test(address)) return address + (place && `#${place}`); // Word keeps what stands behind the # apart
    if (address) named.add(`link to ${address.split(/[\\/]/).findLast(Boolean)}`);
    else if (place && !/^_Toc/.test(place)) named.add('link to another place in this file'); // the lines of a table of contents need none
  }
  /** The same for one that is kept in the list of the file. */
  function listed(link: Element, place?: string): string | undefined {
    const to = rels.get(attr(link, 'id'));
    return follow(to?.external ? to.target : '', place ?? (to && !to.external ? to.target : ''));
  }
  /**
   * Shares of the picture hidden at each edge. Word writes them in two ways: 25000 (of 100000), and 16384f (of 65536) or 0.25.
   */
  function cropOf(fill: Maybe<Element>, old: Maybe<Element>): Picture['crop'] {
    const share = (v = '0') => (v.endsWith('f') ? parseFloat(v) / 65536 : parseFloat(v)) || 0;
    const edges = (name: string) => ['l', 't', 'r', 'b'].map((edge) => share(attr(all(fill, name)[0], edge)) / 100000);
    const cut = old ? ['cropleft', 'croptop', 'cropright', 'cropbottom'].map((edge) => share(attr(old, edge))) : edges('srcRect');
    // A picture that fills a shape can also reach past the edges of the shape.
    const reach = edges('fillRect');
    const crop = cut.map((edge, i) => {
      const [start, end] = [i % 2, (i % 2) + 2];
      return Math.max(edge, 0) + (Math.max(-reach[i], 0) / (1 - reach[start] - reach[end])) * (1 - cut[start] - cut[end]);
    });
    return crop.some((edge) => edge > 0.002) ? (crop as Picture['crop']) : undefined;
  }
  /** What holds the name and the description of a drawing. */
  const aboutOf = (n: Element) =>
    within(n, 'docPr')[0] ?? within(n, '*').find((c) => isOld(c) && (c.localName === 'group' || drawn(c)));
  const descriptionOf = (about: Maybe<Element>) => (attr(about, 'descr') ?? attr(about, 'alt') ?? '').trim();
  /** For a picture that nobody sees on the paper. */
  const nameOf = (about: Maybe<Element>) => `picture: ${descriptionOf(about) || attr(about, 'name') || 'no name'}`;
  function pictures(n: Element, link: Look['href']): Part[] {
    const own = (name: string) => within(n, name).filter((c) => !isOff(c));
    const outer = aboutOf(n);
    const [size] = own('extent');
    const clicks = own('hlinkClick');
    const sources = [
      ...own('blip').map((b) => ({
        id: attr(b, 'embed'),
        holder: inside(b, (up) => up.localName === 'pic'),
        fill: inside(b, (up) => up.localName === 'blipFill'),
        old: undefined,
      })),
      ...own('imagedata').map((d) => ({ id: attr(d, 'id'), holder: undefined, fill: undefined, old: d })),
    ];
    const one = ({
      id,
      holder,
      fill,
      old,
    }: {
      id?: Maybe<string>;
      holder?: Maybe<Element>;
      fill?: Maybe<Element>;
      old?: Element;
    }): Part => {
      const file = rels.get(id ?? undefined);
      const mime = IMAGE.get(file?.target.split('.').pop()?.toLowerCase() ?? '');
      const grouped = sources.length > 1 ? all(holder, 'cNvPr')[0] : undefined; // each picture in a group has its own description
      const crop = cropOf(fill, old);
      const click = clicks.find((c) => c.parentNode === grouped) ?? clicks.find((c) => !grouped || c.parentNode === outer);
      const href = link ?? (click ? listed(click) : follow(attr(outer, 'href')));
      const picture: Picture = {
        type: 'image',
        alt: (attr(grouped, 'descr') ?? descriptionOf(outer)).trim(),
        name: `${attr(grouped ?? outer, 'name') ?? ''} ${file?.target.split('/').pop() ?? ''}`.trim(),
        src:
          file && mime && !file.external && zip[file.target]
            ? `data:${mime};base64,${btoa(strFromU8(zip[file.target], true))}`
            : null,
        ...(crop && { crop }),
        ...(size &&
          !grouped &&
          id && { inches: [+(attr(size, 'cx') ?? 0) / 914400, +(attr(size, 'cy') ?? 0) / 914400] as [number, number] }),
        ...(own('OLEObject')[0] && { ole: attr(own('OLEObject')[0], 'ProgID') ?? '' }),
        ...(href && { href }),
        decorative: own('decorative').some(
          (mark) => on(mark) && (!grouped || !inside(mark, (up) => up.localName === 'cNvPr' && up !== grouped)),
        ),
      };
      trail.parts.set(picture, { from: n, about: grouped ?? outer });
      return picture;
    };
    return sources.length ? sources.map(one) : [one({})];
  }
  /** What a drawing is for somebody who does not see it: whether it is a picture, and the lines in its text boxes. */
  function drawing(n: Element): { picture: boolean; lines: Block[] } {
    for (const eye of within(n, '*').filter((c) =>
      /^(?:docPr|cNvPr)$/.test(c.localName)
        ? /^(?:1|true)$/.test(attr(c, 'hidden') ?? '')
        : /visibility:\s*hidden/.test(attr(c, 'style') ?? ''),
    )) {
      const shape =
        eye.localName === 'docPr'
          ? n
          : eye.localName === 'cNvPr'
            ? inside(eye, (up) => /^(?:wsp|pic|wgp|grpSp|sp|cxnSp|graphicFrame)$/.test(up.localName) || up === n)!
            : eye;
      if (isOff(shape)) continue;
      off.add(shape);
      const words = all(shape, 't').filter(shown);
      for (const w of words) seen.add(w);
      hidden.push(` ${joined(words) || nameOf(eye)} `);
    }
    if (off.has(n)) return { picture: false, lines: [] };
    const every = within(n, '*').filter(drawn);
    const shapes = every.filter((s) => !isOff(s));
    const boxes = within(n, 'txbxContent')
      .filter((box) => !isOff(box))
      .map((box) => ({ box, words: blocksOf(box) }));
    const lines = boxes.flatMap(({ words }) => words.map((b) => ({ ...b, box: true as const })));
    const filled = [...within(n, 'blip'), ...within(n, 'imagedata')].some((c) => !isOff(c));
    const described = !!descriptionOf(aboutOf(n));
    if (every.length === 1 && shapes.length && !lines.length && !described) {
      if (isRule(shapes[0])) return { picture: false, lines };
      if (boxes.length && isBox(shapes[0]) && !filled && !within(n, 'decorative').some(on)) {
        // An empty text box is a place to write, like a table with one empty cell.
        const rows: Block[][][] = [[[]]];
        trail.tables.set(rows, { t: boxes[0].box, rows: [boxes[0].box] });
        return { picture: false, lines: [{ kind: 'table', header: false, merged: false, rows }] };
      }
    }
    // A shape without words is part of a picture: the triangle whose sides have text boxes for labels.
    const speaking = new Set(boxes.map(({ box, words }) => words.length && inside(box, drawn)));
    return { picture: filled || described || shapes.some((s) => !speaking.has(s)) || (!every.length && !lines.length), lines };
  }

  function inline(p: Element, pPr: Maybe<Element>, fields: Field[]): { parts: Part[]; boxes: Block[]; numbered: boolean } {
    const out: Part[] = [];
    const boxes: Block[] = [];
    const styleId = val(kid(pPr, 'pStyle'));
    const lookOf = (r: Element, name: string) =>
      kid(kid(r, 'rPr'), name) ??
      inherit(val(kid(kid(r, 'rPr'), 'rStyle')), (s) => kid(kid(s, 'rPr'), name)) ??
      inherit(styleId, (s) => kid(kid(s, 'rPr'), name));
    const isGone = (r: Element) => on(lookOf(r, 'vanish'));
    const cell = placeAround(p);
    let paper: string | undefined;
    /** What is behind the words of a run: the marker, a shade of their own or of the line, or what the line stands on. */
    const behind = (r: Element) =>
      marker(val(lookOf(r, 'highlight')))[0] ??
      ink.shade(lookOf(r, 'shd')) ??
      (paper ??=
        ink.shade(kid(pPr, 'shd') ?? inherit(styleId, (s) => kid(kid(s, 'pPr'), 'shd'))) ??
        (all(p, 'anchor').some((a) => /^(?:1|true)$/.test(attr(a, 'behindDoc') ?? '') && covers(a)) ? '' : ground(p)));
    /**
     * Teachers hide the answers in two ways: with Word's Hidden setting, and in the colour of what is behind them, such as white
     * on the paper or black under a black marker. Neither may reach the student. Gives the list where such words are kept.
     */
    function unseen(r: Element): string[] | undefined {
      if (isGone(r)) return hidden;
      const back = behind(r);
      // The Text Fill of Word's text effects wins over the colour of the font. Its "alpha" says how much shines through.
      const fill = lookOf(r, 'textFill');
      const clear = !!fill && (ink.filling(fill) === undefined || all(fill, 'alpha').some((n) => val(n) === '100000'));
      const given = clear
        ? back
        : (fill && ink.filling(fill)) ||
          ink.colour(lookOf(r, 'color') ?? (cell?.localName === 'tc' ? byTable(cell, 'rPr', 'color') : undefined));
      // Word's automatic colour turns white on a dark shade, but not under the marker.
      const colour = given ?? (back && isDark(back) && !marker(val(lookOf(r, 'highlight')))[0] ? 'ffffff' : '000000');
      if (colour !== '000000') trail.inks.set(r, colour);
      const edged = () =>
        kids(kid(r, 'rPr')).some(
          (n) => /^(?:outline|shadow|emboss|imprint|textOutline|glow)$/.test(n.localName) && on(n) && !all(n, 'noFill').length,
        ); // white letters with a line around them are a title
      return !back || !alike(colour, back) || edged() ? undefined : alike(colour, 'ffffff') ? white : hidden;
    }
    const keepOut = (r: Element) => {
      const list = unseen(r);
      for (const n of list ? all(r, '*').filter((n) => ['t', 'sym'].includes(n.localName) && shown(n)) : []) {
        seen.add(n);
        if (!isGone(r)) faded.add(n);
        list!.push(n.localName === 't' ? (n.textContent ?? '') : signOf(n)[0]);
      }
      return !!list;
    };
    const stops = kids(kid(pPr, 'tabs') ?? inherit(styleId, (s) => kid(kid(s, 'pPr'), 'tabs')))
      .filter((t) => val(t) !== 'clear')
      .map((t) => !['none', undefined].includes(attr(t, 'leader')));
    // Long words run past the first stops, so the last tab reaches the dotted one after them.
    const used = all(p, 'tab').filter((t) => tag(t.parentNode as Element) === 'r').length;
    if (used && stops.includes(true) && !stops.slice(0, used).includes(true)) stops.splice(used - 1, Infinity, true);

    let run: TextPart[] = [];
    let spots: { start: number; end: number; tab?: number }[] = [];
    let length = 0;
    let tabs = 0;
    let here = p;
    const pieces: [from: Element, text: string][] = [];
    const add = (text: string, look: Look, blank?: { tab?: number }) => {
      pieces.push([here, text]);
      apart();
      if (blank) spots.push({ start: length, end: length + text.length, ...blank });
      length += text.length;
      const last = run.at(-1);
      if (last && sameLook(last, look)) last.text += text;
      else run.push({ type: 'text', text, ...look });
    };
    const flush = () => {
      const text = run.map((r) => r.text).join('');
      let at = 0;
      for (const r of run) {
        // An underlined gap is an answer line, also when the label in front of it is underlined too.
        if (r.line)
          for (const gap of r.text.matchAll(/[ \u00a0]*\t[ \u00a0\t]*|[ \u00a0]{3,}/g))
            spots.push({ start: at + gap.index, end: at + gap.index + gap[0].length });
        at += r.text.length;
      }
      // "Name:        Class:        " with nothing but room after each label.
      for (const gap of text.matchAll(/(?<=[\p{L})]:)(?:[ \u00a0]*\t[ \t\u00a0]*|[ \u00a0]{5,})(?=$|[\p{L}' ]{1,20}:)/gu))
        spots.push({ start: gap.index, end: gap.index + gap[0].length });
      // A dotted tab in front of a page number belongs to a table of contents, in front of a price to a menu.
      const lines = spots.filter((s) => s.tab === undefined || !PRICE_OR_PAGE.test(text.slice(s.end)));
      out.push(
        ...cutBlanks(
          run,
          () => 0,
          lines.map((s) => [s.start, s.end]),
        ),
      );
      run = [];
      spots = [];
      length = 0;
    };
    const amount = () => pieces.length + out.length;
    /** For a field that keeps no words next to its code. */
    const work = (code: string, from: Element, list?: string[]) => {
      const name = fieldName(code);
      const fraction = FRACTION.exec(code)
        ?.slice(1)
        .map((sign) => (/\d/.test(sign) ? `<mn>${sign}</mn>` : `<mi>${sign}</mi>`));
      if (!name) return;
      if (list) list.push(name);
      else if (!fraction) named.add(name);
      else {
        flush();
        out.push({
          type: 'math',
          mathml: `<math xmlns="http://www.w3.org/1998/Math/MathML"><mfrac>${fraction.join('')}</mfrac></math>`,
          problems: [],
        });
        trail.parts.set(out.at(-1)!, { from });
      }
    };

    for (const c of flat(p)) {
      if (tag(c) === 'm:oMath' || tag(c) === 'm:oMathPara') {
        flush();
        for (const m of tag(c) === 'm:oMath' ? [c] : flat(c)) {
          const equation = ommlToMathml(m, seen, keepOut);
          if (equation) (out.push({ type: 'math', ...equation }), trail.parts.set(out.at(-1)!, { from: m }));
        }
      }
      if (tag(c) === 'fldSimple') (seen.add(c), work(attr(c, 'instr') ?? '', c));
      if (tag(c) !== 'r') continue;
      const list = unseen(c);
      const gone = isGone(c);
      if (list && !gone) trail.unseen.add(c);
      const rPr = kid(c, 'rPr');
      const look = (name: string) => lookOf(c, name);
      const font = attr(look('rFonts'), 'ascii'); // looked up once, because a run can hold thousands of tabs
      const placeholder = inside(c, (n) => n.localName === 'sdt' && on(kid(kid(n, 'sdtPr'), 'showingPlcHdr')));
      // "x²" is also made with the Position setting of the font, as "Raised by 3 pt". A whole word that sits higher is no
      // exponent.
      const raised = /^[-−–+]?[\p{L}\d]{1,3}[-−–+]?$/u.test(joined(all(c, 't')).trim()) ? +(val(look('position')) ?? 0) : 0;
      const script = val(look('vertAlign')) ?? (raised > 0 ? 'superscript' : raised < 0 ? 'subscript' : undefined);
      const under = look('u');
      const link = (): Look['href'] => {
        const own = inside(c, (n) => n.localName === 'hyperlink');
        const code =
          fields.findLast((f) => f.from !== undefined && LINK.test(f.code))?.code ??
          attr(
            inside(c, (n) => n.localName === 'fldSimple' && LINK.test(attr(n, 'instr') ?? '')),
            'instr',
          );
        if (own || !code) return own && listed(own, attr(own, 'anchor'));
        const [[, address, bare], [, place, word]] = [LINK, PLACE].map((part) => part.exec(code) ?? []);
        return follow(address ?? bare, place ?? word);
      };
      let how: Look = {
        bold: on(look('b')),
        italic: on(look('i')),
        struck: on(look('strike')) || on(look('dstrike')),
        script: script === 'superscript' ? 'sup' : script === 'subscript' ? 'sub' : undefined,
        line:
          !['none', 'words', undefined].includes(val(under)) &&
          (!list || (!gone && !alike(ink.colour(under, 'color') ?? behind(c), behind(c)))),
        href: list ? undefined : link(),
        // Only what the teacher coloured by hand. A colour from a style is decoration.
        colour: hueOf(val(kid(rPr, 'color'))),
        mark: marker(val(kid(rPr, 'highlight')))[1] ?? hueOf(attr(kid(rPr, 'shd'), 'fill')),
      };
      /** Words that nobody can see are kept out of the line. When a line under them can be seen, that is one to write on. */
      const put = (text: string, blank?: { tab?: number }) => {
        if (!list) return add(text, how, blank);
        list.push(text);
        if (how.line) add('_'.repeat(Math.max(text.length, 3)), {}, {});
      };
      const sign = ([read, signs]: [string, string[]]) => ((list ?? unknown).push(...signs), read);
      if (gone) keepOut(c);
      for (const n of flat(c)) {
        const t = tag((here = n));
        if (t === 'fldChar') {
          const kind = attr(n, 'fldCharType');
          if (kind === 'begin') fields.push({ code: '' });
          if (kind === 'separate' && fields.length) fields.at(-1)!.from = amount();
          if (kind === 'end') {
            const { code = '', from } = fields.pop() ?? {};
            if (from === undefined || from === amount()) work(code, c, list);
          }
          if (!list) how = { ...how, href: link() };
          if (all(n, 'checkBox').length) put('☐');
          else if (all(n, 'textInput').length && !list) add('\u2002\u2002\u2002', how, {}); // a box from Word's old form tools
        } else if (t === 'instrText' && fields.length) (seen.add(n), (fields.at(-1)!.code += n.textContent));
        else if (['drawing', 'pict', 'object'].includes(t)) {
          if (gone && !all(n, 't').length) hidden.push(` ${nameOf(aboutOf(n))} `);
          if (gone) continue;
          const { picture, lines } = drawing(n);
          if (picture) (flush(), out.push(...pictures(n, how.href)));
          else if (within(n, 'hlinkClick').length || attr(aboutOf(n), 'href')) named.add('link on a text box');
          boxes.push(...lines);
        } else if (gone) continue;
        else if (t === 't')
          (seen.add(n), list && faded.add(n), put(sign(readSigns(n.textContent ?? '', font)), placeholder && {}));
        else if (t === 'sym') (seen.add(n), list && faded.add(n), put(sign(signOf(n))));
        else if (t === 'noBreakHyphen') put('-');
        else if (t === 'tab' || t === 'ptab')
          (add(
            '\t',
            how,
            !list && (t === 'tab' ? stops[Math.min(tabs, stops.length - 1)] : attr(n, 'leader') !== 'none')
              ? { tab: tabs }
              : undefined,
          ),
            tabs++);
        else if (t === 'br' || t === 'cr') add('\n', how);
      }
    }
    flush();
    out.splice(0, Infinity, ...cutSums(out));
    // Counted within the paragraph, so a part keeps its id when something is added above it in Word.
    for (const [id, part] of out.entries()) if (part.type === 'math' || part.type === 'image') part.id = id;
    trail.lines.set(out, { p, pieces });
    apart();
    return { parts: out, boxes, numbered: !pPr || !unseen(pPr) };
  }

  // ---- blocks
  const bordered = new Set<Block>();
  const unwritten = new Set<Block>();
  /**
   * Paragraphs with nothing in them, and how many empty lines each one is. A page or a column that starts there is no room to
   * write.
   */
  const emptyLines = new Map<Element, number>();
  /** The lines to write on, when a block is nothing else. Two blanks side by side are two answers, not two lines. */
  const linesOnly = (b: Maybe<Block>): string | undefined => {
    if (b?.kind !== 'paragraph' || b.box || !/^\s*\uFFFC(?:[^\S\n]*\n\s*\uFFFC)*\s*$/.test(flatText(b.parts))) return;
    const raw = b.parts.flatMap((i) => (i.type === 'blank' ? [i.raw] : i.type === 'text' ? [] : [undefined]));
    return raw.includes(undefined) ? undefined : raw.join('\n');
  };
  function paragraph(p: Element, fields: Field[]): Block[] {
    const pPr = kid(p, 'pPr');
    const id = val(kid(pPr, 'pStyle'));
    const styleName = val(kid(styles.get(id), 'name')) ?? '';
    const outline = +(val(kid(pPr, 'outlineLvl')) ?? inherit(id, (s) => val(kid(kid(s, 'pPr'), 'outlineLvl'))) ?? 9);
    const level = +(
      inherit(id, (s) => /^heading ([1-9])$/i.exec(val(kid(s, 'name')) ?? '')?.[1]) ??
      (outline >= 0 && outline < 9 ? outline + 1 : 0)
    );
    const numPr = kid(pPr, 'numPr') ?? inherit(id, (s) => kid(kid(s, 'pPr'), 'numPr'));
    const { parts, boxes, numbered } = inline(p, pPr, fields);
    const solid = parts.filter((i) => i.type !== 'text' || i.text.trim());
    const markPr = kid(pPr, 'rPr'); // the look of the end of the line: when that is hidden or deleted, so is the number
    // White words leave an empty line on the paper, with its number in front.
    const empty =
      !solid.length &&
      ![...all(p, 't'), ...all(p, 'delText')].some((t) => t.textContent?.trim() && !faded.has(t)) &&
      !on(kid(markPr, 'vanish')) &&
      !kid(markPr, 'del');
    const list = solid.length || empty ? listLabel(numPr) : null;
    if (!solid.length) {
      // An empty line with a border under it is a line to write on.
      const border = kid(pPr, 'pBdr') ?? inherit(id, (s) => kid(kid(s, 'pPr'), 'pBdr'));
      const ruled = ['bottom', 'between'].some((edge) => !['none', 'nil', undefined].includes(val(kid(border, edge))));
      const number = !ruled && numbered && list?.format !== 'bullet' ? list : null;
      if (!ruled && !number) {
        const breaks = all(p, 'br');
        if (empty && !breaks.some((b) => /^(?:page|column)$/.test(attr(b, 'type') ?? ''))) emptyLines.set(p, breaks.length + 1);
        return boxes;
      }
      const line: TextBlock = {
        kind: number ? 'list item' : 'paragraph',
        level: 0,
        list: number,
        parts: [{ type: 'blank', raw: FULL_LINE, n: 0 }],
        title: false,
      };
      (number ? unwritten : bordered).add(line);
      trail.ruled.set(line.parts, [p]);
      return [line, ...boxes];
    }
    const only = (type: Part['type']) => solid.every((i) => i.type === type);
    const kind = level ? 'heading' : list ? 'list item' : only('math') ? 'equation' : only('image') ? 'picture' : 'paragraph';
    return [{ kind, level, list, parts, title: /^title$/i.test(styleName) }, ...boxes];
  }
  /** Without the rows that are hidden, or deleted while Word kept track of the changes. */
  const rowsOf = (t: Element) =>
    flat(t).filter((r) => tag(r) === 'tr' && !kid(kid(r, 'trPr'), 'del') && !on(kid(kid(r, 'trPr'), 'hidden')));
  function table(t: Element): TableBlock {
    const rows = rowsOf(t);
    const spans: [number, number][][] = [];
    const content = rows.map(() => [] as Block[][]);
    const fills: string[] = [];
    trail.tables.set(content, { t, rows });
    // Word marks which parts of the table style are in use by name, or before 2010 with one number.
    const tblPr = kid(t, 'tblPr');
    const looks = kid(tblPr, 'tblLook');
    const uses = (part: string, bit: number) =>
      /^(?:1|true|on)$/.test(attr(looks, part) ?? `${Math.sign(parseInt(val(looks) ?? '4a0', 16) & bit)}`);
    const [first, last, left, right] = [
      uses('firstRow', 0x20),
      uses('lastRow', 0x40),
      uses('firstColumn', 0x80),
      uses('lastColumn', 0x100),
    ];
    const style = val(kid(tblPr, 'tblStyle'));
    const size = (way: string) => +(val(inherit(style, (s) => kid(kid(s, 'tblPr'), `tblStyle${way}BandSize`))) ?? 1) || 1;
    const [rowsEach, columnsEach] = [size('Row'), size('Col')];
    const band = (at: number, size: number) => `band${1 + (Math.floor(at / size) % 2)}`;
    let above = new Map<number, [number, number]>();
    rows.forEach((r, y) => {
      const here = new Map<number, [number, number]>();
      let column = +(val(kid(kid(r, 'trPr'), 'gridBefore')) ?? 0);
      spans.push(
        flat(r)
          .filter((c) => tag(c) === 'tc')
          .map((c, x, { length }) => {
            const pr = kid(c, 'tcPr');
            const [top, bottom, start, end] = [first && !y, last && y === rows.length - 1, left && !x, right && x === length - 1];
            const parts = [
              top && start && 'nwCell',
              top && end && 'neCell',
              bottom && start && 'swCell',
              bottom && end && 'seCell',
              top && 'firstRow',
              bottom && 'lastRow',
              start && 'firstCol',
              end && 'lastCol',
              !top && !uses('noHBand', 0x200) && `${band(y - +first, rowsEach)}Horz`,
              !start && !uses('noVBand', 0x400) && `${band(column - +left, columnsEach)}Vert`,
              'wholeTable',
            ];
            styled.set(c, { style, parts: parts.filter((part) => !!part) as string[] });
            const shade = ink.shade(
              kid(pr, 'shd') ?? byTable(c, 'tcPr', 'shd') ?? kid(tblPr, 'shd') ?? byTable(c, 'tblPr', 'shd'),
            );
            if (shade) trail.shades.set(c, shade);
            const wide = Math.min(Math.max(+(val(kid(pr, 'gridSpan')) ?? 1) || 1, 1), 1000);
            const merge = kid(pr, 'vMerge');
            const blocks = blocksOf(c);
            content[y].push(blocks);
            const look = ['val', 'fill'].map((name) => (attr(kid(pr, 'shd'), name) ?? '').toLowerCase()).join(' ');
            fills.push(/^(?:clear|nil)? (?:auto|f{6})?$/.test(look) ? '' : look);
            const owner = merge && val(merge) !== 'restart' && !blocks.length ? above.get(column) : undefined;
            const span: [number, number] = [wide, 1];
            if (owner?.[0] === wide) (owner[1]++, here.set(column, owner), (span[1] = 0));
            else if (merge) here.set(column, span);
            column += wide;
            return span;
          }),
      );
      above = here;
    });
    const merged = spans.flat().some(([wide, high]) => wide > 1 || high !== 1);
    // The column names stand in the last row marked for them, or else under a title that runs across the whole table.
    const plain = rows.findIndex((r) => !on(kid(kid(r, 'trPr'), 'tblHeader')));
    const names = plain > 0 ? plain - 1 : plain ? 0 : content.findIndex((row) => row.length > 1);
    // A number alone in its cell is a line to write on, as under "Rivers", unless the row has another place for that and the
    // column is not for words.
    const counts = (cell: Block[] = []) =>
      cell.every((b) => b.kind !== 'table' && /^\W*(?:no|nr|number|question|item)?s?\W*$/i.test(flatText(b.parts)));
    for (const row of content) {
      const rest = row.filter(([b]) => !unwritten.has(b));
      const free = rest.some((cell) => !cell.length);
      for (const [x, [b]] of row.entries())
        if (unwritten.has(b) && (rest.flat().some(asksFor) || (free && counts(content[names]?.[x]))))
          (b as TextBlock).parts.length = 0;
    }
    // So is a typed one, unless it is for what stands next to it or under it.
    const lone = ([b, more]: Block[]) => !!b && !more && b.kind === 'paragraph' && LONE_LABEL.test(flatText(b.parts).trim());
    const sort = ([b]: Block[] = []) => (b && b.kind !== 'table' && label(b) ? /^\d/.test(label(b)) : undefined);
    const rooms = content.flatMap((row, y) =>
      row.some((cell) => !cell.length || cell.some(asksFor))
        ? []
        : row.filter((cell, x) => {
            const [next, under, over] = [row[x + 1], content[y + 1]?.[x], content[y - 1]?.[x]];
            return (
              lone(cell) &&
              (!next || sort(next) === sort(cell)) &&
              (!under || [under, over].some((other) => sort(other) === sort(cell)))
            );
          }),
    );
    for (const [b] of rooms) (b as TextBlock).parts.push(room());
    const drawn = new Set(fills).size > 1 && content.flat(2).length === 0;
    return {
      kind: 'table',
      header: plain !== 0,
      ...(names > 0 && { names }),
      merged,
      rows: content,
      ...(merged && { spans }),
      ...(drawn && { shaded: fills.filter(Boolean).length }),
    };
  }
  function blocksOf(container: Element): Block[] {
    const out: Block[] = [];
    const fields: Field[] = []; // a link can run on over the end of a paragraph
    for (const c of flat(container)) {
      const read = tag(c) === 'p' ? paragraph(c, fields) : tag(c) === 'tbl' && rowsOf(c).length ? [table(c)] : [];
      const over = emptyLines.has(c) ? out.findLast((b) => !b.box) : undefined;
      if (over && over.kind !== 'table') over.space = (over.space ?? 0) + emptyLines.get(c)!;
      for (const b of read) {
        const [above, here] = [linesOnly(out.at(-1)), linesOnly(b)];
        if (here === undefined || above === undefined) out.push(b);
        if (here === undefined) continue;
        const line = out.at(-1) as TextBlock; // lines under each other are one place to write
        const from = above === undefined ? [] : trail.ruled.get(line.parts)!;
        line.parts = [{ type: 'blank', raw: above === undefined ? here : `${above}\n${here}`, n: 0 }];
        trail.ruled.set(line.parts, [...from, c]);
      }
    }
    for (const { code } of fields) if (fieldName(code)) named.add(fieldName(code)!); // begun, and never ended
    // "1." "2." "3." under each other are lines to write on.
    const lone = out.map((b) => b.kind === 'paragraph' && LONE_LABEL.test(flatText(b.parts).trim()));
    for (const [i, b] of out.entries()) if (lone[i] && (lone[i - 1] || lone[i + 1])) (b as TextBlock).parts.push(room());
    // "Teacher:" alone on a line, or "Period:" at the end of the line with the name, has room after it. In a table the room is
    // another cell.
    for (const [i, b] of out.entries()) {
      const words = b.kind === 'paragraph' ? flatText(b.parts).trimEnd() : '';
      const last = words.split(/[\t\n\uFFFC]/).at(-1)!;
      if (
        words.endsWith(':') &&
        /\p{L}/u.test(last) &&
        FORM_WORDS.test(last) &&
        linesOnly(out[i + 1]) === undefined &&
        (last !== words || tag(container) !== 'tc')
      )
        (b as TextBlock).parts.push(room('_'.repeat(20)));
    }
    for (const [i, b] of out.entries()) if (lacksLast(b, out[i + 1])) (b as TextBlock).parts.push(room('____'));
    return out.filter((b, i) => {
      const above = out[i - 1];
      const words = above && above.kind !== 'table' ? flatText(above.parts).trim() : '';
      // One border alone may only divide the page, unless the line above it asks something or names what goes there.
      if (bordered.has(b)) return linesOnly(b)!.includes('\n') || asks(words) || words.endsWith(':');
      // One number alone, under a line of the same list, is most likely left over from pressing Enter.
      return (
        !unwritten.has(b) ||
        unwritten.has(above) ||
        unwritten.has(out[i + 1]) ||
        !(above?.kind === 'list item' && above.list?.level === (b as TextBlock).list!.level)
      );
    });
  }
  const blocks = blocksOf(body);

  // ---- prove nothing was lost: every piece of text in the file was used above, or is listed here
  const hiddenRow = (up: Element) => tag(up) === 'tr' && on(kid(kid(up, 'trPr'), 'hidden'));
  for (const n of all(root, 't')) if (!seen.has(n) && inside(n, hiddenRow)) (seen.add(n), hidden.push(n.textContent ?? ''));
  const lost = [
    ...all(root, 't'),
    ...all(root, 'sym'),
    ...all(root, 'instrText'),
    ...all(root, 'fldSimple').filter((n) => !n.textContent?.trim()),
  ]
    .filter((n) => !seen.has(n) && shown(n))
    .map(
      (n) =>
        (n.localName === 'sym'
          ? `symbol ${attr(n, 'char')} in font ${attr(n, 'font')}`
          : n.localName === 't'
            ? n.textContent
            : fieldName(attr(n, 'instr') ?? n.textContent ?? '')) ?? '',
    )
    .filter((s) => s.trim());
  lost.push(...new Set(unknown), ...named);
  for (const list of [...all(root, 'dropDownList'), ...all(root, 'comboBox'), ...all(root, 'ddList')].filter(shown))
    lost.push(
      `drop-down choices: ${kids(list)
        .filter((i) => /^list(?:Item|Entry)$/.test(i.localName))
        .map((i) => attr(i, 'displayText') ?? attr(i, 'value') ?? val(i))
        .join(', ')}`,
    );
  for (const r of rels.values()) {
    if (r.type === 'chart' || r.type === 'diagramData')
      lost.push(
        `${r.type === 'chart' ? 'chart' : 'SmartArt'}: ${joined([...all(xml(r.target), 't'), ...all(xml(r.target), 'v')])}`,
      );
    if (r.type === 'aFChunk') lost.push('another document placed inside this one');
  }
  for (const n of all(root, 'subDoc').filter(shown))
    lost.push(`another document that belongs to this one: ${rels.get(attr(n, 'id'))?.target.split(/[\\/]/).pop()}`);
  const places = [...rels.values()]
    .filter((r) => ['header', 'footer', 'footnotes', 'endnotes'].includes(r.type))
    .map((r) => ({ where: r.type, n: xml(r.target) }));
  const elsewhere = new Map<string, [string, string]>();
  for (const { where, n } of places) {
    const drawings = ['drawing', 'pict', 'object']
      .flatMap((name) => all(n, name))
      .filter(
        (d) =>
          shown(d) &&
          within(d, 'blip').length + within(d, 'imagedata').length &&
          !within(d, 'decorative').some(on) &&
          !/^(?:1|true)$/.test(attr(aboutOf(d), 'hidden') ?? ''),
      );
    for (const d of drawings)
      lost.push(`picture in the ${where}: ${descriptionOf(aboutOf(d)) || attr(aboutOf(d), 'name') || 'no name'}`);
    const text = kids(n)
      .flatMap((n) => (tag(n) === 'p' ? [n] : all(n, 'p')))
      .map((p) =>
        all(p, '*')
          .filter((t) => /^(?:t|tab|br)$/.test(t.localName) && shown(t))
          .map((t) => (t.localName === 't' ? t.textContent : ' '))
          .join(''),
      )
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    // The number of the page means nothing on a page that has no pages: "3", "Page 3 of 4" or "- 3 -".
    if (text && !/^\W*(?:(?:page|pg?)\W*)?\d{1,3}(?:\W*(?:of|\/)\W*\d{1,3})?\W*$/i.test(text))
      elsewhere.set(`${where} ${text}`, [where, text]);
  }
  for (const [where, texts] of [
    ['hidden text', hidden],
    ['white text', white],
  ] as const)
    if (texts.join('').trim()) elsewhere.set(where, [where, texts.join('').replace(/\s+/g, ' ').trim()]);

  const keeps: Worksheet['keeps'] = [];
  if (kids(ofType('comments')).length) keeps.push('comments');
  if ([root, ...places.map(({ n }) => n)].some((n) => ['ins', 'del', 'moveFrom', 'moveTo'].some((name) => all(n, name).length)))
    keeps.push('tracked changes');

  const read = Array.from(textBlocks(blocks), ({ block }) => [block, block.parts] as const);
  markQuestions(blocks);
  // A line that was cut into its questions has a new list of parts, and the file knows its lines by the old one. A gap right
  // after an equation
  // leaves empty words in front of it, which the same line does not have once the teacher has put the equation there.
  for (const [block, parts] of read)
    if (block.parts !== parts) {
      parts.splice(0, Infinity, ...block.parts.filter((part) => part.type !== 'text' || part.text));
      block.parts = parts;
    }
  markAsked(blocks);
  markAbout(blocks);
  const parts = Array.from(textBlocks(blocks), ({ block }) => block.parts).flat();
  let count = 0;
  for (const part of parts) if (part.type === 'blank') part.n = ++count; // numbered as they are read, now that lines are joined
  const readable = parts.some((p) => p.type !== 'image') || blocks.some((b) => b.kind === 'table');
  if (!readable && !lost.length)
    throw new NotReadable(
      blocks.length
        ? 'This Word file has pictures but no text to read. If it is a scan, type the worksheet in Word first.'
        : 'This Word file has no text to read. Check that it is the right file.',
    );

  const lang = val(all(styleSheet, 'lang')[0]) ?? '';
  return {
    lang: /^[a-z]{2,3}(?:-[a-z\d]{2,8})*$/i.test(lang) ? lang : 'en-US',
    blocks,
    lost,
    elsewhere: [...elsewhere.values()],
    ...(keeps.length && { keeps }),
  };
}
