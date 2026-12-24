import assert from "node:assert/strict";
import { before, test } from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { boxesOf } from "../../core/boxes.ts";
import { review, say, sayMath, startSpeech } from "../../core/listen.ts";
import { readDocx } from "../../core/read-docx.ts";
import { makeDocx, p, run } from "../../core/sample.ts";
import { flatText, NotReadable } from "../../core/text.ts";
import type { Block, TableBlock, TextBlock } from "../../core/types.ts";
import { writeDocx } from "../../core/write-docx.ts";
import { align, mark } from "./align.ts";
import { pieces } from "./heard.ts";
import { answerLine, spoken } from "./line.ts";
import { fromPlain, toMathml, toPlain, typedPlain } from "./plain-math.ts";
import { prepare } from "./sample.ts";

before(() => startSpeech());

const same = (text: string) => text.replace(/\s+/g, " ").replace(/ ([.,;:?!])/g, "$1").trim();
const line = (over: Partial<TextBlock>): TextBlock => ({ kind: "paragraph", level: 0, list: null, title: false, parts: [], ...over });
const shape = (block: Block, page: boolean, { problems } = review({ lang: "en", blocks: [line({ kind: "heading", level: 1, parts: [{ type: "text", text: "Title" }] }), block], lost: [], elsewhere: [] }).blocks[1]) =>
  pieces(block, problems, page ? boxesOf([block]) : undefined).map((piece) => (piece.kind === "words" ? piece.text : piece.kind === "break" ? "/" : piece.box ? `[${piece.box}]` : piece.silent ? "..." : "!"));

test("cutting a line at its silent places never changes what the engine says", () => {
  const { blocks } = review(readDocx(makeDocx(), DOMParser as never));
  assert.ok(blocks.length > 10);
  const cell = (...parts: TextBlock["parts"]) => (parts.length ? [line({ parts })] : []);
  const text = (text: string) => ({ type: "text", text }) as const;
  const inner: TableBlock = { kind: "table", header: true, merged: false, rows: [[cell(text("Up")), cell(text("Down"))], [cell(), cell(text("5"))]] };
  const hard: Block[] = [
    line({ parts: [text("8 + "), { type: "blank", raw: "□", n: 1 }, text(" = 10")] }),
    line({ parts: [text("Solve "), { type: "math", mathml: "<math><mi>x</mi><mo>=</mo><mtext>blank</mtext></math>", problems: ["a part that cannot be read"] }], answer: 3 }),
    { ...inner, header: false, names: 0, rows: [[cell(text("Day")), [inner]], [cell(text("Mon"), { type: "blank", raw: "____", n: 2 }), cell()]] },
  ];
  for (const sheet of [blocks, review({ lang: "en", blocks: hard, lost: [], elsewhere: [] }).blocks]) {
    for (const boxes of [undefined, boxesOf(sheet.map(({ block }) => block))]) {
      for (const { block, problems } of sheet) assert.equal(same(spoken(pieces(block, problems, boxes))), same(say(block, { boxes })));
    }
  }
});

test("a blank is a gap before the fix and a labelled box after it", () => {
  const blank = (n: number) => ({ type: "blank", raw: "________", n }) as const;
  const block = line({ parts: [{ type: "text", text: "x = " }, blank(3), { type: "text", text: " or x = " }, blank(4)] });
  assert.deepEqual(shape(block, false), ["x equals", "...", "or x equals", "..."]);
  assert.deepEqual(shape(block, true), ["x equals", "[Blank 1, after x equals, edit]", "or x equals", "[Blank 2, after or x equals, edit]"]);
  assert.deepEqual(shape(line({ parts: [{ type: "text", text: "8 + " }, { type: "blank", raw: "□", n: 1 }, { type: "text", text: " = 10" }] }), false), ["8 plus white square", "!", "equals 10"]); // a drawn square is not silent
});

