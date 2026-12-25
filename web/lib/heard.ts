// Cuts what is heard on every line where the page has something else to show: domes where a blind student misses something, or a
// box to type in.
import type { Box, Boxes } from "../../core/boxes.ts";
import { hear, type review, sayWords } from "../../core/listen.ts";
import type { Block, Part, Path, Problem, Sound, TextBlock } from "../../core/types.ts";
import type { Step } from "./desk.ts";
import type { Piece, Spot, Stop } from "./line.ts";

export { sayWords };

/**
 * Two problems are the same spot when they are about the same words or picture, even after another fix moved them. Only the start
 * says which line it is.
 */
export const keyOf = (line: number, { code, at, id, found, part, nth }: Problem) =>
  [line, code, at?.slice(1), id ?? found ?? part].join(" ") + (nth ? ` ${nth}` : "");

/**
 * Counts the problems with the same words on one line, such as the same math twice. What is mended keeps its number, so the
 * others keep theirs.
 */
export function numbered({ blocks, file }: ReturnType<typeof review>, steps: Step[]): ReturnType<typeof review> {
  const taken = new Set(steps.flatMap(({ path: [line = -1], problem, fix }) => (problem && fix ? [keyOf(line, problem)] : [])));
  const count = (line: number, problems: Problem[]) =>
    problems.map((problem) => {
      let one = problem;
      while (taken.has(keyOf(line, one))) one = { ...one, nth: (one.nth ?? 0) + 1 };
      taken.add(keyOf(line, one));
      return one;
    });
  return { blocks: blocks.map((one, i) => ({ ...one, problems: count(i, one.problems) })), file: count(-1, file) };
}

const lettersOf = (part: Part) => (part.type === "text" ? part.text : part.type === "blank" ? part.raw : "");
/** The letters from the start of one part to the start of another. Pictures and equations have none. */
const reach = (parts: Part[], from: number, to = from + 1) =>
  [from, to].map((k) => parts.slice(0, k).map(lettersOf).join("").length) as [number, number];

/** Where the words of a problem stand. They start in its part, and may go on in the next ones. */
function wordsOf(parts: Part[], { part = 0, from: into = 0, found = "" }: Problem): [number, number] {
  const text = parts.map(lettersOf).join("");
  const [start, to] = reach(parts, part);
  const from = start + into;
  const first = text.indexOf(found, from);
  let at = first;
  while (at > from && /[\p{L}\p{N}]/u.test(text[at - 1])) at = text.indexOf(found, at + 1); // "red", but not in "hundred"
  if (at < 0) at = first;
  return at < 0 ? [from, to] : [at, at + found.length];
}

/** The block itself, and in a table every line, every table and every empty cell in it, with the way to each. */
function* allIn(block: Block, path: Path): Generator<[path: Path, thing: Block | []]> {
  yield [path, block];
  if (block.kind !== "table") return;
  for (const [r, row] of block.rows.entries()) {
    for (const [c, cell] of row.entries()) {
      if (!cell.length) yield [[...path, r, c], cell as []];
      for (const [k, inner] of cell.entries()) yield* allIn(inner, [...path, r, c, k]);
    }
  }
}

/** The spots of one line or cell: what the teacher has to mend, and where the student has to answer. */
function spotsAt(path: Path, thing: Block | [], problems: Problem[], boxes: Boxes): Spot[] {
  const [line, ...at] = path;
  const parts = "parts" in thing ? thing.parts : [];
  const wrong = problems
    .filter((problem) => (problem.at ?? [line]).join() === path.join())
    .map((problem): Spot => {
      const where = problem.found
        ? { letters: wordsOf(parts, problem) }
        : problem.part !== undefined
          ? { part: problem.part }
          : at.length && parts.length
            ? { letters: reach(parts, 0, parts.length) }
            : {};
      return { key: keyOf(line, problem), path, problem, said: "", ...where };
    });
  const answers = (key: object, name: string, where: Partial<Spot> = {}) =>
    (boxes.get(key) ?? []).map((box, nth): Spot => ({
      key: [line, at, name, nth].join(" "),
      path,
      box,
      said: "",
      ...where,
      ...(name === "equation" && { nth }),
    }));
  return [
    ...wrong,
    ...parts.flatMap((part, k) =>
      part.type === "blank"
        ? answers(part, `blank ${part.n}`, { part: k, letters: reach(parts, k) })
        : answers(part, "equation", { part: k }),
    ),
    ...answers(thing, "answer"),
  ];
}

/**
 * Cuts a sound at the letters where a spot starts or ends. `start` is where its part starts. Where the words before that place
 * cannot be told apart, it stays whole.
 */
