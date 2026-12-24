import { useSyncExternalStore } from "react";
import { NotReadable } from "../../core/text.ts";
import type { Fix, Path, Problem, Worksheet } from "../../core/types.ts";
import type { Draft } from "../components/fix.tsx";
import { go } from "./route.ts";

/** One thing the teacher did. `fix: null` means "leave it as it is". */
export interface Step {
  path: Path;
  fix: Fix | null;
  problem?: Problem;
}

interface Kept {
  name: string;
  bytes: Uint8Array<ArrayBuffer>;
}

/** What was done to the kept file. */
interface Work {
  /** New each time a worksheet is opened, so a tab can tell whether what is kept is still its own. */
  id: string;
  /** What the lines looked like. After this page is updated they can be read in another way, and the steps would point at the wrong ones. */
  lines: string;
  steps: Step[];
}

export interface Open extends Kept, Work {
  worksheet: Worksheet;
  /** What was typed into a spot and not used yet, by spot. */
  drafts: Map<string, Draft>;
  /** What happened to the fixes of an earlier visit, in words for the teacher. */
  note?: string;
}

/** The one worksheet that is open. It lives in this browser only: a copy in IndexedDB survives a refresh. */
interface Desk {
  open?: Open;
  /** The name of the worksheet an earlier visit left in this browser. */
  kept?: string;
  reading?: string;
  /** Why the last file could not be opened, in words for the teacher. */
  refused?: string;
  /** Why this browser is not keeping the open worksheet, in words for the teacher. */
  unkept?: string;
}

let desk: Desk = {};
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

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("handout-loud", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("desk");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Runs `use` in one transaction, so another tab never sees or leaves half of it. What `use` gives back is asked for its answer at the end. */
async function shelf<T>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => () => T): Promise<T> {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const work = db.transaction("desk", mode);
      const answer = use(work.objectStore("desk"));
      work.oncomplete = () => resolve(answer());
      work.onerror = work.onabort = () => reject(work.error);
    });
  } finally {
    db.close();
  }
}

/** What an earlier visit left, if anything. A browser that keeps nothing has nothing. */
const stored = () =>
  shelf("readonly", (store) => {
    const [file, work] = [store.get("file"), store.get("steps")];
    return (): (Kept & Partial<Work>) | undefined => file.result && { ...file.result, ...work.result };
  }).catch(() => undefined);

/** Changes what is kept, but only while it is still what this tab opened. */
const changeKept = (id: string | undefined, change: (store: IDBObjectStore) => void) =>
  shelf("readwrite", (store) => {
    const now = store.get("steps");
    now.onsuccess = () => (now.result?.id === id ? change(store) : store.transaction.abort());
    return () => {};
  });

/** Only the newest request to open something counts. An older one stops at its next step. */
let newest = 0;

const linesOf = ({ blocks }: Worksheet) => blocks.map((block) => JSON.stringify(block, (key, value) => (key === "src" ? undefined : value)).length).join(" ");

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
  set({ reading: undefined, refused: problem instanceof NotReadable ? problem.message : "This file could not be opened. Check that it is a Word file ending in .docx, then try again." });

export async function openFile(file: File, startOver = false) {
  const mine = ++newest;
  set({ reading: file.name, refused: undefined });
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { readDocx, stepsFor, cleanPictures } = await engine();
    if (mine !== newest) return;
    const worksheet = readDocx(bytes);
    const before = startOver ? undefined : (desk.open ?? (await stored()));
    const { steps, note } = before?.name === file.name && before.steps?.length ? stepsFor(before.bytes, before.steps, worksheet) : { steps: [] };
    const work: Work = { id: newId(), lines: linesOf(worksheet), steps };
    await cleanPictures(worksheet);
    if (mine !== newest) return;
    set({ open: { name: file.name, bytes, worksheet, drafts: new Map(), note, ...work }, unkept: undefined });
    go("/worksheet");
    await shelf("readwrite", (store) => {
      store.put({ name: file.name, bytes } satisfies Kept, "file");
      store.put(work, "steps");
      return () => {};
    }).catch(notKept);
  } catch (problem) {
    if (mine === newest) refuse(problem);
  }
}

