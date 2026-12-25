// Everything the page of a worksheet knows and can do. The sheet, the list, the band and the column all show this one state.
import { type MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { boxesOf } from "../../core/boxes.ts";
import { blockAt } from "../../core/fix.ts";
import { groupsOf } from "../../core/groups.ts";
import { review, say } from "../../core/listen.ts";
import { withoutSpace } from "../../core/questions.ts";
import { clip } from "../../core/text.ts";
import type { Fix, Path, Problem } from "../../core/types.ts";
import { type Open, setSteps, type Step } from "./desk.ts";
import { withSteps } from "./engine.ts";
import { keyOf, listen, numbered } from "./heard.ts";
import { type Spot, spoken, spotsIn } from "./line.ts";
import { byKeyboard } from "./motion.ts";
import { play, stop } from "./voice.ts";
import { questionsOf } from "./walk.ts";

export type Bench = ReturnType<typeof useBench>;

/** Where a line stands on the screen, whichever way it is shown. */
export const placeOf = (id: string) => document.querySelector<HTMLElement>(`[data-stop="${id}"]`);
const openStrip = (within: ParentNode = document) => within.querySelector<HTMLElement>("[data-spot][aria-expanded=true]");
/** Questions of one sort look the same: a), b), c) with the same guess, or gaps that are all like "c_t", or all only wide. */
const sortOf = (problem?: Problem) => (problem?.code === "gap" ? (problem.found!.includes("_") ? "line" : "space") : problem?.letters?.guess);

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
  // In the list, the form of the line has the focus now. All of it comes up, down to its button, or in a low window at least the field with its hint.
  const focus = document.activeElement!;
  const form = (line.closest("li") ?? line.parentElement!).contains(focus) && !(fits && line.contains(focus)) && focus;
  (strip ?? line).scrollIntoView({ block: fits || strip ? "nearest" : "start", behavior: smooth && !form && !byKeyboard() ? "smooth" : "instant" });
  if (form) for (const part of [form.closest("form"), form.closest("form > *") ?? form]) part?.scrollIntoView({ block: "nearest" });
}

/** Brings up what is open: its form where that hangs beside the strip, and everywhere else the line of the strip. */
export function bringUpOpen() {
  const strip = openStrip();
  document.querySelector(".column:has(form)")?.scrollTo(0, 9999); // a form that is taller than the column shows its end, where its field is
  bringUp(document.querySelector<HTMLElement>(".hung > *") ?? (strip && (strip.closest<HTMLElement>("[data-stop]") ?? strip)), true);
}

