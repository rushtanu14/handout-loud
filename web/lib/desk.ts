import { useSyncExternalStore } from "react";
import { NotReadable } from "../../core/text.ts";
import type { Fix, Path, Problem, Worksheet } from "../../core/types.ts";
import type { Draft } from "../components/fix.tsx";
import { go } from "./route.ts";
import { opened, shelf } from "./shelf.ts";

/** One thing the teacher did. `fix: null` means "leave it as it is". The path is empty for what is in no line. */
export interface Step {
  path: Path;
  fix: Fix | null;
  problem?: Problem;
  /**
   * The teacher's yes to the answer boxes. The student page has them anyway. From this step on they stand on the sheet too, and
   * are heard.
   */
  boxes?: true;
}

/** What was done to a worksheet. It is kept in this browser until the teacher forgets it. */
export interface Work {
  id: string;
  name: string;
  /**
   * When it was opened or changed last. A tab only writes over the time it knows, so it never undoes what another tab did since.
   */
  at: number;
  /**
   * What the lines looked like. After this page is updated they can be read in another way, and the steps would point at the
   * wrong ones.
   */
  lines: string;
  steps: Step[];
  /** What was typed into a spot and not used yet, by spot. */
  drafts: Map<string, Draft>;
  /** How many spots are left, for the start page, which reads no worksheet. */
  left?: number;
}

export interface Kept extends Work {
  bytes: Uint8Array<ArrayBuffer>;
}

export interface Open extends Kept {
  worksheet: Worksheet;
  /** What happened to the fixes of an earlier visit, in words for the teacher. */
  note?: string;
}

/** The worksheet that is open, and the kept ones. They live in this browser only, in IndexedDB. */
interface Desk {
  open?: Open;
  /** What the start page offers to go on with, newest first. */
  kept: Work[];
  reading?: string;
  /** Why the last file could not be opened, in words for the teacher. */
  refused?: string;
  /** Why this browser is not keeping the open worksheet, in words for the teacher. */
  unkept?: string;
}

/** How many worksheets are kept. The oldest makes room for a new one, and the start page says so before it does. */
export const MOST = 20;
/**
 * The sample is kept like any other file, but always in this one place, and it starts over when it is opened again. The next
 * person at a shared computer wants to try it from the start, and trying it often must not push out real work.
 */
export const SAMPLE = "sample";

let desk: Desk = { kept: [] };
const watchers = new Set<() => void>();
const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};
function set(next: Partial<Desk>) {
  desk = { ...desk, ...next };
  watchers.forEach((watcher) => watcher());
}
export const useDesk = () => useSyncExternalStore(watch, () => desk);

/** What is kept, newest first, with the files of the ones that are asked for. A browser that keeps nothing has nothing. */
const stored = (ask: (work: Work, i: number, all: Work[]) => boolean = () => false) =>
  shelf("readonly", (works, files) => {
    const all: IDBRequest<Kept[]> = works.getAll();
    all.onsuccess = () => {
      for (const work of all.result.filter(ask))
        files.get(work.id).onsuccess = ({ target }) => (work.bytes = (target as IDBRequest).result);
    };
    return () => {
      sweep(all.result);
      return all.result.sort((a, b) => b.at - a.at);
    };
  }).catch((): Kept[] => []);

/** How many changes are being written down at this moment. Leaving the page now would lose them. */
let writing = 0;
// What is kept comes back after a refresh, also the words that are still being typed. The rest does not, on whichever page the
// teacher is.
addEventListener("beforeunload", (event) => {
  const { open, unkept } = desk;
  if (writing || (unkept && open && open.steps.length + open.drafts.size)) event.preventDefault();
});

/** Writes down what was done to the open worksheet, but only over what this tab knows of it. A new file comes with its bytes. */
export function keep(bytes?: Kept["bytes"], when = Date.now()) {
  const { open, unkept } = desk;
  if (!open || unkept) return;
  const { id, name, at, lines, steps, drafts, left } = open;
  const now = (open.at = Math.max(when, at + 1));
  writing++;
  return shelf("readwrite", (works, files) => {
    const known = works.get(id);
    known.onsuccess = () => {
      if ((known.result?.at ?? 0) !== at) return works.transaction.abort();
      works.put({ id, name, at: now, lines, steps, drafts, left } satisfies Work);
      if (bytes) files.put(bytes, id);
    };
    return () => {};
  })
    .catch(notKept)
    .finally(() => writing--);
}