/** Called once the worksheet is on the screen. Drawing a long one takes a moment too. */
export const drawn = () => set({ reading: undefined });

export async function openSample() {
  const mine = ++newest;
  set({ reading: "the sample", refused: undefined });
  try {
    const answer = await fetch("/sample.docx");
    if (!answer.ok) throw new Error(answer.statusText);
    const sample = await answer.blob();
    if (mine === newest) await openFile(new File([sample], "Sample worksheet.docx"), true);
  } catch {
    if (mine === newest) set({ reading: undefined, refused: "The sample could not be loaded. Check your connection, then try again." });
  }
}

/** For the start page: says what an earlier visit left here, without opening it. */
export async function look() {
  const kept = desk.open ?? (await stored());
  set({ kept: kept?.name });
}

/** Puts back what was open before a refresh, or what the start page offered. Resolves once it is known whether there was anything. */
export async function restore() {
  if (location.pathname !== "/worksheet") return;
  if (desk.open) return remember(desk.open.id);
  const mine = ++newest;
  try {
    const kept = await stored();
    if (!kept || mine !== newest) return;
    const wanted: string | undefined = history.state?.id;
    if (wanted && wanted !== kept.id) return set({ kept: kept.name, refused: "The worksheet that was open here was not kept. This browser keeps one at a time, and it has another one now." });
    set({ reading: kept.name, refused: undefined });
    const { readDocx, withSteps, cleanPictures } = await engine();
    if (mine !== newest) return;
    const worksheet = readDocx(kept.bytes);
    const work: Work = { id: newId(), lines: linesOf(worksheet), steps: kept.steps ?? [] };
    let note: string | undefined;
    try {
      if (work.lines !== kept.lines) throw new RangeError("The lines are read in another way now.");
      withSteps(worksheet, work.steps);
    } catch {
      if (work.steps.length) note = "This tool was updated since your last visit, so your fixes could not be put back.";
      work.steps = [];
    }
    await cleanPictures(worksheet);
    if (mine !== newest) return;
    set({ open: { name: kept.name, bytes: kept.bytes, worksheet, drafts: new Map(), note, ...work }, unkept: undefined });
    remember(work.id);
    // What is kept is this tab's from here on. An older tab with the same worksheet can no longer write over it.
    await changeKept(kept.id, (store) => store.put(work, "steps")).catch(notKept);
  } catch (problem) {
    if (mine === newest) refuse(problem);
  } finally {
    if (mine === newest) set({ reading: undefined });
  }
}

/** `why` is empty when changeKept stopped by itself. */
const notKept = (why: unknown) => set({ unkept: why ? "This browser is not keeping your work" : "Another tab opened a worksheet or forgot this one, so this browser no longer keeps your work here" });

export function setSteps(steps: Step[]) {
  const { id, lines } = desk.open!;
  set({ open: { ...desk.open!, steps } });
  if (!desk.unkept) void changeKept(id, (store) => store.put({ id, lines, steps } satisfies Work, "steps")).catch(notKept);
}

/** Gives false when this browser would not let go of the worksheet. */
export async function forget() {
  const { name, bytes } = desk.open!;
  // Another tab may have opened the same worksheet since, so this goes by the file and not by the tab.
  const same = (file?: Kept) => file?.name === name && file.bytes.length === bytes.length && file.bytes.every((byte, i) => byte === bytes[i]);
  await shelf("readwrite", (store) => {
    const file = store.get("file");
    file.onsuccess = () => same(file.result) && store.clear();
    return () => {};
  }).catch(() => undefined);
  // The start page comes up once it is gone, so a tab closed right after that leaves nothing behind.
  if (same(await stored())) return false;
  try {
    // Answers typed into "See it as the student" are kept by that page, under names that start like this.
    for (const key of Object.keys(localStorage)) if (key.startsWith("worksheet ")) localStorage.removeItem(key);
  } catch {
    // Storage is blocked, so nothing was kept.
  }
  set({ open: undefined, kept: undefined });
  go("/");
  return true;
}
