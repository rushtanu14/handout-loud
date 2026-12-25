import assert from "node:assert/strict";
import { before, test } from "node:test";
import { DOMParser } from "@xmldom/xmldom";
import { type Box, boxesOf } from "../../core/boxes.ts";
import { applyFix } from "../../core/fix.ts";
import { startSpeech } from "../../core/listen.ts";
import { readDocx } from "../../core/read-docx.ts";
import { image, makeDocx, p, run } from "../../core/sample.ts";
import type { Step } from "./desk.ts";
import {
  boxesIn,
  echo,
  inTheDark,
  lineBefore,
  nextBox,
  type Place,
  questionFor,
  questionsOf,
  readOn,
  stopsOf,
  whatYouDid,
  wordsFor,
} from "./walk.ts";

before(() => startSpeech());

const PICTURE = p(image(1, "Picture 1", 4, 3, "Two straight lines start at 0."));
const row = (...cells: string[]) => `<w:tr>${cells.map((cell) => `<w:tc>${p(run(cell))}</w:tc>`).join("")}</w:tr>`;
const TABLE = `<w:tbl>${row("Time", "Up", "Down")}${row("1", "", "")}${row("2", "", "")}</w:tbl>`;

/** A worksheet with these lines, and what can be asked about it. */
function open(...lines: string[]) {
  const { blocks } = readDocx(
    makeDocx(lines.map((line) => (line.startsWith("<") ? line : p(run(line)))).join("")),
    DOMParser as never,
  );
  const boxes = boxesOf(blocks);
  return { blocks, boxes: [...boxes.values()].flat(), stops: stopsOf(blocks, boxes), questions: questionsOf(blocks, boxes) };
}
/** Where a walk is: the line, and in brackets which of its boxes. */
const where = ({ stop, box }: Place) => stop.id + (box ? ` (${boxesIn(stop).indexOf(box) + 1})` : "");

test("reading on goes through every line and every box, and then there is nothing more", () => {
  const { stops } = open("Speed", "1. It moves ____ meters in ____ seconds.", TABLE);
  const walk: string[] = [];
  for (let at: Place | undefined = { stop: stops[0] }; at && walk.length < 20; at = readOn(stops, at)) walk.push(where(at));
  assert.deepEqual(walk, ["1", "2", "2 (1)", "2 (2)", "3", "3.1", "3.2", "3.2 (1)", "3.2 (2)", "3.3", "3.3 (1)", "3.3 (2)"]);
  const back = [{ stop: stops[2], box: undefined }, { stop: stops[1], box: boxesIn(stops[1])[1] }, { stop: stops[0] }];
  assert.deepEqual(
    back.map((at) => where(lineBefore(stops, at))),
    ["2", "1", "1"],
  );
});

test("there is no stop where nothing is said, such as at a picture for decoration", () => {
  const sheet = applyFix(readDocx(makeDocx(PICTURE + p(run("1. How far is it?"))), DOMParser as never), [0], {
    kind: "decorative",
    part: 0,
  });
  assert.deepEqual(
    stopsOf(sheet.blocks, boxesOf(sheet.blocks)).map(({ id }) => id),
    ["2"],
  );
});

test("Tab goes through the boxes of one question, and then there is only the light", () => {
  const { stops, questions } = open("Name: ____", "1. It moves ____ meters.", "It takes ____ seconds.", "2. How far is it? ____");
  const tab = (at: Place | undefined, step: 1 | -1) => at && nextBox(stops, questions, at, step);
  const first = tab({ stop: stops[1] }, 1);
  const second = tab(first, 1);
  assert.deepEqual(
    [first, second].map((at) => where(at!)),
    ["2 (1)", "3 (1)"],
  );
  assert.deepEqual([tab(second, 1), tab(first, -1), tab({ stop: stops[2] }, -1)], [undefined, undefined, undefined]);
  assert.equal(where(tab(second, -1)!), "2 (1)");
  const name = tab({ stop: stops[0] }, 1)!;
  assert.deepEqual([where(name), tab(name, 1)], ["1 (1)", undefined]); // a line for the name is no question
});

test("a key says what came into the box, or what went out of it", () => {
  const said = Object.entries({
    "1": "1",
    " ": "space",
    ".": "dot",
    ",": "comma",
    "-": "dash",
    "(": "left paren",
    "?": "question mark",
    "\n": "new line",
    x: "x",
  });
  assert.deepEqual(
    said.map(([key]) => echo("ab", `ab${key}`)),
    said.map(([, words]) => words),
  );
  assert.equal(echo("1.5", "1."), "5");
  assert.equal(echo("ab", "abb"), "b");
  assert.equal(echo("", "1.5 meters"), "1.5 meters"); // pasted
});

