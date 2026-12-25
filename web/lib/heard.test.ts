import assert from "node:assert/strict";
import { before, test } from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { boxesOf } from "../../core/boxes.ts";
import { applyFix } from "../../core/fix.ts";
import { review, say, sayMath, startSpeech } from "../../core/listen.ts";
import { readDocx } from "../../core/read-docx.ts";
import { makeDocx, p, run } from "../../core/sample.ts";
import { NotReadable } from "../../core/text.ts";
import type { Block, TableBlock, TextBlock } from "../../core/types.ts";
import { writeDocx } from "../../core/write-docx.ts";
import { keyOf, listen, numbered } from "./heard.ts";
import { nameOf, type Stop, spoken, spotsIn } from "./line.ts";
import { fromPlain, toMathml, toPlain, typedPlain } from "./plain-math.ts";
import { prepare } from "./sample.ts";

before(() => startSpeech());

type Reviewed = ReturnType<typeof review>["blocks"][number];
const text = (text: string) => ({ type: "text", text }) as const;
const blank = (n: number, raw = "________") => ({ type: "blank", raw, n }) as const;
const line = (over: Partial<TextBlock>): TextBlock => ({
  kind: "paragraph",
  level: 0,
  list: null,
  title: false,
  parts: [],
  ...over,
});
const reviewed = (blocks: Block[]) => review({ lang: "en", blocks, lost: [], elsewhere: [] }).blocks;
const stopsOf = (sheet: Reviewed[], i: number, given: boolean) =>
  listen(
    i,
    sheet[i].block,
    sheet[i].problems.filter(({ code }) => code !== "blank"),
    boxesOf(sheet.map(({ block }) => block)),
    given,
  );
/**
 * What is heard, with ... where something is missing without a word, <around words> that do not help, and [the box] where the
 * student types.
 */
const shape = (stops: Stop[]) =>
  stops.map(({ pieces }) =>
    pieces
      .map(({ text, spot, box }) =>
        text.replace(/^(\s*)([^]*)$/, box ? "$1[$2]" : !spot ? "$&" : text.trim() ? "$1<$2>" : "$1..."),
      )
      .join(""),
  );
/** The second of two lines. The first is a heading, so a bold line can be one too. */
const heard = (block: Block, given = false) =>
  shape(stopsOf(reviewed([line({ kind: "heading", level: 1, parts: [text("Title")] }), block]), 1, given));

test("cutting a line never changes what the engine says, and every spot is in it once", () => {
  const cell = (...parts: TextBlock["parts"]) => (parts.length ? [line({ parts })] : []);
  const inner: TableBlock = {
    kind: "table",
    header: true,
    merged: false,
    rows: [
      [cell(text("Up")), cell(text("Down"))],
      [cell(), cell(text("5"))],
    ],
  };
  const hard: Block[] = [
    line({ parts: [text("8 + "), blank(1, "□"), text(" = 10")] }),
    line({
      parts: [
        text("Solve "),
        {
          type: "math",
          mathml: "<math><mi>x</mi><mo>=</mo><mtext>blank</mtext></math>",
          problems: ["a part that cannot be read"],
        },
      ],
      answer: 3,
    }),
    line({ parts: [text("Circle the red one on the right of the hundred red dots.")] }),
    {
      ...inner,
      header: false,
      names: 0,
      rows: [
        [cell(text("Day")), [inner]],
        [cell(text("Mon"), blank(2)), cell()],
      ],
    },
  ];
  const sample = review(readDocx(makeDocx(), DOMParser as never)).blocks;
  assert.ok(sample.length > 10);
  for (const sheet of [sample, reviewed(hard)]) {
    const boxes = boxesOf(sheet.map(({ block }) => block));
    const answers = [...boxes.values()].flat().length;
    const problems = sheet.flatMap(({ problems }) => problems.filter(({ code }) => code !== "blank")).length;
    for (const given of [false, true]) {
      const lines = sheet.map((_, i) => stopsOf(sheet, i, given));
      assert.deepEqual(
        lines.map((stops) => stops.map(({ pieces }) => spoken(pieces)).join("\n")),
        sheet.map(({ block }) => say(block, given ? { boxes } : {})),
      );
      const keys = spotsIn(lines.flat()).map(({ key }) => key);
      assert.deepEqual([keys.length, new Set(keys).size], [problems + (given ? 0 : answers), keys.length]);
      assert.equal(lines.flat().flatMap(({ pieces }) => pieces.filter(({ box }) => box)).length, given ? answers : 0);
    }
  }
});

test("nothing is said for a blank, and then its box is heard with its name", () => {
  const block = line({ parts: [text("x = "), blank(3), text(" or x = "), blank(4)] });
  assert.deepEqual(heard(block), ["x equals... or x equals..."]);
  assert.deepEqual(heard(block, true), [
    "x equals [Blank 1 of 2, after x equals, edit] or x equals [Blank 2 of 2, after or x equals, edit]",
  ]);
});

