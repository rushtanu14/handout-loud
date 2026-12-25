// The teacher's fixes in a copy of the Word file. The file is never written anew: its own text is cut and joined, so everything
// the fixes do not touch stays as it was, to the byte. A line that cannot be written safely is left alone and named.
import { strToU8, type Unzipped, zipSync } from 'fflate';
import { applyFix, blockAt, changes, columnSteps, ends } from './fix.ts';
import { hueOf } from './ink.ts';
import { say } from './listen.ts';
import { attr, esc, flat, kid, kids, on, tag } from './omml.ts';
import { all, drawn, inside, isOld, type Parser, readDocx, type Trace, val, within } from './read-docx.ts';
import { sameLook, textBlocks, type TextPart } from './text.ts';
import { toOmml } from './to-omml.ts';
import type { Fix, Part, Path, Picture, TableBlock, TextBlock, Worksheet } from './types.ts';

interface Step {
  path: Path;
  fix: Fix;
}
/** The file as it was read, with where everything in it came from. */
interface Reading {
  worksheet: Worksheet;
  trace: Trace;
}
/** What the new file says when it is read again, next to the old one. */
export interface Proof {
  /** The lines of the worksheet, and how many of them say what the teacher fixed. */
  lines: number;
  right: number;
  /** The parts that the new Word file is made of, and how many are the same as before, byte for byte. */
  parts: number;
  same: number;
  /** The lines that are heard differently now. The first line is 1. */
  changed: { line: number; was: string; now: string }[];
}
/** Properties by name, each as it stands in the file. */
type Props = Map<string, string>;
/** One character of a line, one picture or one equation, with the element it stands in. */
interface Sign {
  from: Element;
  text: string;
  part: Part;
}

// The order the file format demands. '*' stands for whatever is newer than these lists.
const LINE =
  'pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle * rPr sectPr pPrChange'.split(
    ' ',
  );
const WORDS =
  'ins del moveFrom moveTo rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath * rPrChange'.split(
    ' ',
  );
const ROW =
  'cnfStyle divId gridBefore gridAfter wBefore wAfter cantSplit trHeight tblHeader tblCellSpacing jc hidden * ins del trPrChange'.split(
    ' ',
  );