/** `why` is empty when `keep` stopped by itself. The first reason counts, because later writes fail for that one. */
function notKept(why: unknown) {
  if (desk.open && !desk.unkept)
    set({
      unkept: why
        ? "This browser is not keeping your work"
        : "Another tab opened or forgot this worksheet. Your work here is no longer kept",
    });
}

/** Only the newest request to open something counts. An older one stops at its next step. */
let newest = 0;

async function engine() {
  const { ready, ...rest } = await import("./engine.ts").catch(() => {
    throw new NotReadable("Part of this page could not be loaded. Check your connection, then load this page again.");
  });
  await ready;
  // Reading holds the page still for a moment, so let "Reading ..." show first.
  await new Promise((resolve) => setTimeout(resolve, 50));
  return rest;
}

/** Notes in this tab's address which worksheet it shows, so a refresh never brings up the one another tab opened. */
const remember = (id: string) => history.replaceState({ id }, "");
const newId = () => `${Date.now()} ${Math.random()}`;

const refuse = (problem: unknown) =>
  set({
    reading: undefined,
    refused:
      problem instanceof NotReadable
        ? problem.message
        : "This file could not be opened. Check that it is a Word file ending in .docx, then try again.",
  });

/** `others` is how many files came with it. Only one at a time is opened. */
export async function openFile(file: File, startOver = false, others = 0) {
  const mine = ++newest;
  set({ reading: file.name, refused: undefined });
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { readDocx, earlier, linesOf, cleanPictures } = await engine();
    if (mine !== newest) return;
    const worksheet = readDocx(bytes);
    const kept = await stored(({ name }) => name === file.name);
    const oldest = kept.length < MOST ? undefined : kept.at(-1);
    // The oldest has to make room, and one that this browser does not keep is only open here. Neither has a place to give.
    const named = [...(desk.unkept ? [desk.open!] : []), ...kept]
      .filter(({ name, bytes }) => name === file.name && bytes)
      .map((work) => (work === oldest || work === desk.open ? { ...work, id: "" } : work));
    const before = startOver ? { id: SAMPLE, note: "" } : earlier(worksheet, named);
    const id = before?.id || newId();
    const at = kept.find((work) => work.id === id)?.at ?? 0;
    const lines = linesOf(worksheet);
    await cleanPictures(worksheet);
    if (mine !== newest) return;
    const note = [others > 0 && `Only the first of your ${others + 1} files is open.`, before?.note].filter(Boolean).join(" ");
    set({
      open: { steps: [], drafts: new Map(), ...before, note, id, name: file.name, at, lines, bytes, worksheet },
      unkept: undefined,
    });
    go("/worksheet", id);
    await keep(bytes);
    if (oldest && !at && !desk.unkept) await forget(oldest.id);
  } catch (problem) {
    if (mine === newest) refuse(problem);
  }
}

/** Called once the worksheet is on the screen. Drawing a long one takes a moment too. */
export const drawn = () => set({ reading: undefined });

/** The sample would lose something when it starts over. */
export const tried = (kept: Work[]) => kept.some(({ id, steps, drafts }) => id === SAMPLE && steps.length + drafts.size > 0);

/** For a press that did not say "from the start": on the sheet itself, or before the page knew what is kept. */
export async function trySample() {
  set({ reading: "the sample", refused: undefined });
  await look();
  tried(desk.kept) ? goOn(SAMPLE) : await openSample();
}

export async function openSample() {
  const mine = ++newest;
  set({ reading: "the sample", refused: undefined });
  try {
    const answer = await fetch("/sample.docx");
    if (!answer.ok) throw new Error(answer.statusText);
    const sample = await answer.blob();
    if (mine === newest) await forget(SAMPLE); // with the answers that the person before typed as the student
    if (mine === newest) await openFile(new File([sample], "Sample worksheet.docx"), true);
  } catch {
    if (mine === newest)
      set({ reading: undefined, refused: "The sample could not be loaded. Check your connection, then try again." });
  }
}

/** For the start page: what there is to go on with. */
export async function look() {
  const kept = await stored();
  if (location.pathname !== "/worksheet") {
    // What is kept is read again when it is wanted, with what other tabs did to it. Only what is not kept has to stay open.
    if (!desk.unkept) set({ open: undefined });
    // This browser can still keep what another tab did to that one. They are two from here on, so forgetting one leaves the
    // other.
    else if (kept.some(({ id }) => id === desk.open!.id)) set({ open: { ...desk.open!, id: newId() } });
  }
  const { open } = desk;
  set({ kept: open ? [open, ...kept.filter(({ id }) => id !== open.id)] : kept });
}