export function useBench(open: Open) {
  const { worksheet, steps, note } = open;
  const sheet = useMemo(() => withSteps(worksheet, steps), [worksheet, steps]);
  const { blocks, file } = useMemo(() => numbered(review(sheet), steps), [sheet]);
  const boxes = useMemo(() => boxesOf(sheet.blocks), [sheet]);
  const count = [...boxes.values()].flat().length;
  /** The rules that find the questions miss some, so this never says that every question has a box. */
  const boxNews = count === 1 ? "1 answer box is in." : `${count} answer boxes are in.`;
  const given = steps.some((step) => step.boxes);
  /** The questions that no rule found a place to answer for. */
  const noSpace = useMemo(() => withoutSpace(sheet.blocks), [sheet]);
  const questions = useMemo(() => questionsOf(sheet.blocks, boxes), [sheet]);

  /** What is read, line by line, everything a blind student would miss in it, in two piles, and what else there is to know about the file. */
  const { stops, spots, sure, yours, outside, notes } = useMemo(() => {
    const line = (step: Step) => step.path[0] ?? -1;
    const left = new Set(steps.flatMap((step) => (step.problem && !step.fix ? [keyOf(line(step), step.problem)] : [])));
    const isLeft = (i: number, problem: Problem) => left.has(keyOf(i, problem));
    const open = (i: number, problems: Problem[]) => problems.filter((problem) => problem.code !== "blank" && !isLeft(i, problem));
    const stops = blocks.flatMap(({ block, problems }, i) => listen(i, block, open(i, problems), boxes, given));
    // Headers, footers and notes are on the page and in no line. Hidden and white text is not even on the page.
    const outside = file.filter(({ code }) => code === "outside-page").filter((_, k) => !/text$/.test(sheet.elsewhere[k][0]));
    const notes = file.filter((problem) => !outside.includes(problem));
    const spots = [...open(-1, outside).map((problem): Spot => ({ key: keyOf(-1, problem), path: [], problem, said: "" })), ...spotsIn(stops)];
    const sure = groupsOf(sheet, boxes, isLeft, { blocks, file }).sure.filter(({ kind }) => kind !== "boxes" || !given);
    const certain = new Set(sure.flatMap(({ spots }) => spots.flatMap(({ path, problem }) => (problem ? [keyOf(path[0], problem)] : []))));
    return { stops, spots, sure, yours: spots.filter(({ key, problem }) => problem && !certain.has(key)), outside, notes };
  }, [sheet, steps]);

  /** The line that is read, or that would be read next. It is the first one until somebody goes somewhere, and until then `at` is empty. */
  const [at, setAt] = useState("");
  const [playing, setPlaying] = useState(false);
  const [openKey, setOpenKey] = useState<string>();
  /** What the last press did, for as long as nothing else is done, and the line where it was pressed. A press for a whole pile was at no line. */
  const [done, setDone] = useState<{ line?: number; steps: Step[]; says: string }>();
  const [news, setNews] = useState(note ?? "");
  const opened = spots.find(({ key }) => key === openKey);
  const current = stops.find(({ id }) => id === at) ?? stops.find(({ line }) => line === parseInt(at) - 1) ?? stops[0];

  // The page follows the voice until the teacher scrolls somewhere else.
  const away = useRef(false);
  useEffect(() => {
    const listening = new AbortController();
    const leave = (event: Event) => void (away.current ||= !(event instanceof KeyboardEvent) || /^(?:Page|Home|End)/.test(event.key));
    for (const type of ["wheel", "touchmove", "keydown"]) addEventListener(type, leave, { signal: listening.signal, passive: true });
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
  /** Opens the next spot for the teacher: from this line on, then from the top, and at last what one press could have done. What is in no line comes first. */
  const openNext = () => openSpot((at && yours.find(({ path }) => path[0] >= current.line)) || yours[0] || spots[0]);

  /** A press on a spot opens or closes it, and a press anywhere else on a line goes to that line. */
  function press({ target }: MouseEvent) {
    const [spotKey, id] = ["spot", "stop"].map((what) => (target as Element).closest<HTMLElement>(`[data-${what}]`)?.dataset[what]);
    const spot = spots.find(({ key }) => key === spotKey);
    if (spot) return spot === opened ? close() : openSpot(spot);
    if (id) inPlace(id, () => moveTo(stops.findIndex((stop) => stop.id === id)));
  }

  /** What to say once the words have changed. */
  const said = useRef("");
  useEffect(() => {
    if (said.current) setNews(`${said.current} ${spots.length ? `${spots.length} left.` : "That was the last one."}`);
    said.current = "";
  }, [spots]);

  /** What the student has from a fix. */
  function gain(fix: Fix, path: Path, problem?: Problem): string {
    if (fix.kind === "decorative") return "A screen reader skips this picture now.";
    if (fix.kind === "letters") return `The student gets ${fix.are === "choices" ? "one box" : "a box each"} for ${problem!.letters!.range}.`;
    if (fix.kind === "blanks") return "The student gets a box for each gap.";
    return `The student now hears "${clip(say(blockAt(withSteps(sheet, [{ path, fix }]), path)), 25).replace(/([^.?!])$/, "$1.")}"`;
  }
  /** Does something to the worksheet, at a line or for a whole pile. What is done with one press is undone with one press. */
  function add(line: number | undefined, ...more: Step[]) {
    const [{ path, fix, problem, boxes: all }] = more;
    const many = more.reduce((sum, step) => sum + (step.boxes ? count : 1), 0);
    const says = more.length > 1 ? `${many} done.` : all ? boxNews : !fix ? "Left as it is." : line === undefined || line === path[0] ? `Fixed. ${gain(fix, path, problem)}` : `Line ${path[0] + 1} is fixed too.`;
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
  /** Takes steps back, and opens the form of what was done with one of them at a line. A step that a later one on the same line stands on has to stay. */
  function undo(line: number | undefined, ...these: Step[]) {
    const back = these.filter((step) => !steps.slice(steps.indexOf(step) + 1).some((later) => !these.includes(later) && later.problem && later.path[0] === step.path[0]));
    const [{ path, problem, boxes: all }, more] = these;
    const place = all && [...stops.slice(stops.indexOf(current)), ...stops].flatMap(({ pieces }) => pieces).find(({ box }) => box)?.spot;
    stop();
    said.current = "Undone.";
    inPlace(line === undefined ? undefined : current.id, () => {
      setSteps(steps.filter((step) => !back.includes(step)));
      setDone(undefined);
      setOpenKey(more || line === undefined ? undefined : place ? place.key : problem && keyOf(path[0] ?? -1, problem));
    });
    if (line === undefined) document.getElementById("standing")!.focus(); // the button that had the focus is gone
  }
  /** One answer can go for all the lines that look the same: a worksheet may have twenty questions with a), b), c) under them, or twenty words like "c_t". */
  const alike = ({ fix, problem }: Step): Step[] => {
    const sort = sortOf(problem);
    return !sort ? [] : spots.flatMap((spot) => (sortOf(spot.problem) === sort ? [{ path: spot.path, fix: fix?.kind === "blanks" ? { ...fix, blanks: spot.problem!.blanks! } : fix, problem: spot.problem }] : []));
  };

  return { open, sheet, blocks, boxes, count, given, noSpace, questions, stops, spots, sure, yours, outside, notes, at, current, playing, opened, done, news, playFrom, moveTo, openSpot, openNext, close, press, add, undo, alike };
}
