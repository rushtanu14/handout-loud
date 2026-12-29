// The band along the bottom: the line that is read, in large type, and under it the whole worksheet as a track to jump on.
import { PauseIcon, PlayIcon } from "@phosphor-icons/react";
import { memo, type PointerEvent, useEffect, useLayoutEffect, useRef } from "react";
import { clip } from "../../core/text.ts";
import { Heard } from "@/components/heard";
import { Select } from "@/components/ui/select";
import { type Bench, placeOf } from "@/lib/bench";
import { useDesk } from "@/lib/desk";
import { spoken, type Stop } from "@/lib/line";
import { byKeyboard } from "@/lib/motion";
import { rate, setRate, stop, useReadingAt, useVoiceState } from "@/lib/voice";

/** `keys`: Space plays, and Up and Down go from line to line, wherever the focus is. */
export function Band({ bench, keys }: { bench: Bench; keys: boolean }) {
  const { blocks, stops, spots, current, playing, opened, playFrom, moveTo } = bench;
  const { unkept } = useDesk();
  const voice = useVoiceState();
  const at = useReadingAt(current.id);
  const band = useRef<HTMLElement>(null);
  const words = useRef<HTMLParagraphElement>(null);
  const i = stops.indexOf(current);
  const toggle = () => (playing ? stop() : void playFrom());
  const mute = voice === "none" && " This browser has no English voice of its own, so the words show without sound.";

  useEffect(() => {
    if (!keys) return;
    const press = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const on = (what: string) => !!(event.target as Element).closest?.(what);
      if (on("input, select, textarea, math-field, summary, [role=slider]")) return;
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (event.key === " " && !on("a, button")) toggle();
      else if (step) {
        moveTo(i + step);
        placeOf(stops[i + step]?.id)?.focus({ preventScroll: true }); // Tab goes on to the strips of that line
      } else return;
      event.preventDefault();
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, [keys, stops, i, playing]);

  // Nothing that has the focus may end up under the band, however high its words make it.
  useLayoutEffect(() => {
    const watch = new ResizeObserver(() =>
      document.documentElement.style.setProperty("--high", `${band.current!.offsetHeight}px`),
    );
    watch.observe(band.current!);
    return () => watch.disconnect();
  }, []);

  // Turns to the word that is said, like a page, when it is out of sight, or to the spot that is open, with some words before it.
  // The edge goes soft where the line goes on.
  useEffect(() => {
    const line = words.current!;
    const said = line.querySelector<HTMLElement>(".reading");
    const word = said ?? line.querySelector<HTMLElement>("[data-open]");
    const { clientWidth, clientHeight } = line;
    const wraps = getComputedStyle(line).whiteSpace !== "nowrap"; // on a small screen, in two rows
    const row = Math.floor((2 * (word?.offsetTop ?? 0)) / clientHeight); // it starts 2 pixels lower, under the domes of the row before
    const end = line.lastElementChild as HTMLElement | null;
    const goesOn = (left: number, top: number) =>
      !!end &&
      (end.offsetLeft + end.offsetWidth > left + clientWidth + 1 || end.offsetTop + end.offsetHeight > top + clientHeight + 4);
    const [x, y] = said ? [line.scrollLeft, line.scrollTop] : [0, 0];
    const clear = clientWidth - (!wraps && goesOn(x, y) ? 112 : 0); // nobody can read what stands in the soft edge
    const seen =
      !word ||
      (word.offsetLeft >= x &&
        word.offsetLeft + word.offsetWidth <= x + clear &&
        word.offsetTop >= y &&
        word.offsetTop + word.offsetHeight <= y + clientHeight + 4);
    const [left, top] = seen
      ? [x, y]
      : wraps
        ? [0, row && (row * clientHeight) / 2 + 2]
        : [said ? word.offsetLeft : Math.max(0, word.offsetLeft - clientWidth / 3), 0];
    if (left !== line.scrollLeft || top !== line.scrollTop)
      line.scrollTo({ left, top, behavior: byKeyboard() ? "instant" : "smooth" });
    line.toggleAttribute("data-on", goesOn(left, top));
    line.toggleAttribute("data-since", !said && left > 0);
  }, [at, current, opened]);

  return (
    <section ref={band} aria-label="Listen" className="z-10 bg-band text-band-foreground tall:fixed tall:inset-x-0 tall:bottom-0">
      {/* On a wide screen a long line runs off the side of the window, and turns when the voice gets there. The room after its end lets every word start the row. */}
      <div className="page flex items-center gap-4 pt-3 sheet:gap-5.5 sheet:pt-3.5 sheet:pr-0">
        <button
          type="button"
          aria-label={playing ? "Pause" : `Play from line ${current.line + 1}`}
          onClick={toggle}
          className="grid size-12 shrink-0 place-items-center rounded-full bg-band-foreground text-ink transition-[scale] duration-150 ease-out active:scale-[0.95] sheet:size-16"
        >
          {playing ? <PauseIcon weight="fill" className="size-6" /> : <PlayIcon weight="fill" className="size-6" />}
        </button>
        <div aria-hidden className="min-w-0 flex-1">
          <p className="leading-tight text-band-muted">What a blind student would hear</p>
          <p
            ref={words}
            className="relative h-[2lh] content-center-safe overflow-hidden text-[1.625rem] leading-[1.4] font-medium sheet:h-[1lh] sheet:text-[2.625rem] sheet:leading-[3.5rem] data-on:[mask-image:linear-gradient(#000_60%,transparent_115%)] sheet:whitespace-nowrap sheet:after:inline-block sheet:after:w-full sheet:[mask-image:linear-gradient(to_right,transparent,#000_var(--since,0px),#000_calc(100%-var(--on,0px)),transparent)]! sheet:data-on:[--on:7rem] sheet:data-since:[--since:3rem]"
          >
            <Heard pieces={current.pieces} at={at} opened={opened?.key} />
          </p>
        </div>
      </div>
      <div className="page pb-3">
        <Track stops={stops} i={i} moveTo={moveTo} />
        <div className="flex items-center justify-between gap-4 text-band-muted sheet:text-[1.0625rem]">
          {/* It can come up in the middle of the work, so it stands where the teacher looks. */}
          {unkept ? (
            <p role="alert" className="font-semibold text-band-foreground">
              {unkept}, so finish before you close or refresh this page.{mute}
            </p>
          ) : (
            <p>
              Line {current.line + 1} of {blocks.length}. {spots.length === 1 ? "1 spot" : `${spots.length || "No"} spots`} left.
              {mute || (keys && " Space plays, the arrow keys change the line.")}
            </p>
          )}
          <Select
            aria-label="Speed"
            defaultValue={rate}
            onChange={(event) => setRate(Number(event.target.value))}
            className="field-sizing-content border-transparent bg-transparent text-band-foreground [&>option]:text-ink"
          >
            {[0.75, 1, 1.5, 2].map((speed) => (
              <option key={speed} value={speed}>
                {speed}x
              </option>
            ))}
          </Select>
        </div>
      </div>
    </section>
  );
}

/** One bar for each line, as long as the line takes, and yellow where something is missing. A press goes to that line. */
function Track({ stops, i, moveTo }: { stops: Stop[]; i: number; moveTo: (i: number) => void }) {
  const jump = ({ type, clientX, buttons, currentTarget }: PointerEvent) => {
    if (!buttons) return;
    const to = Array.from(currentTarget.children).findLastIndex((bar) => bar.getBoundingClientRect().left <= clientX);
    if (to !== i || type === "pointerdown") moveTo(to);
  };
  const { line, row, pieces } = stops[i];
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Line"
      aria-valuemin={1}
      aria-valuemax={stops.length}
      aria-valuenow={i + 1}
      aria-valuetext={`Line ${line + 1}${row === undefined ? "" : `, row ${row + 1}`}: ${clip(spoken(pieces), 12) || "nothing is said"}`}
      className="-my-0.5 flex h-11 cursor-pointer touch-none items-center"
      style={{ columnGap: `min(5px, ${25 / stops.length}%)` }}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        jump(event);
      }}
      onPointerMove={jump}
      onKeyDown={(event) => {
        const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: stops.length - 1 }[
          event.key
        ];
        if (to === undefined) return;
        event.preventDefault();
        moveTo(to);
      }}
    >
      {stops.map((stop, k) => (
        <Bar key={stop.id} pieces={stop.pieces} read={k <= i} />
      ))}
    </div>
  );
}

const Bar = memo(function Bar({ pieces, read }: Pick<Stop, "pieces"> & { read: boolean }) {
  // What is said runs on to the next yellow part. Yellow keeps 3 pixels as long as there is room, so it can still be seen in a
  // packet of thirty pages.
  const parts: { missing: boolean; long: number }[] = [];
  for (const { text, spot, box } of pieces) {
    const missing = !!spot && !box;
    const last = parts.at(-1);
    if (last && !last.missing && !missing) last.long += text.length;
    else parts.push({ missing, long: missing ? Math.max(text.length, 6) : text.length });
  }
  const long = parts.reduce((sum, part) => sum + part.long, 0);
  return (
    <span
      className={`flex items-center gap-[min(1px,8%)] ${read ? "text-band-foreground" : "text-to-come"}`}
      style={{ flex: `${long} 1 ${3 * parts.filter(({ missing }) => missing).length}px` }}
    >
      {parts.map(({ missing, long }, i) => (
        <span
          key={i}
          className={missing ? "domes h-3.5" : "h-1.5 bg-current forced-color-adjust-none"}
          style={{ flex: `${long} 1 ${missing ? 3 : 0}px` }}
        />
      ))}
    </span>
  );
});