function* cut(sound: Sound, start: number, letters: string, edges: number[]): Generator<Sound> {
  let rest = sound;
  for (const edge of edges.sort((a, b) => a - b)) {
    if (edge <= start + rest.from! || edge >= start + rest.to!) continue;
    const before = sayWords(letters.slice(start + rest.from!, edge));
    const lead = rest.text.search(/\S|$/);
    if (!rest.text.startsWith(before, lead)) continue;
    const length = before ? lead + before.length : 0;
    yield { ...rest, text: rest.text.slice(0, length), to: edge - start };
    rest = { ...rest, text: rest.text.slice(length), from: edge - start };
  }
  yield rest;
}

const known = new WeakMap<Block, Map<string, Stop[]>>();

/**
 * One line of the worksheet as its stops. `boxes` are the answer boxes of the student page. They are heard once the teacher has
 * `given` them, and until then every one of them is a spot.
 */
export function listen(line: number, block: Block, problems: Problem[], boxes: Boxes, given: boolean): Stop[] {
  // A fix leaves the other lines as they were. Giving back the same stops for them keeps a long worksheet quick.
  if (!known.has(block)) known.set(block, new Map());
  const lines = known.get(block)!;
  const names = Array.from(allIn(block, [line]), ([, thing]) =>
    [thing, ...("parts" in thing ? thing.parts : [])].map((key) => boxes.get(key)),
  );
  const key = JSON.stringify([line, problems, given, names]);
  if (!lines.has(key)) lines.set(key, stopsOf(line, block, problems, boxes, given));
  return lines.get(key)!;
}

function stopsOf(line: number, block: Block, problems: Problem[], boxes: Boxes, given: boolean): Stop[] {
  const places = new Map(
    Array.from(allIn(block, [line]), ([path, thing]) => {
      const { missing = [], there = [] } = Object.groupBy(spotsAt(path, thing, problems, boxes), ({ box }) =>
        given && box ? "there" : "missing",
      );
      return [path.join(), { thing, missing, there }];
    }),
  );
  const left = new Set([...places.values()].flatMap(({ missing }) => missing));
  const rows: Piece[][] = [[]];
  function add(text: string, spot?: Spot, box?: Box) {
    if (spot && !box) (left.delete(spot), (spot.said += text));
    const last = rows.at(-1)!.at(-1);
    if (last && !box && !last.box && last.spot === spot) last.text += text;
    else rows.at(-1)!.push({ text, ...(spot && { spot }), ...(box && { box }) });
  }
  /** Spots without words of their own, such as a line that only looks like a heading, or the room for an answer. */
  const addSilent = (spots: Spot[], which: (spot: Spot) => boolean = () => true) =>
    spots.filter((spot) => left.has(spot) && which(spot)).forEach((spot) => add("", spot));

  let here = places.get("")!;
  for (const sound of hear(block, given ? { boxes } : {})) {
    const place = places.get([line, ...(sound.at ?? [])].join())!;
    const { thing, missing, there } = place;
    if (place !== here) {
      if (here && !("rows" in here.thing)) addSilent(here.missing);
      here = place;
      if ("parts" in thing)
        addSilent(
          missing,
          ({ problem, part, letters }) => !!problem && problem.code !== "no-box" && part === undefined && !letters,
        ); // a missing box comes after the words
    }
    if ("rows" in thing && sound.text.startsWith("\n")) {
      addSilent(missing);
      rows.push([]);
      add(sound.text.slice(1));
    } else if (sound.box) {
      add(
        sound.text,
        there.find(({ box }) => box === sound.box),
        sound.box,
      );
    } else if (sound.from !== undefined) {
      const { parts } = thing as TextBlock;
      const [start] = reach(parts, sound.part!);
      for (const { text, from, to } of cut(
        sound,
        start,
        parts.map(lettersOf).join(""),
        missing.flatMap(({ letters = [] }) => letters),
      )) {
        add(
          text,
          missing.find(
            ({ part, letters }) => part === undefined && letters && letters[0] < start + to! && letters[1] > start + from!,
          ),
        );
      }
    } else if (sound.part !== undefined) {
      const own = missing.filter(({ part }) => part === sound.part);
      const whole = own.find(({ nth }) => nth === undefined);
      const blanks = own.filter(({ nth }) => nth !== undefined);
      const words = sound.text.split(/\b(blank)\b/); // the word the voice has for a blank in an equation, and what stands around it
      if (blanks.length && words.length === 2 * blanks.length + 1)
        words.forEach((text, k) => (text || k % 2) && add(text, k % 2 ? blanks[(k - 1) / 2] : whole));
      else add(sound.text, whole ?? blanks[0]);
      addSilent(own);
    } else add(sound.text, Array.isArray(thing) ? missing[0] : undefined);
  }
  addSilent([...left]);
  return rows.map((pieces, k) => ({ id: k ? `${line + 1}.${k}` : `${line + 1}`, line, ...(k > 0 && { row: k - 1 }), pieces }));
}