const set = (name: string, value: string | number) => `<w:${name} w:val="${value}"/>`;
// What a heading style can change in the look of a line and of its words, with what Word does when no style says anything.
const NO_SHADE = '<w:shd w:val="clear" w:color="auto" w:fill="auto"/>';
const LINE_LOOK = Object.entries({
  pageBreakBefore: set('pageBreakBefore', 0),
  numPr: `<w:numPr>${set('ilvl', 0)}${set('numId', 0)}</w:numPr>`,
  pBdr: `<w:pBdr>${['top', 'left', 'bottom', 'right'].map((edge) => set(edge, 'nil')).join('')}</w:pBdr>`,
  shd: NO_SHADE,
  tabs: '',
  contextualSpacing: set('contextualSpacing', 0),
  jc: set('jc', 'left'),
});
const WORD_LOOK = [
  ['shd', NO_SHADE],
  ...Object.entries({
    b: 0,
    bCs: 0,
    i: 0,
    iCs: 0,
    caps: 0,
    smallCaps: 0,
    strike: 0,
    dstrike: 0,
    outline: 0,
    shadow: 0,
    emboss: 0,
    imprint: 0,
    vanish: 0,
    color: 'auto',
    spacing: 0,
    w: 100,
    kern: 0,
    position: 0,
    sz: 20,
    szCs: 20,
    highlight: 'none',
    u: 'none',
    bdr: 'nil',
    vertAlign: 'baseline',
  }).map(([name, none]) => [name, set(name, none)]),
];
/** The same for the parts of a space and of a font. All others are 0. */
const NO_PART: Record<string, string> = {
  line: '240',
  lineRule: 'auto',
  ascii: 'Times New Roman',
  hAnsi: 'Times New Roman',
  eastAsia: 'Times New Roman',
  cs: 'Times New Roman',
  hint: 'default',
};
/** What an equation takes from the words around it. Its font and its slant are its own. */
const MATH_LOOK = ['color', 'sz', 'szCs', 'highlight', 'shd'];
/** How each part of a look is taken off a run, also when a style gives it. */
const PLAIN: Record<string, (props: Props) => unknown> = {
  bold: (props) => props.set('b', set('b', 0)),
  italic: (props) => props.set('i', set('i', 0)),
  struck: (props) => props.set('strike', set('strike', 0)).set('dstrike', set('dstrike', 0)),
  script: (props) => props.set('vertAlign', set('vertAlign', 'baseline')),
  line: (props) => props.set('u', set('u', 'none')),
  colour: (props) => props.delete('color'),
  mark: (props) => (props.delete('highlight'), props.delete('shd')),
};
const LOOKS = Object.keys(PLAIN) as (keyof TextPart)[];
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** Without the characters that no XML file can hold. */
const clean = (text: string) => text.replace(/[^\t\n\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '');
const content = (text: string) =>
  clean(text)
    .split(/([\t\n])/)
    .map((s) => (s === '\t' ? '<w:tab/>' : s === '\n' ? '<w:br/>' : s && `<w:t xml:space="preserve">${esc(s)}</w:t>`))
    .join('');
const written = (name: string, props: Props, order: string[]) => {
  const place = (prop: string) => order.indexOf(order.includes(prop) ? prop : '*');
  return props.size
    ? `<w:${name}>${[...props]
        .sort(([a], [b]) => place(a) - place(b))
        .map(([, xml]) => xml)
        .join('')}</w:${name}>`
    : '';
};
const signsOf = (part: Part) => (part.type === 'text' ? part.text.split('') : part.type === 'blank' ? part.raw.split('') : ['']);
/** A start tag, or an element with nothing in it, with one attribute set. */
function withAttr(opening: string, name: string, value: string): string {
  const now = `${name}="${esc(clean(value)).replace(/[\t\n]/g, (c) => `&#${c.charCodeAt(0)};`)}"`;
  let found = false;
  const next = opening.replace(/([^\s=<]+)\s*=\s*(?:"[^"]*"|'[^']*')/g, (one, key) =>
    key === name ? ((found = true), now) : one,
  );
  return found ? next : opening.replace(/\s*(\/?>)$/, (_, end) => ` ${now}${end}`);
}
/** An element, or a small file, with something more at its end. */
function grown(xml: string, more: string): string {
  const end = xml.lastIndexOf('</');
  return end < 0
    ? xml.replace(
        /<([^\s<>/]+)([^<]*?)\s*\/>(\s*)$/,
        (_, name, attributes, rest) => `<${name}${attributes}>${more}</${name}>${rest}`,
      )
    : xml.slice(0, end) + more + xml.slice(end);
}

interface Place {
  start: number;
  inner: number;
  end: number;
}
/** Where every element stands in the text it was read from. The first start tag belongs to the first element, and so on. */
function places(xml: string, root: Element): Map<Element, Place> {
  const found: Place[] = [];
  const open: Place[] = [];
  for (const { 0: whole, 1: close, 2: empty, index } of xml.matchAll(
    /<!--[^]*?-->|<!\[CDATA\[[^]*?\]\]>|<\?[^]*?\?>|<(\/?)(?:[^>"']|"[^"]*"|'[^']*')*?(\/?)>/g,
  )) {
    const end = index + whole.length;
    if (close) open.pop()!.end = end;
    else if (close === '') {
      found.push({ start: index, inner: end, end });
      if (!empty) open.push(found.at(-1)!);
    }
  }
  const elements = [root, ...Array.from(root.getElementsByTagName('*'))];
  if (elements.length !== found.length) throw new Error('The text of this file does not match what was read from it.');
  return new Map(elements.map((n, i) => [n, found[i]]));
}

/** The parts of the file with these fixes in them, one for each line. Throws when one of them has no safe place. */
function build({ worksheet, trace }: Reading, steps: Step[], parse: (xml: string) => Element): Unzipped {
  const { zip, main, root, rels, lines, tables } = trace;
  const parts = { ...zip };
  const text = (path: string) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(zip[path]);
  const body = text(main);
  const at = places(body, root);

  let edits: { start: number; end: number; text: string }[] = [];
  /** A stretch of the file, with the changes made in it so far. */
  const cut = (start: number, end: number): string => {
    let out = '';
    for (const edit of edits.filter((e) => e.start >= start && e.end <= end).sort((a, b) => a.start - b.start))
      ((out += body.slice(start, edit.start) + edit.text), (start = edit.end));
    return out + body.slice(start, end);
  };
  const now = (n: Element) => cut(at.get(n)!.start, at.get(n)!.end);
  const put = (start: number, end: number, text: string) => {
    edits = edits.filter((e) => e.start < start || e.end > end);
    edits.push({ start, end, text });
  };
  const swap = (n: Element, text: string) => put(at.get(n)!.start, at.get(n)!.end, text);
  /** Right behind a start tag. The tag is part of the change, so that two changes never share one place. */
  const putFirst = (n: Element, text: string) =>
    put(at.get(n)!.start, at.get(n)!.inner, cut(at.get(n)!.start, at.get(n)!.inner) + text);
  const read = (pr?: Element): Props =>
    new Map(kids(pr).map((c) => [c.namespaceURI === pr!.namespaceURI ? c.localName : c.nodeName, now(c)]));

  /** The address of a part of the format. A file saved as Strict Open XML has others. */
  const address = (family: string, part: string) =>
    root.namespaceURI!.includes('/2006/')
      ? `http://schemas.openxmlformats.org/${family}/2006/${part}`
      : `http://purl.oclc.org/ooxml/${family}/${part}`;

  // ---- styles
  const sheetPath = [...rels.values()].find((r) => r.type === 'styles' && !r.external && zip[r.target])?.target;
  const sheet = sheetPath ? parse(text(sheetPath)) : undefined;
  const sheetAt = sheet && places(text(sheetPath!), sheet);
  const styles = kids(sheet).filter((s) => tag(s) === 'style');
  const styleOf = (id?: string) => (id ? styles.find((s) => attr(s, 'styleId') === id) : undefined);
  const normal = styles.find((s) => attr(s, 'type') === 'paragraph' && /^(?:1|true|on)$/.test(attr(s, 'default') ?? ''));
  /** A style and the ones it is based on. */
  function chain(s?: Element): Element[] {
    const out: Element[] = [];
    for (; s && !out.includes(s); s = styleOf(val(kid(s, 'basedOn')))) out.push(s);
    return out;
  }
  const styleOfLine = (pPr?: Element) => chain(styleOf(val(kid(pPr, 'pStyle'))) ?? normal);
  const says = (chain: Element[], group: string, name: string) => chain.map((s) => kid(kid(s, group), name)).find((n) => n);
  const byDefault = (group: string, name: string) => kid(kid(kid(kid(sheet, 'docDefaults'), `${group}Default`), group), name);

  // ---- headings
  const added = new Map<number, string>();
  function headingStyle(level: number): { id: string; next: Element[] } {
    const known = styles.find(
      (s) => attr(s, 'type') === 'paragraph' && val(kid(s, 'name'))?.toLowerCase() === `heading ${level}`,
    );
    if (known) return { id: attr(known, 'styleId')!, next: chain(known) };
    let id = `Heading${level}`;
    while (styleOf(id)) id += 'a';
    const base = attr(normal, 'styleId');
    const on = base ? set('basedOn', esc(base)) + set('next', esc(base)) : '';
    // With no look of its own, so the words stay as the teacher made them.
    added.set(
      level,
      `<w:style w:type="paragraph" w:styleId="${id}">${set('name', `heading ${level}`)}${on}${set('uiPriority', 9)}<w:unhideWhenUsed/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/>${set('outlineLvl', level - 1)}</w:pPr></w:style>`,
    );
    return { id, next: chain(normal) };
  }
  /** The properties of a line or of words. What the old style gave them and the heading style would change is set by hand. */
  function keep(pr: Element | undefined, group: 'pPr' | 'rPr', was: Element[], next: Element[], named: Element[] = []): Props {
    const props = read(pr);
    const inSheet = (n: Element) => text(sheetPath!).slice(sheetAt!.get(n)!.start, sheetAt!.get(n)!.end);
    for (const [name, none] of group === 'pPr' ? LINE_LOOK : WORD_LOOK) {
      const then = says(next, group, name);
      if (props.has(name) || says(was, group, name) === then) continue;
      const old = says([...named, ...was], group, name) ?? byDefault(group, name);
      if (group === 'rPr' && (name === 'highlight' ? old : hueOf(attr(old, name === 'shd' ? 'fill' : 'val')))) continue; // set by hand it would count as a color the teacher gave these words
      props.set(name, old ? inSheet(old) : name === 'tabs' ? inSheet(then!).replace(/(?<=:val=["'])\w+/g, 'clear') : none);
    }
    // Every number of a space and every kind of font can come from another style.
    for (const name of group === 'pPr' ? ['spacing', 'ind'] : ['rFonts']) {
      if (name === 'ind' && kid(pr, 'numPr')) continue; // a list has room of its own
      const listed = name === 'ind' && says(was, 'pPr', 'numPr');
      // Two names can stand for one thing: the first line goes in or out, and a font has its own name or one from the theme.
      const parts = (from: (Element | undefined)[]) =>
        new Map(
          from.flatMap((n) =>
            Array.from(n?.attributes ?? [], (a): [string, string] => [
              a.localName.replace('hanging', 'firstLine').replace(/theme$/i, ''),
              ` w:${a.localName}="${esc(a.value)}"`,
            ]),
          ),
        );
      const [old, then] = [was, next].map((chain) =>
        parts([byDefault(group, name), ...[...named, ...chain].map((s) => kid(kid(s, group), name)).reverse()]),
      );
      const own = parts([kid(pr, name)]);
      const more = [...new Set([...old.keys(), ...then.keys()])].filter(
        (key) => !own.has(key) && old.get(key) !== then.get(key) && (old.has(key) || !listed),
      );
      if (more.length)
        props.set(
          name,
          `${(props.get(name) ?? `<w:${name}`).replace(/\s*\/?>[^]*$/, '')}${more.map((key) => old.get(key) ?? ` w:${key}="${NO_PART[key] ?? 0}"`).join('')}/>`,
        );
    }
    return props;
  }
  function heading(p: Element, level: number) {
    const { id, next } = headingStyle(level);
    const pPr = kid(p, 'pPr');
    const was = styleOfLine(pPr);
    const props = keep(pPr, 'pPr', was, next).set('pStyle', set('pStyle', esc(id)));
    props.delete('outlineLvl');
    const end = keep(kid(pPr, 'rPr'), 'rPr', was, next); // the end of the line has a look too, and its number takes it
    if (end.size) props.set('rPr', written('rPr', end, WORDS));
    if (pPr) swap(pPr, written('pPr', props, LINE));
    else putFirst(p, written('pPr', props, LINE));
    // The lines and brackets of an equation have a look of their own, next to its signs.
    for (const r of [...within(p, 'r').filter((r) => kids(r).length), ...within(p, 'ctrlPr').filter((c) => kid(c, 'rPr'))]) {
      const [rPr, mathPr] = [kid(r, 'rPr'), kid(r, 'm:rPr')];
      const own = read(rPr);
      const look = [...keep(rPr, 'rPr', was, next, chain(styleOf(val(kid(rPr, 'rStyle')))))];
      const xml = written(
        'rPr',
        new Map(tag(r) === 'r' ? look : look.filter(([name]) => own.has(name) || ['b', 'bCs', ...MATH_LOOK].includes(name))),
        WORDS,
      );
      if (rPr) swap(rPr, xml);
      else if (mathPr) swap(mathPr, now(mathPr) + xml);
      else putFirst(r, xml);
    }
  }

  // ---- words and equations
  const inBox = (n: Element, kinds: RegExp) =>
    !!inside(n, (up) => up.localName === 'sdt' && kids(kid(up, 'sdtPr')).some((kind) => kinds.test(kind.localName)));
  /**
   * Word fills in fields, boxes to tick, lists to pick from and dates by itself. Words changed in one would be lost the next
   * time.
   */
  function filledIn(n: Element): boolean {
    const deep = all(root, 'fldChar').reduce(
      (deep, f) =>
        at.get(f)!.start < at.get(n)!.start ? deep + ({ begin: 1, end: -1 }[attr(f, 'fldCharType') ?? ''] ?? 0) : deep,
      0,
    );
    return (
      deep > 0 ||
      !!inside(n, (up) => up.localName === 'fldSimple') ||
      inBox(n, /^(?:dataBinding|checkbox|dropDownList|comboBox|date|picture|docPart\w+|citation|bibliography)$/)
    );
  }
  function equation(mathml: string, like?: Element): string {
    if (like && inBox(like, /^text$/)) throw new Error('This box can only hold words.');
    const look = [...read(kid(like, 'rPr'))].filter(([name]) => MATH_LOOK.includes(name));
    return `<m:oMath>${toOmml(parse(mathml), written('rPr', new Map([['rFonts', '<w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/>'], ...look]), WORDS))}</m:oMath>`;
  }
  /** Puts new words, or an equation, in the place of the old words, picture or equation. */
  function replaced(was: TextBlock, next: TextBlock) {
    const { p, pieces } = lines.get(was.parts)!;
    const signs = pieces.flatMap(([from, text]) => text.split('').map((text) => ({ from, text })));
    const line = was.parts.flatMap((part): Sign[] => {
      const words = signsOf(part);
      if (!words[0]) return [{ from: trace.parts.get(part)!.from, text: '', part }];
      const own = signs.splice(0, words.length);
      if (own.some((s, i) => s.text !== words[i])) throw new Error('These words do not stand in the file like this.');
      return own.map((s) => ({ ...s, part }));
    });
    // One stretch of the line has new parts, and in it only the words that differ are replaced.
    const [first, last] = ends(was.parts, next.parts, (a, b) => a === b);
    const old = was.parts.slice(first, was.parts.length - last);
    const here = line.filter((s) => old.includes(s.part));
    const fresh = next.parts
      .slice(first, next.parts.length - last)
      .flatMap((part) => signsOf(part).map((text) => ({ text, part })));
    const typed = fresh.map(({ part }) => part).find((part) => part.type === 'math');
    const [front, back] = ends(here, fresh, (a, b) => !!a.text && a.text === b.text);
    const said = (some: { text: string }[]) => some.map((s) => s.text).join('');
    const places = typed ? [[front, here.length - back, ''] as const] : changes(said(here), said(fresh));
    const gone = new Set(places.flatMap(([from, to]) => here.slice(from, to)));
    const struck = ({ part }: { part: Part }) => part.type === 'text' && !!part.struck;
    const uncrossed = new Set(typed || fresh.some(struck) ? [] : here.filter(struck)); // the fix for crossed out words takes the line off the ones that stay too
    const lookOf = (s: Sign) => (uncrossed.has(s) ? { ...s.part, struck: false } : s.part) as TextPart;

    const runOf = (s: Sign) => inside(s.from, (up) => tag(up) === 'r')!;
    const runs = Map.groupBy(here, runOf);
    const poor = (r: Element) =>
      Number(filledIn(r) || trace.unseen.has(r) || /^f{6}$/i.test(val(kid(kid(r, 'rPr'), 'color')) ?? ''));
    let moved = 0;
    const news = places.flatMap(([from, to, words]) => {
      const look = fresh.slice(from + moved, from + moved + words.length).find(({ part }) => part.type === 'text')?.part as
        TextPart | undefined; // a new blank has none
      moved += words.length - (to - from);
      if (!words && !typed) return [];
      // New words go into the run of the words they replace, or else of the ones around them. Of two such runs the longer one is
      // how the line looks, unless its words are white or Word fills them in.
      const taken = here.slice(from, to).filter((s) => s.text.trim());
      const near = taken.length ? taken : here.slice(Math.max(0, from - 1), to + 1);
      const fit = near.filter((s) => !look || sameLook(lookOf(s), look));
      const [[like, [spot]]] = [...Map.groupBy(fit.length ? fit : near, runOf)].toSorted(
        ([a], [b]) => poor(a) - poor(b) || runs.get(b)!.length - runs.get(a)!.length,
      );
      return [{ words, like, spot, behind: spot === here[from - 1], look: fit.length ? undefined : look }];
    });

    const changed = [...gone, ...uncrossed, ...news.map((one) => one.spot)];
    const touched = new Set(changed.map((s) => s.from));
    for (const from of touched) {
      const own = line.filter((s) => s.from === from);
      if (filledIn(from)) throw new Error('Word fills this in by itself.');
      if (!own[0].text) {
        const [picture, more] = ['blip', 'imagedata'].flatMap((name) => within(from, name));
        const others = picture && within(from, '*').some((c) => drawn(c) && !inside(picture, (up) => up === c));
        if (more || others || all(from, 'txbxContent').length) throw new Error('Something else stands in the same drawing.');
        continue;
      }
      if (tag(from.parentNode as Element) !== 'r') throw new Error('These words stand in something else.');
      if (
        own.some((s) => gone.has(s)) &&
        (!/^(?:t|tab|br|cr|sym|noBreakHyphen)$/.test(tag(from)) || /^(?:page|column)$/.test(attr(from, 'type') ?? ''))
      )
        throw new Error('This is more than words, such as the start of a page.');
      if (tag(from) === 't' && own.some((s) => !gone.has(s)) && own.map((s) => s.text).join('') !== from.textContent)
        throw new Error('The signs of a symbol font cannot be cut.');
    }
    if (typed && tag(here[0].from) === 'm:oMath') return swap(here[0].from, equation(typed.mathml, all(here[0].from, 'r')[0]));

    /** The signs by what holds them in their run. */
    const held = Map.groupBy(line, (s) =>
      tag(s.from.parentNode as Element) === 'r' ? s.from : inside(s.from, (up) => tag(up.parentNode as Element) === 'r'),
    );
    // On a line of its own an equation gets the room it needs. In a list or next to other things it stands in the line.
    const alone =
      next.parts.length === 1 &&
      !next.list &&
      within(p, 'r').every((r) => kids(r).every((c) => tag(c) === 'rPr' || held.get(c)?.every((s) => gone.has(s))));
    const side = val(kid(kid(p, 'pPr'), 'jc') ?? says(styleOfLine(kid(p, 'pPr')), 'pPr', 'jc')) ?? '';
    /** The look of a run without some parts of it. */
    const without = (r: Element, looks: (keyof TextPart)[]) => {
      const props = read(kid(r, 'rPr'));
      for (const name of looks) PLAIN[name](props);
      return written('rPr', props, WORDS);
    };
    /** What does not fit into a run that is there. */
    const made = news.map(({ words, like, spot, look }) => {
      const math = typed && equation(typed.mathml, like);
      if (math)
        return alone
          ? `<m:oMathPara><m:oMathParaPr><m:jc m:val="${{ center: 'center', right: 'right', end: 'right' }[side] ?? 'left'}"/></m:oMathParaPr>${math}</m:oMathPara>`
          : math;
      return (
        look &&
        `<w:r>${without(
          like,
          LOOKS.filter((name) => (spot.part as TextPart)[name] && !look[name]),
        )}${content(words)}</w:r>`
      );
    });

    for (const r of new Set(changed.map(runOf))) {
      const rest = kids(r).filter((c) => tag(c) !== 'rPr');
      const { start, inner: open } = at.get(r)!;
      const [whole, bare] = [cut(start, at.get(rest[0])!.start), cut(start, open) + without(r, ['struck'])];
      let [out, inner, kept, head] = ['', '', '', whole];
      const flush = () => ((inner += content(kept)), (kept = ''));
      const close = () => (flush(), (out += inner && `${head}${inner}</${r.nodeName}>`), (inner = ''));
      const add = (s: Sign, after: boolean) =>
        news.forEach(({ words, spot, behind }, i) => {
          if (spot !== s || behind !== after) return;
          if (made[i]) (close(), (out += made[i]));
          else kept += words;
        });
      for (const c of rest) {
        const own = held.get(c) ?? [];
        for (const s of own) {
          const its = uncrossed.has(s) ? bare : whole;
          if (its !== head) (close(), (head = its));
          if (!touched.has(s.from)) break;
          add(s, false);
          if (!gone.has(s) && tag(s.from) === 't') kept += s.text;
          else if (!gone.has(s)) (flush(), (inner += now(c)));
          add(s, true);
        }
        if (!own.some((s) => touched.has(s.from))) (flush(), (inner += now(c)));
      }
      close();
      swap(r, out);
    }
  }

  // ---- pictures
  function described(picture: Part, { alt, decorative }: Picture) {
    const about = trace.parts.get(picture)?.about;
    const old = !!about && isOld(about); // a picture from before Word 2007 cannot be marked as decoration
    if (!about || (old && decorative)) throw new Error('This picture has no place for it.');
    const [mark] = all(about, 'decorative');
    const list = kids(about).find((c) => c.localName === 'extLst');
    const ext = (a: string) =>
      `<${a}:ext uri="{C183D7F6-B498-43B3-948B-1728B52AA6E4}"><adec:decorative xmlns:adec="http://schemas.microsoft.com/office/drawing/2017/decorative" val="1"/></${a}:ext>`;
    if (mark) swap(mark, withAttr(now(mark), 'val', decorative ? '1' : '0'));
    else if (decorative && list) swap(list, grown(now(list), ext(list.prefix ?? 'a')));
    const { start, inner, end } = at.get(about)!;
    const xml = withAttr(cut(start, inner), old ? 'alt' : 'descr', alt) + cut(inner, end);
    swap(
      about,
      decorative && !mark && !list
        ? grown(xml, `<a:extLst xmlns:a="${address('drawingml', 'main')}">${ext('a')}</a:extLst>`)
        : xml,
    );
  }

  // ---- tables
  /**
   * Marks the rows from the top down to the one with the names, the hidden ones too: Word repeats them only when none is missing.
   */
  function header(t: Element, last: Element) {
    const rows = flat(t).filter((r) => tag(r) === 'tr');
    const marked = (r: Element) => on(kid(kid(r, 'trPr'), 'tblHeader'));
    const named = rows.indexOf(last) + 1;
    const plain = rows.findIndex((r, i) => i >= named && !marked(r));
    rows.slice(0, plain < 0 ? rows.length : plain).forEach((r, i) => {
      if (marked(r) === i < named) return;
      const trPr = kid(r, 'trPr');
      const props = read(trPr);
      props.delete('tblHeader');
      if (i < named) props.set('tblHeader', '<w:tblHeader/>');
      const xml = written('trPr', props, ROW);
      const front = trPr ?? kid(r, 'tblPrEx');
      if (front) swap(front, trPr ? xml : now(front) + xml);
      else putFirst(r, xml);
    });
  }

  // ---- every fix in its place
  const spots = steps.map(({ path, fix }) => {
    const was = blockAt(worksheet, path);
    const n = was.kind === 'table' ? tables.get(was.rows)?.t : lines.get(was.parts)?.p;
    if (!n) throw new Error('This line was made from several lines of the file.');
    return { fix, was, next: blockAt(applyFix(worksheet, path, fix), path), n };
  });
  // From the last line up: a text box stands inside a line, and has to be ready when that line is written.
  for (const { fix, was, next, n } of spots.sort((a, b) => at.get(b.n)!.start - at.get(a.n)!.start)) {
    if (was.kind === 'table') {
      header(n, tables.get(was.rows)!.rows[(next as TableBlock).names ?? 0]);
      continue;
    }
    const line = next as TextBlock;
    if (fix.kind === 'describe' || fix.kind === 'decorative') described(was.parts[fix.part], line.parts[fix.part] as Picture);
    else if (fix.kind !== 'heading') replaced(was, line);
    else if (was.kind !== 'heading' || was.level !== fix.level || was.title) heading(n, fix.level);
    // Older programs show a second copy of a text box.
    const box = inside(n, (up) => up.localName === 'AlternateContent');
    const [mine, copies] = ['Choice', 'Fallback'].map((name) =>
      all(
        kids(box).find((c) => c.localName === name),
        'p',
      ),
    );
    const copy = copies[mine.indexOf(n)];
    const { start, end } = at.get(copy) ?? { start: 0, end: 0 };
    if (copy && body.slice(start, end) === body.slice(at.get(n)!.start, at.get(n)!.end)) swap(copy, now(n));
  }

  for (const [prefix, uri] of [
    ['w', root.namespaceURI!],
    ['m', address('officeDocument', 'math')],
  ]) {
    const known = root.lookupNamespaceURI(prefix);
    if (known === uri || !edits.some(({ text }) => text.includes(`<${prefix}:`))) continue;
    if (known) throw new Error(`This file uses the name ${prefix} for something else.`);
    const { start, inner } = at.get(root)!;
    put(start, inner, withAttr(cut(start, inner), `xmlns:${prefix}`, uri));
  }
  parts[main] = strToU8(cut(0, body.length));

  const sheets = [...added.values()].join('');
  const w = `xmlns:w="${root.namespaceURI}"`;
  if (sheets && sheetPath)
    parts[sheetPath] = strToU8(
      grown(text(sheetPath), sheet!.lookupNamespaceURI('w') ? sheets : sheets.replaceAll('<w:style ', `<w:style ${w} `)),
    );
  if (sheets && !sheetPath) {
    // A file without styles gets a part for them, which has to be named in two more places.
    const [, folder = '', name] = /^(.*\/)?([^/]*)$/.exec(main)!;
    let file = 'styles.xml';
    while (parts[folder + file]) file = `new-${file}`;
    let id = 'rIdStyles';
    while (rels.has(id)) id += '1';
    const [links, types] = [`${folder}_rels/${name}.rels`, '[Content_Types].xml'];
    parts[folder + file] = strToU8(
      `${XML}<w:styles ${w}><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${sheets}</w:styles>`,
    );
    parts[links] = strToU8(
      grown(
        parts[links] ? text(links) : `${XML}<Relationships xmlns="${PACKAGE}/relationships"/>`,
        `<Relationship xmlns="${PACKAGE}/relationships" Id="${id}" Type="${address('officeDocument', 'relationships')}/styles" Target="${file}"/>`,
      ),
    );
    parts[types] = strToU8(
      grown(
        text(types),
        `<Override xmlns="${PACKAGE}/content-types" PartName="/${folder}${file}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>`,
      ),
    );
  }
  return parts;
}

const open = (bytes: Uint8Array, DOMParser: Parser): Reading => {
  const trace = {} as Trace;
  return { worksheet: readDocx(bytes, DOMParser, trace), trace };
};

/** Taken from the two files alone, not from anything the writer below believes. */
function proofOf(before: Uint8Array, after: Uint8Array, steps: { path: Path; fix: Fix | null }[], DOMParser: Parser): Proof {
  const [old, now] = [before, after].map((bytes) => open(bytes, DOMParser));
  for (const { worksheet } of [old, now]) for (const { block } of textBlocks(worksheet.blocks)) delete block.about; // other words above a "12:16" change nothing in its own line
  const fixed = steps.reduce((sheet, { path, fix }) => (fix ? applyFix(sheet, path, fix) : sheet), old.worksheet);
  const [was, is, wanted] = [old.worksheet, now.worksheet, fixed].map(({ blocks }) => blocks.map((block) => say(block)));
  const parts = Object.entries(now.trace.zip).filter(([name]) => !name.endsWith('/')); // a folder is not a part
  return {
    lines: wanted.length,
    right: wanted.filter((words, i) => words === is[i]).length,
    parts: parts.length,
    same: parts.filter(
      ([name, part]) => old.trace.zip[name]?.length === part.length && part.every((byte, i) => byte === old.trace.zip[name][i]),
    ).length,
    changed: is.flatMap((words, i) => (words === was[i] ? [] : [{ line: i + 1, was: was[i], now: words }])),
  };
}

/** `left` are the places that are as they were, because something done there has no safe place in the file. */
export function writeDocx(
  bytes: Uint8Array<ArrayBuffer>,
  steps: { path: Path; fix: Fix | null }[],
  DOMParser: Parser = globalThis.DOMParser,
): { bytes: Uint8Array<ArrayBuffer>; left: Path[]; proof: Proof } {
  const copy = copyOf(bytes, steps, DOMParser);
  // Read only when somebody asks for it: a copy is made after every fix, a receipt once.
  return {
    ...copy,
    get proof() {
      return proofOf(bytes, copy.bytes, steps, DOMParser);
    },
  };
}

function copyOf(
  bytes: Uint8Array<ArrayBuffer>,
  steps: { path: Path; fix: Fix | null }[],
  DOMParser: Parser,
): { bytes: Uint8Array<ArrayBuffer>; left: Path[] } {
  // Answer boxes are only on the student page, and "leave it as it is" changes nothing.
  const before = (n: number) =>
    steps.slice(0, n).reduce((now, { path, fix }) => (fix ? applyFix(now, path, fix) : now), open(bytes, DOMParser).worksheet);
  const fixes = steps.flatMap(({ path, fix }, n): { path: Path; fix: Exclude<Fix, { kind: 'letters' | 'columns' }> }[] =>
    fix?.kind === 'columns'
      ? columnSteps(before(n), path)
      : // The pieces of a line that get blanks go in one by one, from the last, because an equation may stand between them.
        fix?.kind === 'blanks'
        ? fix.blanks.map(([part, text]) => ({ path, fix: { kind: 'reword' as const, part, text } })).reverse()
        : fix && fix.kind !== 'answer-space' && fix.kind !== 'letters'
          ? [{ path, fix }]
          : [],
  );
  if (!fixes.length) return { bytes, left: [] };
  const parse = (xml: string) => (new DOMParser().parseFromString(xml, 'text/xml') as Document).documentElement;

  /** The Word equation it makes, without the spaces, which the reader skips. Two that make the same one are the same. */
  function asWord(mathml: string): string {
    try {
      return toOmml(parse(mathml.replace(/ mathvariant="normal"|<mspace[^>]*><\/mspace>/g, '')), '');
    } catch {
      return mathml; // it was in the file before, and nothing was done to it
    }
  }
  /**
   * Everything a worksheet says, without the ids and what only the student page has, such as what the number of a line makes of
   * it. A dead link may go with the words it was on.
   */
  const essence = ({ lang, blocks, lost, elsewhere }: Worksheet, gone: Set<string | null>) =>
    JSON.stringify(
      [lang, blocks, lost.filter((words) => !gone.has(words) && !words.startsWith('link to ')), elsewhere],
      (key, value) => {
        if (!value || ['id', 'n', 'checked', 'answer', 'part', 'sub', 'asks', 'about'].includes(key)) return;
        if (key === 'mathml') return asWord(value);
        if (key === 'src') return value.length;
        if (typeof value === 'string') return clean(value);
        if (Array.isArray(value)) return value.filter((part) => !part?.added);
        return typeof value !== 'object' ? value : Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)));
      },
    );
  /** The file with these fixes in it. The proof is that, read again, it is the fixed worksheet. */
  function proved(file: Reading, steps: Step[]): Reading | undefined {
    const after = steps.reduce((now, { path, fix }) => applyFix(now, path, fix), file.worksheet);
    // What could not be read in an equation is no longer lost once the teacher typed that equation.
    const gone = new Set(
      steps.flatMap(({ path, fix }) => {
        const was = blockAt(file.worksheet, path);
        return fix.kind === 'equation' && was.kind !== 'table'
          ? all(file.trace.parts.get(was.parts[fix.part])?.from, 't').map((t) => t.textContent)
          : [];
      }),
    );
    try {
      const next = open(zipSync(build(file, steps, parse), { level: 0 }), DOMParser);
      if (essence(next.worksheet, gone) === essence(after, gone)) return next;
    } catch {
      // One of them has no safe place.
    }
  }
  const odd: Path[] = [];
  /** With as many of these fixes in it as the file can hold. Halving finds an odd one quickly. */
  function write(file: Reading, steps: Step[]): Reading {
    const next = proved(file, steps);
    if (next) return next;
    if (steps.length === 1) return (odd.push(steps[0].path), file);
    const half = steps.length >> 1;
    return write(write(file, steps.slice(0, half)), steps.slice(half));
  }

  // One fix of every line at a time, each on what the one before it left. Of two headings for one line only the last one counts.
  const lines = [...Map.groupBy(fixes, ({ path }) => path.join()).values()].map((line) =>
    line.filter(({ fix }, i) => fix.kind !== 'heading' || !line.slice(i + 1).some((later) => later.fix.kind === 'heading')),
  );
  let file = open(bytes, DOMParser);
  for (let round = 0; !odd.length && lines.some((line) => line[round]); round++)
    file = write(
      file,
      lines.flatMap((line) => line[round] ?? []),
    );
  if (!odd.length) return { bytes: zipSync(file.trace.zip), left: [] };
  // A line is written whole or not at all.
  const rest = copyOf(
    bytes,
    fixes.filter(({ path }) => !odd.some((one) => one.join() === path.join())),
    DOMParser,
  );
  return { bytes: rest.bytes, left: [...odd, ...rest.left] };
}
