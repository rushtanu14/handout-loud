// The colours in a Word file as six digits, whichever way Word wrote them, so that words nobody can see on the paper are found.
import { attr, kid, kids } from './omml.ts';
import type { Hue } from './types.ts';

type Maybe<T> = T | null | undefined;

const HEX = /^[\da-f]{6}$/i;
const digits = (hex: string) => [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16));
const hexOf = (numbers: number[]) => numbers.map((n) => Math.round(Math.min(n, 255)).toString(16).padStart(2, '0')).join('');

// Word names the colours of its marker itself: what each one looks like, and its plain name. Black and white have no plain name,
// and "none" is no marker.
const MARKER = new Map<unknown, [hex: string, name?: Hue]>([
  ['yellow', ['ffff00', 'yellow']],
  ['darkYellow', ['808000', 'yellow']],
  ['green', ['00ff00', 'green']],
  ['darkGreen', ['008000', 'green']],
  ['cyan', ['00ffff', 'blue']],
  ['blue', ['0000ff', 'blue']],
  ['darkBlue', ['000080', 'blue']],
  ['darkCyan', ['008080', 'blue']],
  ['magenta', ['ff00ff', 'pink']],
  ['darkMagenta', ['800080', 'purple']],
  ['red', ['ff0000', 'red']],
  ['darkRed', ['800000', 'red']],
  ['lightGray', ['c0c0c0', 'grey']],
  ['darkGray', ['808080', 'grey']],
  ['black', ['000000']],
  ['white', ['ffffff']],
]);
export const marker = (name: unknown): [hex?: string, name?: Hue] => MARKER.get(name) ?? [];

/** The plain name of a colour. Nothing for black, white and what is close to them. */
export function hueOf(hex = ''): Hue | undefined {
  if (!HEX.test(hex)) return;
  const [red, green, blue] = digits(hex).map((n) => n / 255);
  const most = Math.max(red, green, blue);
  const spread = most - Math.min(red, green, blue);
  if (spread < 0.2) return;
  const turn =
    60 *
    (most === red ? ((green - blue) / spread + 6) % 6 : most === green ? (blue - red) / spread + 2 : (red - green) / spread + 4);
  if (turn < 15 || turn >= 345) return 'red';
  if (turn < 48) return most < 0.7 ? 'brown' : 'orange';
  return turn < 70 ? 'yellow' : turn < 170 ? 'green' : turn < 260 ? 'blue' : turn < 295 ? 'purple' : 'pink';
}

/**
 * Nobody tells these two apart on paper: white words in a pale blue row (79 apart) are unseen, grey letters to trace (114) are
 * seen.
 */
export const alike = (a: string, b: string) => digits(a).reduce((sum, n, i) => sum + Math.abs(n - digits(b)[i]), 0) < 90;
/** On a shade like this Word turns words in its automatic colour from black to white. */
export const isDark = (hex: string) => digits(hex).reduce((sum, n, i) => sum + n * [0.21, 0.72, 0.07][i], 0) < 60;

// The twelve colours of a theme. Words and shapes call some of them by other names than the theme does.
const THEME = new Map([
  ['background1', 'lt1'],
  ['light1', 'lt1'],
  ['bg1', 'lt1'],
  ['text1', 'dk1'],
  ['dark1', 'dk1'],
  ['tx1', 'dk1'],
  ['background2', 'lt2'],
  ['light2', 'lt2'],
  ['bg2', 'lt2'],
  ['text2', 'dk2'],
  ['dark2', 'dk2'],
  ['tx2', 'dk2'],
  ['hyperlink', 'hlink'],
  ['followedHyperlink', 'folHlink'],
]);
const NAMED = new Map([
  ['white', 'ffffff'],
  ['window', 'ffffff'],
  ['lt1', 'ffffff'],
  ['black', '000000'],
  ['dk1', '000000'],
]);

/** Reads the colours of one file. `theme` is its theme, when it has one. */
export function coloursOf(theme: Maybe<Element>) {
  const scheme = kid(kid(theme, 'themeElements'), 'clrScheme');
  const themed = (name = '') => {
    const own = THEME.get(name) ?? name;
    const [its] = kids(kid(scheme, own));
    return attr(its, 'lastClr') ?? attr(its, 'val') ?? NAMED.get(own);
  };
  /**
   * The colour of the theme that is named there, or else the digits. Nothing for "auto". Some programs name the colour and write
   * 000000 next to it.
   */
  // shortcut: for a lighter or darker shade of a theme colour the digits next to it count, work it out from themeTint and
  // themeShade when a file turns up without them
  function colour(n: Maybe<Element>, value = 'val', theme = 'themeColor'): string | undefined {
    const [own, named] = [attr(n, value), themed(attr(n, theme))];
    const changed = ['Tint', 'Shade'].some((way) => attr(n, theme.replace('Color', '') + way));
    return (changed ? [own, named] : [named, own]).find((hex = '') => HEX.test(hex))?.toLowerCase();
  }
  /**
   * What a shading looks like. Nothing when it is clear. "pct25" is a pattern with a quarter of a second colour in it, and
   * "solid" is nothing but that one.
   */
  function shade(n: Maybe<Element>): string | undefined {
    const fill = colour(n, 'fill', 'themeFill');
    const pattern = attr(n, 'val') ?? '';
    const share = pattern === 'solid' ? 1 : /^pct\d/.test(pattern) ? parseInt(pattern.slice(3), 10) / 100 : 0;
    const dots = digits(colour(n, 'color') ?? '000000');
    return share ? hexOf(digits(fill ?? 'ffffff').map((n, i) => n * (1 - share) + dots[i] * share)) : fill;
  }
  /**
   * What a drawn shape is filled with. '' when that is a picture or more than one colour, and nothing when the shape is clear.
   */
  function filling(shape: Element): string | undefined {
    if (/:vml$/.test(shape.namespaceURI ?? '')) {
      // from before Word 2007: fillcolor="#fc0" or "white [3201]"
      if (/^f/.test(attr(shape, 'filled') ?? '')) return;
      if (!['solid', undefined].includes(attr(kid(shape, 'fill'), 'type'))) return '';
      const name = attr(shape, 'fillcolor')?.split(' ')[0].toLowerCase() ?? 'white';
      return (
        NAMED.get(name) ?? /^#([\da-f]{6})$/.exec(name)?.[1] ?? /^#([\da-f]{3})$/.exec(name)?.[1].replace(/./g, '$&$&') ?? ''
      );
    }
    const fill = kids(kid(shape, 'spPr') ?? shape).find((n) => /Fill$/.test(n.localName)) ?? kid(kid(shape, 'style'), 'fillRef');
    if (!fill || fill.localName === 'noFill' || attr(fill, 'idx') === '0') return;
    const [own] = /^(?:solidFill|fillRef)$/.test(fill.localName) ? kids(fill) : [];
    const name = attr(own, 'lastClr') ?? attr(own, 'val') ?? '';
    const hex = own?.localName === 'schemeClr' ? themed(name) : (NAMED.get(name) ?? name);
    const share = (part: string, missing: number) => Number(attr(kid(own, part), 'val') ?? missing) / 100000;
    return hex && HEX.test(hex) ? hexOf(digits(hex).map((n) => n * share('lumMod', 100000) + 255 * share('lumOff', 0))) : '';
  }
  return { colour, shade, filling };
}