test("a question goes from its picture or its number to its last box", () => {
  const found = (...lines: string[]) =>
    open(...lines).questions.map(({ name, from, to, boxes }) => `${name}: ${from}-${to}, ${boxes.length}`);
  assert.deepEqual(found("Name: ____ Date: ____", PICTURE, "1. Use the graph.", "Speed: ____ m/s", "2. Explain why.", "", ""), [
    "question 1: 1-3, 1",
    "question 2: 4-4, 1",
  ]);
  assert.deepEqual(
    found("1. Read the graph.", "a) How high is it? ____", "b) How far is it? ____", "Bonus: Which one is faster? ____"),
    ["question 1: 0-2, 2", "the bonus question: 3-3, 1"],
  );
  assert.deepEqual(found("What is a force? ____", "Fill in the table.", TABLE), ["line 1: 0-0, 1", "line 3: 2-2, 4"]);
  // What comes after the last question is no part of it.
  assert.deepEqual(found("1. How far is it? ____", "Complete the sentences.", "The sun is a ____."), [
    "question 1: 0-0, 1",
    "line 3: 2-2, 1",
  ]);
  assert.deepEqual(found("1. What is rain?", "The sun is a ____.", "Ice is ____ water."), ["line 2: 1-1, 1", "line 3: 2-2, 1"]);
});

test("a picture is described for the question next to it that speaks of one, or else for the next one with a number", () => {
  const ask = (picture: number, ...lines: string[]) => {
    const { blocks, questions } = open(...lines);
    return questionFor(blocks, questions, picture);
  };
  assert.equal(
    ask(1, "1. How long is it? ____", PICTURE, "2. Name a unit. ____", "3. Which line in the graph is red? ____"),
    "3. Which line in the graph is red?",
  );
  assert.equal(ask(1, "1. Look at the graph below. ____", PICTURE, "2. Name a unit. ____"), "1. Look at the graph below.");
  assert.equal(
    ask(0, PICTURE, "2. Name a unit. ____", "3. Why? ____", "4. How? ____", "5. Who? ____", "6. Use the graph. ____"),
    "2. Name a unit.",
  ); // the graph of question 6 is another one
  assert.equal(ask(0, PICTURE, "Forces", "Mass: ____"), undefined);
  assert.equal(ask(0, PICTURE, p(run("Part B"), '<w:pStyle w:val="Heading2"/>'), "1. What is mass? ____"), undefined); // a question of the next part
  assert.equal(
    ask(
      0,
      `<w:tbl><w:tr><w:tc>${p(run("1. Name this cloud. ____"))}</w:tc><w:tc>${PICTURE}</w:tc></w:tr></w:tbl>`,
      "2. Use the graph. ____",
    ),
    undefined,
  );
});

test("a question with something silent in it is not for the dark", () => {
  const { questions } = open(PICTURE, "1. How fast is it? ____", "2. How far is it? ____");
  const names = (silent: number[]) => inTheDark(questions, silent).map(({ name }) => name);
  assert.deepEqual([names([]), names([0]), names([-1, 2])], [["question 1", "question 2"], ["question 2"], ["question 1"]]);
});

test("the words to change are the ones about the picture, unless a later change to its line stands on them", () => {
  const [question] = open(PICTURE, "1. How fast is the red line? ____", "2. How far is it? ____").questions;
  const step = (line: number, fix: Step["fix"]): Step => ({ path: [line], fix, problem: { code: "needs-colour", why: "" } });
  const describe = step(0, { kind: "describe", part: 0, text: "Two lines." });
  const reword = step(1, { kind: "reword", part: 0, text: "1. How fast is the steep line?" });
  const box: Step = { path: [0], fix: { kind: "answer-space", lines: 1 } }; // not a spot, so it stands on nothing
  assert.equal(wordsFor(question, [describe, reword, box]), describe);
  assert.equal(wordsFor(question, [describe, reword, step(0, null)]), reword);
  assert.equal(wordsFor(question, [step(2, reword.fix), step(1, null)]), undefined); // the words of another question
});

test("once the light is on, it only says what is true", () => {
  const { blocks, boxes, questions } = open(
    "Name: ____",
    PICTURE,
    "1. How fast is the cart in the graph? ____ m/s or ____ km/h",
    "2. How far is it? ____",
  );
  const [name, first, second, third] = boxes;
  const did = (...boxes: Box[]) => whatYouDid(blocks, questions, new Map(boxes.map(({ name }) => [name, "3"])));
  assert.equal(did(), undefined);
  assert.equal(did(first, second), "You answered question 1 without seeing the graph.");
  assert.equal(did(first), "You filled 1 box without seeing the page.");
  assert.equal(did(third), "You answered question 2 without seeing the page.");
  assert.equal(did(first, second, third), "You filled 3 boxes without seeing the page.");
  assert.equal(did(name), "You filled 1 box without seeing the page.");
});
