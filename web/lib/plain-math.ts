import { convertAsciiMathToLatex, convertLatexToAsciiMath, convertLatexToMathMl } from "mathlive";
import { safeMathml } from "../../core/mathml.ts";
import { flatText, NotReadable, type TypedMath, typedMath } from "../../core/text.ts";
import type { Part } from "../../core/types.ts";

/**
 * What MathLive draws but leaves out of its MathML, or writes so that it is heard as something else, and what to give it instead.
 */
const INSTEAD: [RegExp, string | ((run: string) => string)][] = [
  [/\\not\s*=/g, "\\ne "],
  [/\\overline(?![a-z])/gi, "\\bar"],
  [/\\overrightarrow(?![a-z])/gi, "\\vec"],
  [/\\widehat(?![a-z])/gi, "\\hat"],
  [/\\(?:iff|lrArr)(?![a-z])/gi, "\\Leftrightarrow"],
  [/\\(?:longright|r)arr(?:ow)?(?![a-z])/g, "\\rightarrow"],
  [/\\(?:longleft|l)arr(?:ow)?(?![a-z])/g, "\\leftarrow"],
  [/\\(?:differential|exponential|imaginary)([DEIJ])(?![a-z])/gi, (sign) => ` ${sign.at(-1)!.toLowerCase()} `],
  [/\^\s*(?:\\circ(?![a-z])|\{\s*\\circ\s*\})/gi, "\\degree "],
  [/\\bmod(?![a-z])(?:\s*\{\s*\})?/gi, "\\operatorname{mod}"],
  [/\{,\}/g, ","],
  [/[⁰¹²³⁴-⁹⁺⁻ⁿ]+/g, (raised) => `^{${raised.normalize("NFKD").replace("−", "-")}}`],
];
/** Commands that only change the look or the grouping, so nothing is lost without them. */
const LOOKS =
  /^\\(?:begin|end|left|right|middle|big+[lmr]?|\w*style|limits|nolimits|math(?!bb|cal|frak|scr)\w+|text\w*|operatorname|\w*quad|\w*space|\w*color\w*|placeholder)$/i;
const SIGN = /\\[a-z]+|[^\x00-\x7f]/gi;
const letters = (text: string): string[] => text.normalize("NFKD").match(/[\p{L}\p{N}]/gu) ?? [];

/**
 * The equation as the student page needs it, or a plain reason why not. MathLive drops some signs without a word, so what comes
 * out is checked against what went in.
 */