test("a spot has the words it is about, wherever they are typed", () => {
  assert.deepEqual(heard(line({ parts: [text("Use the red line in the graph on the right to find it.")] })), [
    "Use the <red line> in the <graph on the right> to find it.",
  ]);
  assert.deepEqual(heard(line({ parts: [text("Solve x"), { ...text("2"), script: "sup" }, text(" - 5x + 6 = 0.")] })), [
    "Solve <x2 - 5x plus 6 equals 0>.",
  ]);
  assert.deepEqual(heard(line({ parts: [{ ...text("Part B"), bold: true }] })), ["...Part B"]);
});

test("a table is heard row by row, with a spot for each empty cell and for the picture in a cell", () => {
  const image = { type: "image", alt: "", name: "p", src: "data:image/png;base64,AA==", decorative: false } as const;
  const cell = (words: string) => [line({ parts: [text(words)] })];
  const table: Block = {
    kind: "table",
    header: true,
    merged: false,
    rows: [
      [cell("Time"), cell("Photo")],
      [[], [line({ kind: "picture", parts: [image] })]],
    ],
  };
  assert.deepEqual(heard(table), [
    "table with 2 rows and 2 columns",
    "row 1, column 1, Time, column 2, Photo",
    "row 2, Time, column 1, <blank>, Photo, column 2, <graphic>",
  ]);
  assert.deepEqual(heard(table, true), [
    "table with 2 rows and 2 columns",
    "row 1, column 1, Time, column 2, Photo",
    "row 2, Time, column 1, [Time, table 1, row 2, edit, multi line], Photo, column 2, <graphic, Picture with no description>",
  ]);
});

test("the name of a spot starts with its words, and says what is wrong and where", () => {
  const sheet = reviewed([line({ parts: [text("Trace the red line. "), blank(1)] }), line({ parts: [text("Why?")], answer: 1 })]);
  assert.deepEqual(sheet.flatMap((_, i) => spotsIn(stopsOf(sheet, i, false))).map(nameOf), [
    "red line, Needs color to follow, line 1",
    "Blank, not heard, line 1",
    "Room for an answer, not heard, line 2",
  ]);
  const [header] = review({ lang: "en", blocks: [], lost: [], elsewhere: [["header", "Name: ____"]] }).file;
  assert.equal(nameOf({ key: "", path: [], problem: header, said: "" }), "Not heard, in the file's header");
});

test("the same math twice on one line is two spots, and each keeps its key when the other one is mended", () => {
  const sheet = { lang: "en", blocks: [line({ parts: [text("Is x^2 = 9 the same as x^2 = 9?")] })], lost: [], elsewhere: [] };
  const [{ block, problems }] = numbered(review(sheet), []).blocks;
  const stops = listen(0, block, problems, new Map(), false);
  assert.deepEqual(shape(stops), ["Is <x 2 equals 9> the same as <x 2 equals 9>?"]);
  const keys = spotsIn(stops).map(({ key }) => key);
  assert.equal(keys[0], "0 typed-math  x^2 = 9"); // as in the worksheets that were kept before there was a number
  for (const [i, { part, found, from }] of problems.entries()) {
    const fix = { kind: "equation", part: part!, mathml: "<mi>y</mi>", found, from } as const;
    const [after] = numbered(review(applyFix(sheet, [0], fix)), [{ path: [0], fix, problem: problems[i] }]).blocks;
    assert.deepEqual(
      after.problems.map((problem) => keyOf(0, problem)),
      [keys[1 - i]],
    );
  }
  // Signs come twice as well.
  const [signs] = numbered(
    review({ ...sheet, blocks: [line({ parts: [text("Is ~p true? "), blank(1), text(" Is ~q true? "), blank(2)] })] }),
    [],
  ).blocks;
  assert.deepEqual(
    signs.problems.filter(({ code }) => code === "sign").map((problem) => keyOf(0, problem)),
    ["0 sign  ~", "0 sign  ~ 1"],
  );
});

test("a line that did not change keeps its stops, so a fix in a long worksheet stays quick", () => {
  const [one] = reviewed([line({ parts: [text("Read this.")] })]);
  assert.equal(stopsOf([one], 0, false), stopsOf([one], 0, false));
});

test("the sample shows every kind of spot, in the order of the page, and each one can be mended", () => {
  globalThis.DOMParser = DOMParser as never;
  const { rows, page } = prepare(makeDocx());
  assert.deepEqual(
    rows.map(({ code }) => code),
    ["typed-math", "fake-heading", "picture-no-description", "needs-colour", "equation-picture"],
  );
  assert.match(page, /^<!doctype html>/i);
});

test("math typed as plain text starts from the teacher's own characters", () => {
  assert.equal(typedPlain([text("Solve x"), { ...text("2"), script: "sup" }, text(" - 5x + 6 = 0.")]), "x^2 - 5x + 6 = 0");
});

const said = (latex: string) => sayMath(toMathml(latex));

