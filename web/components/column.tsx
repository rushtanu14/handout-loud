// How the worksheet stands: how many spots are left, the pile that one press can do, and the pile that only the teacher can do.
import { PlayIcon, StopIcon } from "@phosphor-icons/react";
import { type ReactNode, useEffect, useState } from "react";
import { ends } from "../../core/fix.ts";
import type { Group } from "../../core/groups.ts";
import { clip } from "../../core/text.ts";
import { Heard } from "@/components/heard";
import { Report } from "@/components/line-work";
import { Button } from "@/components/ui/button";
import type { Bench } from "@/lib/bench";
import type { Step } from "@/lib/desk";
import { kindOf, type Spot, whereOf } from "@/lib/line";
import { byKeyboard } from "@/lib/motion";
import { play, stop, useReadingAt } from "@/lib/voice";

const NAMES = { boxes: ["answer box", "answer boxes"], math: ["equation", "equations"], heading: ["heading", "headings"] };

interface Props {
  bench: Bench;
  /** The work on the line that is read, where it has no place beside the line itself. */
  children?: ReactNode;
  /** A question that can be done with the light off. */
  offer?: ReactNode;
  onFinish: () => void;
}

export function Column({ bench, children, offer, onFinish }: Props) {
  const { open, spots, sure, yours, notes, done, add, openNext } = bench;
  const [skipped, setSkipped] = useState<Group["kind"][]>([]);
  const count = useRunning(spots.length);
  const ticked = sure.filter(({ kind }) => !skipped.includes(kind));
  const many = ticked.reduce((sum, { spots }) => sum + spots.length, 0);
  const steps = ticked.flatMap(({ kind, spots }): Step[] => (kind === "boxes" ? [{ path: [], fix: null, boxes: true }] : spots.map(({ path, problem, fix }) => ({ path, problem, fix: fix! }))));
  return (
    <section aria-labelledby="standing" className="@container">
      <div className="grid gap-x-9 gap-y-4 text-lg @2xl:grid-cols-2">
        <div className="grid gap-2 @2xl:col-span-2">
          <h2 id="standing" tabIndex={-1} className="text-[2.125rem] leading-[1.1] font-bold">
            {count === 1 ? "1 spot a blind student would miss" : count ? `${count} spots a blind student would miss` : open.steps.length ? "No spots left" : "Nothing found that a blind student would miss"}
          </h2>
          {open.note && <p className="font-semibold">{open.note}</p>}
          <div className="grid min-h-11 content-center gap-2">
            {done && done.line === undefined ? <Report bench={bench} {...done} onFinish={onFinish} /> : children}
            <p className="not-only:hidden">{spots.length ? "Yellow domes mark them." : "Listen to the page once yourself before you hand it out."}</p>
          </div>
        </div>
        {sure.length > 0 && (
          <Pile title="These can be done for you" action={many > 0 && <Button variant={done ? "secondary" : "primary"} onClick={() => add(undefined, ...steps)}>{many === 1 ? "Do this one" : `Do these ${many}`}</Button>}>
            <ul>
              {sure.map((group) => (
                <Row
                  key={group.kind}
                  group={group}
                  ticked={ticked.includes(group)}
                  onTick={(on) => setSkipped(on ? skipped.filter((kind) => kind !== group.kind) : [...skipped, group.kind])}
                />
              ))}
            </ul>
          </Pile>
        )}
        {yours.length > 0 && (
          <Pile title="Only you can do these" action={!done && <Button variant={many ? "secondary" : "primary"} onClick={openNext}>Next spot</Button>}>
            <Spots bench={bench} />
          </Pile>
        )}
        <div className="flex flex-wrap content-start gap-3 @2xl:col-span-2">
          {offer}
          {!(done && !spots.length) && (
            <Button variant={spots.length ? "secondary" : "primary"} onClick={onFinish}>
              {spots.length ? `Finish with ${spots.length === 1 ? "1 spot" : `${spots.length} spots`} left` : "Finish"}
            </Button>
          )}
        </div>
        {notes.length > 0 && (
          <details open={notes.length < 4} className="@2xl:col-span-2">
            <summary className="cursor-pointer py-2 font-semibold">{notes.length === 1 ? "1 part of this file is" : `${notes.length} parts of this file are`} not on the student page</summary>
            <ul className="grid list-disc gap-1 pl-5">
              {notes.map(({ why, found }) => (
                <li key={found}>{why}</li>
              ))}
            </ul>
          </details>
        )}
        <p className="text-base text-muted-foreground @2xl:col-span-2">What you hear is close to the NVDA screen reader at its default settings.</p>
      </div>
    </section>
  );
}