/** From the list to a worksheet. Another one that this browser does not keep is let go of, as the start page said. */
export function goOn(id: string) {
  if (desk.open?.id !== id) set({ open: undefined, unkept: undefined });
  go("/worksheet", id);
}

/**
 * Puts back what was open before a refresh, or what the start page offered. Resolves once it is known whether there was anything.
 */
export async function restore() {
  if (location.pathname !== "/worksheet") return;
  // A link from the list that is opened in a new tab has the id in its address.
  const linked = new URLSearchParams(location.hash.slice(1)).get("go");
  if (linked) history.replaceState({ id: linked }, "", "/worksheet");
  const wanted: string | undefined = history.state?.id;
  // One that this browser does not keep stays on the screen, because there is no other copy of it. No file that is still being
  // read may take its place.
  if (desk.open && (desk.unkept || !wanted || wanted === desk.open.id)) {
    newest++;
    return remember(desk.open.id);
  }
  const mine = ++newest;
  /** Whether the teacher went elsewhere while this one is being read, such as back to another worksheet. */
  const left = () => mine !== newest || location.pathname !== "/worksheet" || history.state?.id !== wanted;
  try {
    // A tab that cannot say which one it showed gets the only one there is. With more of them the teacher chooses.
    const kept = (await stored(({ id }, _, all) => (wanted ? id === wanted : all.length === 1))).find(({ bytes }) => bytes);
    if (left()) return;
    if (desk.unkept) return remember(desk.open!.id); // the last change to it was refused in the meantime, so it stays as well
    if (!kept)
      return set({
        open: undefined,
        refused:
          wanted && "The worksheet that was open here is no longer in this browser. To go on with it, open its Word file again.",
      });
    set({ open: undefined, reading: kept.name, refused: undefined });
    const { readDocx, refit, linesOf, cleanPictures } = await engine();
    if (left()) return;
    const worksheet = readDocx(kept.bytes);
    const open = { ...kept, ...refit(worksheet, kept), lines: linesOf(worksheet), worksheet };
    await cleanPictures(worksheet);
    if (left()) return;
    set({ open, unkept: undefined });
    remember(kept.id);
    // What is kept is this tab's from here on. An older tab with the same worksheet can no longer write over it.
    await keep();
  } catch (problem) {
    if (mine === newest) refuse(problem);
  } finally {
    if (mine === newest) set({ reading: undefined });
  }
}

export function setSteps(steps: Step[]) {
  // From the first fix on there is something to lose. Some browsers clear what a site keeps when nobody comes back for a while.
  if (!desk.open!.steps.length) navigator.storage?.persist?.().catch(() => {});
  set({ open: { ...desk.open!, steps } });
  void keep();
}

/** Says how many spots are left, once the open worksheet was looked through. */
export function setLeft(left: number) {
  const { open } = desk;
  if (!open || open.left === left) return;
  open.left = left;
  void keep(undefined, open.at); // nobody did anything, so it does not become the newest one
}

/** Forgets one worksheet, or all of them. Gives false when this browser would not let go. */
export async function forget(id?: string) {
  const left = await shelf("readwrite", (works, files) => {
    for (const store of [works, files]) id ? store.delete(id) : store.clear();
    const all: IDBRequest<Work[]> = works.getAll();
    return () => all.result;
  }).catch(() => (opened ? undefined : [])); // a browser that keeps nothing has nothing to let go of
  if (!left) return false;
  const gone = (work?: Work) => !id || work?.id === id;
  set({ kept: desk.kept.filter((work) => !gone(work)), ...(gone(desk.open) && { open: undefined, unkept: undefined }) });
  sweep(left);
  return true;
}

/**
 * An earlier version opened the student page under this same address, and what was typed there is still kept, under names that
 * start like this and end with the id of the worksheet. It goes when the worksheet goes.
 */
function sweep(kept: Work[]) {
  const ids = [...kept, ...(desk.open ? [desk.open] : [])].map(({ id }) => ` ${id}`);
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith("worksheet ") && !ids.some((id) => key.endsWith(id))) localStorage.removeItem(key);
  } catch {
    // Storage is blocked, so nothing was kept.
  }
}