test("a gap sits right after the words it is about, and before a line that only looks like a heading", () => {
  assert.deepEqual(shape(line({ parts: [{ type: "text", text: "Use the red line in the graph on the right to find it." }] }), false), ["Use the red line", "!", "in the graph on the right", "!", "to find it."]);
  assert.deepEqual(shape(line({ parts: [{ type: "text", text: "Part B", bold: true }] }), false), ["!", "Part B"]);
});

test("empty table cells become boxes, and a picture inside a cell keeps its gap", () => {
  const image = { type: "image", alt: "", name: "p", src: "data:image/png;base64,AA==", decorative: false } as const;
  const cell = (text: string) => [line({ parts: [{ type: "text", text }] })];
  const table: Block = { kind: "table", header: true, merged: false, rows: [[cell("Time"), cell("Photo")], [[], [line({ kind: "picture", parts: [image] })]]] };
  assert.deepEqual(shape(table, true), ["table with 2 rows and 2 columns", "/", "row 1, column 1, Time, column 2, Photo", "/", "row 2, Time, column 1,", "[Answer for table 1, row 2, Time, edit, multi line]", ", Photo, column 2, graphic, Picture with no description", "!"]);
});

test("the first screen's line is the one the engine reads from the sample", () => {
  const { blocks } = review(readDocx(makeDocx(), DOMParser as never));
  const { block, problems } = blocks.find(({ block }) => block.kind !== "table" && block.parts.filter(({ type }) => type === "blank").length === 2 && flatText(block.parts).startsWith("x"))!;
  for (const labelled of [false, true]) assert.deepEqual(pieces(block, problems, labelled ? boxesOf(blocks.map((b) => b.block)) : undefined), answerLine(labelled));
});

test("the sample shows every kind of spot, in the order of the page, and each one can be mended", () => {
  globalThis.DOMParser = DOMParser as never;
  const { rows, page } = prepare(makeDocx());
  assert.deepEqual(rows.map(({ code }) => code), ["typed-math", "fake-heading", "picture-no-description", "needs-colour", "equation-picture", "table-no-header"]);
  assert.match(page, /^<!doctype html>/i);
});

test("each block is matched to the paragraph it was drawn from, whatever stands between them", () => {
  const { blocks } = readDocx(makeDocx(), DOMParser as never);
  const drawn = (text: string, picture = false) => mark({ textContent: text, querySelector: () => picture } as never);
  const own = blocks.map((block) => (block.kind === "picture" ? drawn("", true) : drawn(block.kind === "table" ? block.rows.flat(2).map((b) => flatText((b as TextBlock).parts)).join("") : flatText(block.parts))));
  assert.deepEqual(align(blocks, own).filter((at, i) => at !== i && at !== -1), []);
  const spread = own.flatMap((one) => ["", one]);
  assert.deepEqual(align(blocks, spread).filter((at, i) => at !== 2 * i + 1 && at !== -1), []);
  assert.ok(align(blocks, spread).filter((at) => at !== -1).length > blocks.length / 2);
});

test("math typed as plain text starts from the teacher's own characters", () => {
  const text = (text: string, script?: "sup" | "sub") => ({ type: "text", text, script }) as const;
  assert.equal(typedPlain([text("Solve x"), text("2", "sup"), text(" - 5x + 6 = 0.")]), "x^2 - 5x + 6 = 0");
});

const heard = (latex: string) => sayMath(toMathml(latex));