export function toMathml(latex: string): string {
  const input = INSTEAD.reduce((text, [from, to]) => text.replace(from, to as string), latex);
  if (/(?:[_^}\]]|\\[a-z]+)\s*\{\s*\}|[_^]\s*$/i.test(input))
    throw new NotReadable("This equation has an empty box. Fill it in or delete it.");
  const mathml = convertLatexToMathMl(input);
  const left: string[] = letters(
    mathml
      .replace(/<[^>]*>/g, " ")
      .replace(/&#(x?)([\da-f]+);/gi, (_, hex, code) => String.fromCodePoint(parseInt(code, hex ? 16 : 10))),
  );
  const lost = letters(input.replace(/\\(?:begin|end|\w*color)\s*\{[^}]*\}|\\[a-z]+/gi, " ")).some((letter) => {
    const at = left.indexOf(letter);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
  // An accent it has no sign for comes out as "undefined", or as the number of the sign, so A with a ring would be heard as "A
  // under 730".
  if (lost || /\\not(?![a-z])/i.test(input) || />undefined<|<mo>\d+<\/mo><\/mover>/.test(mathml))
    throw new NotReadable("Part of this equation would be lost on the student page. Write it another way.");
  for (const sign of new Set(input.match(SIGN)))
    if (
      !LOOKS.test(sign) &&
      [" ", "{}"].some((nothing) => convertLatexToMathMl(input.replace(SIGN, (one) => (one === sign ? nothing : one))) === mathml)
    )
      throw new NotReadable(`The sign ${sign} would be lost on the student page. Write that part another way.`);
  return safeMathml(
    mathml
      .replaceAll("&ne;", "≠")
      .replaceAll("&#x20d7;", "→") // the arrow of a vector
      .replace(/′′<\/mi><mo>&#8290;<\/mo><mi>′/g, "‴")
      .replaceAll("′′", "″")
      .replace(/(?:<mo>&#8290;<\/mo>)?<mi>([°′″‴])<\/mi>/g, "<mo>$1</mo>") // 40° is no 40 times °
      .replace(/<mo>([a-z]{2,})<\/mo>/g, "<mi>$1</mi>") // sin, log and lim are names, not signs
      .replace(/(?:<mo>&#(?:8290|x2061);<\/mo>)?<mi>\/<\/mi>(?:<mo>&#8290;<\/mo>)?/g, "<mo>/</mo>") // but / is one, and "g/cm" is no function of cm
      .replace(/(<mi>[fg]<\/mi>)<mo>&#x2061;<\/mo>(?!(?:<mrow>)?<mo>\()/g, "$1") // "function of" is glued to every f and g, and breaks the fraction g/15. Only f(x) is one
      .replace(/&#x2064;(?=<\/mo><mfrac>(?!<mn>\d+<\/mn><mn>\d+<\/mn><\/mfrac>))/g, "&#8290;"), // 2 1/3 is two and a third, but 2 x/3 is two times
  );
}

// shortcut: brackets one deep inside a root, use a real parser if teachers type more than that
const INSIDE = String.raw`\s*\(((?:[^()]|\([^()]*\))*)\)`;
const ROOT = new RegExp(`(?<![a-z])root${INSIDE}${INSIDE}`, "gi");
const FRACTION = /(?<![\w^_.)\]])([a-z]|\d+(?:\.\d+)?)\s*\/\s*([a-z]|\d+(?:\.\d+)?)(?![\w^([])/gi;
/** Two amounts with their units: "45 g / 15 cm^3" is one fraction, and not 45 times g/15 times cm^3. */
const AMOUNTS =
  /(?<![\w^_.)\]/])(\d+(?:\.\d+)?\s?[a-z]{1,3}(?:\^\d)?)\s*\/\s*(\d+(?:\.\d+)?\s?[a-z]{1,3}(?:\^\d)?)(?![\w^([/])/gi;
/** "12 in^2" is no "12 is a member of", and the cm of "g/cm^3" no function. */
const UNIT = /(?<=^|[\d/·*]\s*)(?:in(?=\^)|(?:[cdkmn]m|ft|yd|mi|mol|[km]g|lb|m[LJs]|k[NJW]|k?Pa|units?)(?![a-z(]))/gi;
const INTERVAL = /\[([^()[\]]*,[^()[\]]*)\)|\(([^()[\]]*,[^()[\]]*)\]/g; // MathLive loses a bracket of [2, 5)

/**
 * Plain text to LaTeX, with what MathLive does not read by itself: d/t as a fraction, root(3)(8) as a cube root, and intervals.
 * LaTeX, such as x^{2}, stays as it is.
 */
export function fromPlain(text: string): string {
  if (/\\[a-z]|[_^]\{/i.test(text)) return text;
  try {
    return readPlain(text);
  } catch {
    return `\\text{${text.replace(/[\\{}]/g, " ")}}`; // MathLive never finishes a lone quote mark or backslash
  }
}
function readPlain(text: string): string {
  const kept: string[] = [];
  const keep = (latex: string) => (kept.push(latex), "\uE000");
  const rest = text
    .replace(ROOT, (_, power, inside) => keep(`\\sqrt[${fromPlain(power)}]{${fromPlain(inside)}}`))
    .replace(INTERVAL, (_, closed, open) =>
      keep(closed === undefined ? `(${fromPlain(open)}\\rbrack ` : `\\lbrack ${fromPlain(closed)})`),
    )
    .replace(AMOUNTS, "($1)/($2)")
    .replace(UNIT, (unit) => keep(`\\mathrm{${unit}}`))
    .replace(/(?<=\d)\s*x\s*(?=\d)|(?<=[\d)])\s+x\s+(?=[\d(])/g, " xx "); // "3 x 10^8" and "2 x (4 + 3)" are times, but not "2x(x + 3)"
  return convertAsciiMathToLatex(rest.replace(FRACTION, "($1)/($2)"))
    .replace(/[_^]\{#\?[^}]*\}|#\?/g, "") // the empty boxes MathLive adds after lim
    .replace(/(\\left\\l(?:brace|brack))(?=[a-z])/gi, "$1 ")
    .replace(/\uE000/g, () => kept.shift()!);
}

/** LaTeX to plain text, as long as it comes back the same. Else the LaTeX itself, so that nothing is lost. */
export function toPlain(latex: string): string {
  const comesBack = (text: string) => {
    try {
      return toMathml(fromPlain(text)) === toMathml(latex);
    } catch {
      return false;
    }
  };
  const text = convertLatexToAsciiMath(latex);
  return !latex || comesBack(text) ? text : latex;
}

/** "||x| + 3|" as LaTeX, the inner pair first, because MathLive takes two bars side by side for a pair. */
function inPairs(text: string): string {
  const next = text.replace(/\|([^|]*[^|\s=+−-])\|/g, "\\left\uE000$1\\right\uE000");
  return next === text ? text.replaceAll("\uE000", "|") : inPairs(next);
}

/**
 * The math a teacher typed as text, with its raised and lowered letters written as ^ and _. `at` says where it starts, when a
 * line has more than one. A raised 0 is a power in "5⁰" and "x⁰ = 1", and else it stands for degrees.
 */
export function typedPlain(parts: Part[], at?: TypedMath["from"]): string {
  const all = typedMath(parts);
  const typed = all.find(({ from }) => `${from}` === `${at}`) ?? all[0];
  if (!typed) return "";
  const [first, start] = typed.from;
  const [last, end] = typed.to;
  const angle = /angle|∠|degree|°/i.test(flatText(parts));
  const plain = parts
    .slice(first, last + 1)
    .map((part, i) => {
      if (part.type !== "text") return "";
      const text = part.text.slice(i === 0 ? start : 0, first + i === last ? end : undefined);
      return part.script && text ? `${part.script === "sup" ? "^" : "_"}(${text})` : text;
    })
    .join("")
    .replace(angle ? /\^\([0oO]\)/g : /(?<=[\d.]\d|\))\^\(0\)|\^\([oO]\)/g, "°")
    .replace(/([\^_])\((\w)\)(?!\d)/g, "$1$2"); // "log_(3)9" is no "log_39"
  return plain.includes("||") ? inPairs(plain) : plain;
}