test("an equation is heard as it was typed, also where MathLive leaves a sign out", () => {
  for (const [plain, words] of [
    ["x != 3", "x is not equal to 3"],
    ["x ≠ 3", "x is not equal to 3"],
    ["x² + 1", "x squared plus 1"],
    ["m⁻¹", "m to the negative 1 power"],
    ["f'(x)", "f prime of x"],
    ["f''(x)", "f double prime of x"],
    ["f_1", "f sub 1"],
    ["f(x) = x^2", "f of x equals x squared"],
    ["v = d/t", "v equals d over t"],
    ["root(3)(27)", "the cube root of 27"],
    ["2 x/3", "2 x over 3"],
    ["2 1/3", "2 and one third"],
    ["a <=> b", "a left right double arrow b"],
    ["∠ABC = 90°", "angle A B C equals 90 degrees"],
    ["[2, 5)", "open bracket 2 comma 5 close paren"],
    ["(a, b]", "open paren a comma b close bracket"],
    ["{x | x > 3}", "the set of all x such that x is greater than 3"],
    ["lim_(x->0) x", "lim over x right arrow 0 of x"],
    ["7 mod 3", "7 mod 3"],
    ["x^{2} + 1", "x squared plus 1"],
  ])
    assert.equal(said(fromPlain(plain)), words, plain);
  for (const [latex, words] of [
    ["\\overline{AB}", "the line segment A B"],
    ["x\\not=3", "x is not equal to 3"],
    ["\\overrightarrow{AB}", "A B right arrow"],
    ["30^{\\circ}", "30 degrees"],
    ["1{,}000", "1 comma 000"],
    ["\\int_0^1x\\differentialD x", "the integral from 0 to 1 of x d x"],
  ])
    assert.equal(said(latex), words, latex);
});

test("an equation that would lose something on the way is refused with a reason", () => {
  for (const latex of [
    "\\underline{x}",
    "\\ce{H2O}",
    "\\overparen{AB}",
    "x\\not\\le3",
    "\\phantom{x}y",
    "\\limsup x",
    "\\mathring{A}",
    "\\dddot{x}",
  ])
    assert.throws(
      () => toMathml(latex),
      (why) => why instanceof NotReadable && /would be lost on the student page/.test(why.message),
      latex,
    );
  for (const latex of ["\\frac{}{2}", "1+\\sqrt{}", "x^", "x=_{}", "\\frac{\\placeholder{}}{2}"])
    assert.throws(() => toMathml(latex), /empty box/, latex);
});

test("an equation sounds the same after a trip from the formula field to plain text", () => {
  for (const latex of [
    "x^{2}-5x+6=0",
    "f'(x)=2x",
    "f^{\\doubleprime}(x)",
    "\\overline{AB}",
    "\\vec{v}+1",
    "\\left\\{1,2\\right\\}",
    "x\\ne3",
    "x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}",
    "2\\sqrt[3]{\\frac{x+1}{2}}+1",
    "a_{1}+a_{2}",
    "12\\div 4\\le 3\\times 4",
    "\\left|x\\right|\\ne 2\\pi r",
  ]) {
    assert.equal(said(fromPlain(toPlain(latex))), said(latex));
  }
  assert.equal(toPlain("x^{2}-5x+6=0"), "x^2-5x+6=0");
  for (const text of ['"', '"cm', "\\", "{1,2\\}"]) assert.equal(typeof fromPlain(text), "string"); // these sent MathLive round in circles
});

test("an equation sounds the same in the copy of the Word file, where it is Word's own math", () => {
  const typed = [
    "x^{2}-5x+6=0",
    "f'(x)=2x",
    "x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}",
    "2\\sqrt[3]{\\frac{x+1}{2}}+1",
    "\\left|x\\right|\\ne 2\\pi r",
    "a_{1}^{2}+a_{2}",
    "\\sin^{2}x+\\cos^{2}x=1",
    "\\log_{2}8=3",
    "\\lim_{x\\to 0}\\frac{\\sin x}{x}",
    "\\sum_{i=1}^{n}i^2=55",
    "\\int_0^1x^2dx",
    "\\begin{cases}x=1\\\\y=2\\end{cases}",
    "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}",
    "\\binom{n}{k}",
    "\\left\\{1,2\\right\\}",
    "\\left[2,5\\right)",
    "\\overline{AB}",
    "\\vec{v}+1",
    "30^{\\circ}",
    "\\angle ABC",
    "2\\frac{1}{3}",
    "\\text{area}=\\frac12bh",
    "x\\in A\\cup B",
    "1{,}000",
    "n!",
    "3\\%",
  ];
  const { bytes, left } = writeDocx(
    makeDocx(typed.map(() => p(run("y = 2"))).join("")),
    typed.map((latex, i) => ({ path: [i], fix: { kind: "equation", part: 0, mathml: toMathml(latex) } })),
    DOMParser as never,
  );
  assert.deepEqual(left, []);
  for (const [i, block] of readDocx(bytes, DOMParser as never).blocks.entries())
    assert.deepEqual(
      (block as TextBlock).parts.map((part) => part.type === "math" && sayMath(part.mathml)),
      [said(typed[i])],
      typed[i],
    );
});