test("an equation is heard as it was typed, also where MathLive leaves a sign out", () => {
  for (const [plain, words] of [
    ["x != 3", "x is not equal to 3"], ["x ≠ 3", "x is not equal to 3"], ["x² + 1", "x squared plus 1"], ["m⁻¹", "m to the negative 1 power"], ["f'(x)", "f prime of x"], ["f''(x)", "f double prime of x"], ["f_1", "f sub 1"], ["f(x) = x^2", "f of x equals x squared"],
    ["v = d/t", "v equals d over t"], ["root(3)(27)", "the cube root of 27"], ["2 x/3", "2 x over 3"], ["2 1/3", "2 and one third"], ["a <=> b", "a left right double arrow b"], ["∠ABC = 90°", "angle A B C equals 90 degrees"],
    ["[2, 5)", "open bracket 2 comma 5 close paren"], ["(a, b]", "open paren a comma b close bracket"], ["{x | x > 3}", "the set of all x such that x is greater than 3"], ["lim_(x->0) x", "lim over x right arrow 0 of x"], ["7 mod 3", "7 mod 3"], ["x^{2} + 1", "x squared plus 1"],
  ]) assert.equal(heard(fromPlain(plain)), words, plain);
  for (const [latex, words] of [
    ["\\overline{AB}", "the line segment A B"], ["x\\not=3", "x is not equal to 3"], ["\\overrightarrow{AB}", "A B right arrow"], ["30^{\\circ}", "30 degrees"], ["1{,}000", "1 comma 000"], ["\\int_0^1x\\differentialD x", "the integral from 0 to 1 of x d x"],
  ]) assert.equal(heard(latex), words, latex);
});

test("an equation that would lose something on the way is refused with a reason", () => {
  for (const latex of ["\\underline{x}", "\\ce{H2O}", "\\overparen{AB}", "x\\not\\le3", "\\phantom{x}y", "\\limsup x", "\\mathring{A}", "\\dddot{x}"]) assert.throws(() => toMathml(latex), (why) => why instanceof NotReadable && /would be lost on the student page/.test(why.message), latex);
  for (const latex of ["\\frac{}{2}", "1+\\sqrt{}", "x^", "x=_{}", "\\frac{\\placeholder{}}{2}"]) assert.throws(() => toMathml(latex), /empty box/, latex);
});

test("an equation sounds the same after a trip from the formula field to plain text", () => {
  for (const latex of ["x^{2}-5x+6=0", "f'(x)=2x", "f^{\\doubleprime}(x)", "\\overline{AB}", "\\vec{v}+1", "\\left\\{1,2\\right\\}", "x\\ne3", "x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}", "2\\sqrt[3]{\\frac{x+1}{2}}+1", "a_{1}+a_{2}", "12\\div 4\\le 3\\times 4", "\\left|x\\right|\\ne 2\\pi r"]) {
    assert.equal(heard(fromPlain(toPlain(latex))), heard(latex));
  }
  assert.equal(toPlain("x^{2}-5x+6=0"), "x^2-5x+6=0");
  for (const text of ['"', '"cm', "\\", "{1,2\\}"]) assert.equal(typeof fromPlain(text), "string"); // these sent MathLive round in circles
});

test("an equation sounds the same in the copy of the Word file, where it is Word's own math", () => {
  const typed = [
    "x^{2}-5x+6=0", "f'(x)=2x", "x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}", "2\\sqrt[3]{\\frac{x+1}{2}}+1", "\\left|x\\right|\\ne 2\\pi r", "a_{1}^{2}+a_{2}", "\\sin^{2}x+\\cos^{2}x=1", "\\log_{2}8=3", "\\lim_{x\\to 0}\\frac{\\sin x}{x}", "\\sum_{i=1}^{n}i^2=55",
    "\\int_0^1x^2dx", "\\begin{cases}x=1\\\\y=2\\end{cases}", "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}", "\\binom{n}{k}", "\\left\\{1,2\\right\\}", "\\left[2,5\\right)", "\\overline{AB}", "\\vec{v}+1", "30^{\\circ}", "\\angle ABC", "2\\frac{1}{3}", "\\text{area}=\\frac12bh", "x\\in A\\cup B", "1{,}000", "n!", "3\\%",
  ];
  const { bytes, left } = writeDocx(makeDocx(typed.map(() => p(run("y = 2"))).join("")), typed.map((latex, i) => ({ path: [i], fix: { kind: "equation", part: 0, mathml: toMathml(latex) } })), DOMParser as never);
  assert.deepEqual(left, []);
  for (const [i, block] of readDocx(bytes, DOMParser as never).blocks.entries()) assert.deepEqual((block as TextBlock).parts.map((part) => part.type === "math" && sayMath(part.mathml)), [heard(typed[i])], typed[i]);
});
