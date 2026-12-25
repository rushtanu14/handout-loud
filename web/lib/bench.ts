// Everything the page of a worksheet knows and can do. The sheet, the list, the band and the column all show this one state.
import { type MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { boxesOf } from "../../core/boxes.ts";
import { blockAt } from "../../core/fix.ts";
import { groupsOf } from "../../core/groups.ts";
import { review, say } from "../../core/listen.ts";
import { clip } from "../../core/text.ts";
import type { Fix, Path, Problem } from "../../core/types.ts";
import { type Open, setLeft, setSteps, type Step } from "./desk.ts";
import { withSteps } from "./engine.ts";
import { keyOf, listen, numbered } from "./heard.ts";
import { type Spot, spoken, spotsIn } from "./line.ts";
import { isBare, type Missing, missingIn } from "./missing.ts";
import { byKeyboard } from "./motion.ts";
import { play, stop } from "./voice.ts";
import { questionsOf } from "./walk.ts";

export type Bench = ReturnType<typeof useBench>;

/** Where a line stands on the screen, whichever way it is shown. */
export const placeOf = (id: string) => document.querySelector<HTMLElement>(`[data-stop="${id}"]`);
const openStrip = (within: ParentNode = document) => within.querySelector<HTMLElement>("[data-spot][aria-expanded=true]");
/** Questions of one sort look the same: a), b), c) with the same guess, or gaps that are all like "c_t", or all only wide. */
const sortOf = (problem?: Problem) =>
  problem?.code === "gap" ? (problem.found!.includes("_") ? "line" : "space") : problem?.letters?.guess;

/** Changes the page around a line, and keeps the line where it is in the window. A press for a whole pile was at no line. */
export function inPlace(id: string | undefined, change: () => void) {
  const top = () => (id ? placeOf(id)?.getBoundingClientRect().top : undefined);
  const before = top();
  flushSync(change);
  if (before !== undefined) scrollBy({ top: (top() ?? before) - before, behavior: "instant" });
}

/** How tall something can be and still show whole, between whatever covers the top and the bottom of the window. */
export function room(part: Element) {
  const { scrollMarginTop, scrollMarginBottom } = getComputedStyle(part);
  return innerHeight - parseFloat(scrollMarginTop) - parseFloat(scrollMarginBottom);
}

/** Brings a line into view, or the strip of what is in no line. */
export function bringUp(line: HTMLElement | null, smooth = false) {
  if (!line) return;
  // Some worksheets are one big cell of a table, taller than the window. There the open strip counts, or else the top.
  const fits = line.offsetHeight < room(line);
  const strip = fits ? null : openStrip(line);
  // In the list, the form of the line has the focus now. All of it comes up, down to its button, or in a low window at least the
  // field with its hint.
  const focus = document.activeElement!;
  const form = (line.closest("li") ?? line.parentElement!).contains(focus) && !(fits && line.contains(focus)) && focus;
  (strip ?? line).scrollIntoView({
    block: fits || strip ? "nearest" : "start",
    behavior: smooth && !form && !byKeyboard() ? "smooth" : "instant",
  });
  if (form)
    for (const part of [form.closest("form"), form.closest("form > *") ?? form]) part?.scrollIntoView({ block: "nearest" });
}

/** Brings up what is open: its form where that hangs beside the strip, and everywhere else the line of the strip. */
export function bringUpOpen() {
  const strip = openStrip();
  document.querySelector(".column:has(form)")?.scrollTo(0, 9999); // a form that is taller than the column shows its end, where its field is
  bringUp(
    document.querySelector<HTMLElement>(".hung > *") ?? (strip && (strip.closest<HTMLElement>("[data-stop]") ?? strip)),
    true,
  );
}

/** Whether it is about the box of a line. That goes with every other fix of the line, before it or after it. */
export const isBox = ({ fix }: Step) => fix?.kind === "answer-space";
/** The lines a step changed: one, or all that two columns to match have. */
const linesOf = ({ path: [line], problem }: Step) =>
  Array.from({ length: problem?.at ? 1 : (problem?.rows ?? 1) }, (_, k) => line + k);
/** What stands in no line, or stands there no more. */
const spotOf = ({ line, problem }: Missing): Spot => ({
  key: keyOf(line, problem),
  path: line < 0 ? [] : [line],
  problem,
  said: "",
});

/** `finishing`: the student page has every answer box, whether the teacher has pressed the button for them or not. */
export function useBench(open: Open, finishing: boolean) {
  const { worksheet, steps, note } = open;
  const sheet = useMemo(() => withSteps(worksheet, steps), [worksheet, steps]);
  const { blocks, file } = useMemo(() => numbered(review(sheet), steps), [sheet]);
  const boxes = useMemo(() => boxesOf(sheet.blocks), [sheet]);
  const questions = useMemo(() => questionsOf(sheet.blocks, boxes), [sheet]);

  /**
   * What is read, line by line, everything a blind student would miss in it, in two piles, and what else there is to know about
   * the file.
   */
  const { stops, spots, sure, yours, asIs, notes, waiting, given, bare } = useMemo(() => {
    const { missing, asIs, notes } = missingIn(sheet, { blocks, file }, steps);
    const left = new Set(asIs.map(({ line, problem }) => keyOf(line, problem)));
    const isLeft = (i: number, problem: Problem) => left.has(keyOf(i, problem));
    // A box that the teacher gave to a line is in at once. The others wait for the one press.
    const byHand = steps.filter(({ path, fix }) => fix?.kind === "answer-space" && blockAt(sheet, path).answer);
    const given = finishing || steps.some((step) => step.boxes);
    const its = Map.groupBy(missing, ({ line }) => line);
    const stops = blocks.flatMap(({ block }, i) =>
      listen(
        i,
        block,
        (its.get(i) ?? []).map(({ problem }) => problem),
        boxes,
        given || byHand.some(({ path }) => path[0] === i),
      ),
    );
    const spots = [...(its.get(-1) ?? []).map(spotOf), ...spotsIn(stops)];
    const lines = new Set<object>(byHand.map(({ path }) => blockAt(sheet, path)));
    const waiting = new Map([...boxes].filter(([key]) => !lines.has(key)));
    const sure = groupsOf(sheet, waiting, isLeft, { blocks, file }).sure.filter(({ kind }) => kind !== "boxes" || !given);
    const certain = new Set(
      sure.flatMap(({ spots }) => spots.flatMap(({ path, problem }) => (problem ? [keyOf(path[0], problem)] : []))),
    );
    return {
      stops,
      spots,
      sure,
      yours: spots.filter(({ key, problem }) => problem && !certain.has(key)),
      asIs: asIs.map(spotOf),
      notes,
      /** The boxes that one press puts in. */
      waiting: [...waiting.values()].flat(),
      given,
      /**
       * The file has no place to answer, so the teacher can give a box to any line, and goes on doing that after the first one.
       */
      bare: isBare(
        (byHand.length
          ? withSteps(
              worksheet,
              steps.filter((step) => !byHand.includes(step)),
            )
          : sheet
        ).blocks,
      ),
    };
  }, [sheet, steps, finishing]);
  const count = waiting.length;
  /** The rules that find the questions miss some, so this never says that every question has a box. */
  const boxNews = count === 1 ? "1 answer box is in." : `${count} answer boxes are in.`;
  /** What the teacher finds when they come back to the sheet. */
  const left = spots.length + (finishing && !steps.some((step) => step.boxes) ? count : 0);
  useEffect(() => setLeft(left), [left]);

  /**
   * The line that is read, or that would be read next. It is the first one until somebody goes somewhere, and until then `at` is
   * empty.
   */
  const [at, setAt] = useState("");
  const [playing, setPlaying] = useState(false);
  const [openKey, setOpenKey] = useState<string>();
  /**
   * What the last press did, for as long as nothing else is done, and the line where it was pressed. A press for a whole pile was
   * at no line.
   */
  const [done, setDone] = useState<{ line?: number; steps: Step[]; says: string }>();
  const [news, setNews] = useState(note ?? "");
  const opened = spots.find(({ key }) => key === openKey);
  const current = stops.find(({ id }) => id === at) ?? stops.find(({ line }) => line === parseInt(at) - 1) ?? stops[0];

  // The page follows the voice until the teacher scrolls somewhere else.
  const away = useRef(false);
  useEffect(() => {
    const listening = new AbortController();
    const leave = (event: Event) =>
      void (away.current ||= !(event instanceof KeyboardEvent) || /^(?:Page|Home|End)/.test(event.key));
    for (const type of ["wheel", "touchmove", "keydown"])
      addEventListener(type, leave, { signal: listening.signal, passive: true });
    return () => {
      listening.abort();
      stop();
    };
  }, []);
  useEffect(() => {
    if (!playing || !away.current) bringUp(placeOf(at), true);
  }, [at]);

  /** Counts the times something started to play, so an older run knows that it is over. */
  const run = useRef(0);
  async function playFrom(from = stops.indexOf(current)) {
    const mine = ++run.current;
    away.current = false;
    setPlaying(true);
    for (const { id, pieces } of stops.slice(from)) {
      setAt(id);
      if (!(await play(id, spoken(pieces))) || mine !== run.current) break;
    }
    if (mine === run.current) setPlaying(false);
  }
  /** Goes to another line. A voice that is reading goes on from there. */
  function moveTo(i: number) {
    const to = Math.min(Math.max(i, 0), stops.length - 1);
    setDone(undefined);
    if (opened && opened.path[0] !== stops[to].line) setOpenKey(undefined); // else the side stays empty beside the new line. What was typed into it is kept
    if (playing) return void playFrom(to);
    setAt(stops[to].id);
  }

  function openSpot(spot: Spot) {
    stop();
    setDone(undefined);
    setOpenKey(spot.key);
    const its = stops.find(({ pieces }) => pieces.some((piece) => piece.spot === spot));
    if (its) setAt(its.id);
  }
  /** Closes the open spot. What was typed into it is kept. */
  function close() {
    const strip = openStrip();
    setOpenKey(undefined);
    strip?.focus({ preventScroll: true });
    strip?.scrollIntoView({ block: "nearest" });
  }
  /**
   * Opens the next spot for the teacher: from this line on, then from the top, and at last what one press could have done. What
   * is in no line comes first.
   */
  const openNext = () => openSpot((at && yours.find(({ path }) => path[0] >= current.line)) || yours[0] || spots[0]);

  /** A press on a spot opens or closes it, and a press anywhere else on a line goes to that line. */
  function press({ target }: MouseEvent) {
    const [spotKey, id] = ["spot", "stop"].map(
      (what) => (target as Element).closest<HTMLElement>(`[data-${what}]`)?.dataset[what],
    );
    const spot = spots.find(({ key }) => key === spotKey);
    if (spot) return spot === opened ? close() : openSpot(spot);
    if (!id) return;
    inPlace(id, () => moveTo(stops.findIndex((stop) => stop.id === id)));
    document.querySelector("li > [aria-current] + div")?.scrollIntoView({ block: "nearest" }); // in the list, what can be done at a line stands right under it
  }

  /** What to say once the words have changed. */
  const said = useRef("");
  useEffect(() => {
    if (said.current) setNews(`${said.current} ${spots.length ? `${spots.length} left.` : "That was the last one."}`);
    said.current = "";
  }, [spots]);

  /** What the student has from a fix. */
  function gain(fix: Fix, path: Path, problem?: Problem): string {
    if (fix.kind === "answer-space")
      return fix.lines
        ? "The student can answer here now."
        : `The student gets no box ${sheet.blocks[path[0]].kind === "table" ? "in this table" : "here"}.`;
    if (fix.kind === "decorative") return "A screen reader skips this picture now.";
    if (fix.kind === "letters")
      return `The student gets ${fix.are === "choices" ? "one box" : "a box each"} for ${problem!.letters!.range}.`;
    if (fix.kind === "blanks") return "The student gets a box for each gap.";
    if (fix.kind === "columns") return "The student hears the left side first, then the right.";
    return `The student now hears "${clip(say(blockAt(withSteps(sheet, [{ path, fix }]), path)), 25).replace(/([^.?!])$/, "$1.")}"`;
  }
  /** Does something to the worksheet, at a line or for a whole pile. What is done with one press is undone with one press. */
  function add(line: number | undefined, ...more: Step[]) {
    const [{ path, fix, problem, boxes: all }] = more;
    const many = more.reduce((sum, step) => sum + (step.boxes ? count : 1), 0);
    const says =
      more.length > 1
        ? `${many} done.`
        : all
          ? boxNews
          : !fix
            ? "Left as it is."
            : line === undefined || line === path[0]
              ? `Fixed. ${gain(fix, path, problem)}`
              : `Line ${path[0] + 1} is fixed too.`;
    stop();
    said.current = says;
    inPlace(line === undefined ? undefined : current.id, () => {
      setSteps([...steps, ...more]);
      setOpenKey(undefined);
      setDone({ line, steps: more, says });
    });
    // The report comes into view. It is under the new number at the top of the column, and in the list at its line.
    document.querySelector(line === undefined ? "#standing" : ".column #standing")?.scrollIntoView({ block: "nearest" });
    if (line !== undefined) bringUp(placeOf(current.id), true);
  }
  /**
   * Takes steps back, and opens the form of what was done with one of them at a line. A step that a later one on the same line
   * stands on has to stay.
   */
  function undo(line: number | undefined, ...these: Step[]) {
    const onIt = (step: Step) =>
      steps
        .slice(steps.indexOf(step) + 1)
        .filter((later) => !these.includes(later) && later.problem && !isBox(later) && linesOf(step).includes(later.path[0]));
    // At a line only the last step is offered. Two columns have more lines than one, so what was done to another of them since
    // goes too.
    const back = these.length === 1 ? [...these, ...onIt(these[0])] : these.filter((step) => isBox(step) || !onIt(step).length);
    const [{ path, problem, boxes: all }, more] = these;
    const place =
      all &&
      [...stops.slice(stops.indexOf(current)), ...stops]
        .flatMap(({ pieces }) => pieces)
        .find(({ box }) => box && waiting.includes(box))?.spot;
    const again = more || line === undefined ? undefined : place ? place.key : problem && keyOf(path[0] ?? -1, problem);
    stop();
    said.current = "Undone.";
    inPlace(line === undefined ? undefined : current.id, () => {
      setSteps(steps.filter((step) => !back.includes(step)));
      setDone(undefined);
      setOpenKey(again);
    });
    // Where no form opens, the button that had the focus may be gone.
    if (line === undefined) document.getElementById("standing")!.focus();
    else if (!again && document.activeElement === document.body)
      document.getElementById(`line-${line + 1}`)?.focus({ preventScroll: true });
  }
  /**
   * One answer can go for all the lines that look the same: a worksheet may have twenty questions with a), b), c) under them, or
   * twenty words like "c_t".
   */
  const alike = ({ fix, problem }: Step): Step[] => {
    const sort = sortOf(problem);
    return !sort
      ? []
      : spots.flatMap((spot) =>
          sortOf(spot.problem) === sort
            ? [
                {
                  path: spot.path,
                  fix: fix?.kind === "blanks" ? { ...fix, blanks: spot.problem!.blanks! } : fix,
                  problem: spot.problem,
                },
              ]
            : [],
        );
  };

  return {
    open,
    sheet,
    blocks,
    boxes,
    count,
    given,
    bare,
    questions,
    stops,
    spots,
    sure,
    yours,
    asIs,
    notes,
    at,
    current,
    playing,
    opened,
    done,
    news,
    playFrom,
    moveTo,
    openSpot,
    openNext,
    close,
    press,
    add,
    undo,
    alike,
  };
}