function Pile({ title, action, children }: { title: string; action: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="border-t-2 border-foreground pt-2.5">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="font-bold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Both from shortly before the first word that differs, so a long line shows what changes in it. */
function fromChange(was: string, now: string): string[] {
  const [a, b] = [was, now].map((text) => text.split(" "));
  const from = Math.max(0, ends(a, b, (x, y) => x === y)[0] - 2);
  return [a, b].map((words) => (from ? "... " : "") + clip(words.slice(from).join(" "), 12));
}

/** One kind of spot that can be done for the teacher: a tick, and what is heard now and then. A press on the words reads both. */
function Row({ group: { kind, spots, was, now }, ticked, onTick }: { group: Group; ticked: boolean; onTick: (on: boolean) => void }) {
  const texts = fromChange(was, now);
  const at = [useReadingAt(`${kind} now`), useReadingAt(`${kind} then`)];
  const reading = Math.max(...at) >= 0;
  const Icon = reading ? StopIcon : PlayIcon;
  async function read() {
    if (reading) return stop();
    if (await play(`${kind} now`, texts[0])) void play(`${kind} then`, texts[1]);
  }
  return (
    <li>
      <label className="flex min-h-11 items-end gap-3 pb-1 font-semibold">
        <input type="checkbox" checked={ticked} onChange={({ target }) => onTick(target.checked)} className="mb-1 size-5 accent-foreground" />
        {spots.length} {NAMES[kind][spots.length === 1 ? 0 : 1]}
      </label>
      <button type="button" onClick={read} className="grid min-h-11 w-full grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 text-left text-base leading-snug hover:bg-muted">
        <Icon weight="fill" aria-label={reading ? "Stop" : "Play"} className="size-5" />
        {/* The end of a long line shows while it is read. */}
        <span className={reading ? "" : "*:truncate"}>
          <span className="block text-muted-foreground">
            Now "<Heard pieces={[{ text: texts[0] }]} at={at[0]} />"
          </span>
          <span className="block">
            Then "<Heard pieces={[{ text: texts[1] }]} at={at[1]} />"
          </span>
        </span>
      </button>
    </li>
  );
}

/** The spots of the teacher's own pile, in the order of the page. Most of a long list opens on request. */
function Spots({ bench: { yours, openSpot } }: { bench: Bench }) {
  const shown = yours.length > 6 ? 5 : yours.length;
  const list = (spots: Spot[]) => (
    <ul>
      {spots.map((spot) => (
        <li key={spot.key} className="border-border not-first:border-t">
          <button type="button" onClick={() => openSpot(spot)} className="block w-full py-2 text-left leading-snug hover:bg-muted">
            <span className="block font-semibold underline underline-offset-4">{kindOf(spot)}</span>
            <span className="block truncate text-base text-muted-foreground">
              {spot.problem!.found && `"${spot.problem!.found}", `}
              {whereOf(spot)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      {list(yours.slice(0, shown))}
      {yours.length > shown && (
        <details className="border-t border-border">
          <summary className="cursor-pointer py-2 font-semibold underline underline-offset-4">The other {yours.length - shown}</summary>
          {list(yours.slice(shown))}
        </details>
      )}
    </>
  );
}

/** Runs down to the new number while the strips sink, fast at first and then slower. */
function useRunning(count: number) {
  const [shown, setShown] = useState(count);
  useEffect(() => {
    if (shown <= count || byKeyboard()) return setShown(count);
    const timer = setTimeout(() => setShown(shown - Math.ceil((shown - count) / 4)), 50);
    return () => clearTimeout(timer);
  }, [shown, count]);
  return shown;
}
