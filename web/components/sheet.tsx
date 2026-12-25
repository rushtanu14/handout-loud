// The teacher's own Word page, drawn again after every fix, with domes wherever a blind student would miss something. Every strip
// of domes is a button.
import { cn } from "cn";
import { type CSSProperties, memo, type MouseEvent, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { type Bench, bringUp, inPlace, placeOf } from "@/lib/bench";
import { nameOf, type Spot, spotsIn, type Stop } from "@/lib/line";
import { byKeyboard } from "@/lib/motion";
import { measure, type Rect, type Strip } from "@/lib/places";
import type { Typed } from "@/lib/walk";

const FINGER = 15; // a finger needs 44 pixels, and a strip is 14 to 18 high

/** What is on the screen now. After a fix the old page stays until all of the new one is ready. */
interface Shown {
  high: number;
  stops: Stop[];
  places: Map<Stop, Rect & { end: number }>;
  strips: Map<Spot, Strip>;
  /** The strips that the last fix took away. They sink into the page. */
  gone: Strip[];
  motion?: "rise" | "sink";
  /** Where the window began on the sheet when a whole pile was done. Its strips sink from there down, one after the other. */
  wave?: number;
}

interface SheetProps {
  bench: Bench;
  /** What the teacher answered with the light off. */
  typed?: Typed;
  /** The form of the open spot, where there is room for it beside the sheet. */
  form?: ReactNode;
  onFail: () => void;
}

export function Sheet({ bench, typed, form, onFail }: SheetProps) {
  const { open, sheet, stops, spots, at, current, playing, opened, press, openSpot } = bench;
  const host = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<Shown>();
  /** The key of the strip that Tab has reached. */
  const [focused, setFocused] = useState<string>();

  // An ordinary effect waits until the light is on, and the light would go on over an empty page.
  useLayoutEffect(() => {
    let newest = true;
    async function redraw() {
      const { draw, fit } = await import("@/lib/draw");
      const drawing = await draw(open.bytes, open.steps, sheet);
      if (!newest) return;
      const { page, wide } = drawing;
      Object.assign(page.style, {
        position: "absolute",
        top: "0",
        left: "0",
        width: `${wide}px`,
        transform: `scale(${host.current!.clientWidth / wide})`,
        transformOrigin: "0 0",
        visibility: "hidden",
      });
      host.current!.append(page);
      page.getBoundingClientRect(); // from here on the browser knows which typefaces the page needs
      await Promise.allSettled([
        document.fonts.ready,
        ...Array.from(page.shadowRoot!.querySelectorAll("img"), (picture) => picture.decode()),
      ]);
      if (!newest) return page.remove();

      fit(drawing.lines);
      const { stripFor, stopAt } = measure(drawing, host.current!);
      const places = new Map(stops.map((stop) => [stop, stopAt(stop)]));
      const strips = new Map(spots.map((spot) => [spot, stripFor(spot)]));
      for (const { spot, box } of stops.flatMap(({ pieces }) => pieces)) if (spot && box) strips.set(spot, stripFor(spot, true));
      const left = new Set(spots.map(({ key }) => key));
      inPlace(current.id, () => {
        host.current!.replaceChildren(page);
        page.style.visibility = "visible";
        setShown((last) => {
          const gone = last
            ? [...last.strips].flatMap(([{ key }, strip]) => (strip.look === "box" || left.has(key) ? [] : [strip]))
            : [];
          const wave = gone.length > 1 ? Math.max(0, -host.current!.getBoundingClientRect().top) : undefined;
          return {
            high: page.getBoundingClientRect().height,
            stops,
            places,
            strips,
            gone,
            wave,
            motion: byKeyboard() ? undefined : last ? "sink" : "rise",
          };
        });
      });
      if (!shown && current !== stops[0]) bringUp(placeOf(current.id)); // back from the end, or from a narrow window
    }
    redraw().catch(() => newest && onFail());
    return () => void (newest = false);
  }, [stops]);

  /** The strip closest to a finger counts, also when the finger is a little beside it. */
  function pressed(event: MouseEvent) {
    const { clientX: x, clientY: y, target, currentTarget } = event;
    if ((event.nativeEvent as PointerEvent).pointerType === "touch" && !(target as Element).closest("[data-spot]")) {
      const near = Array.from(currentTarget.querySelectorAll<HTMLElement>("[data-spot]"), (strip) => {
        const { left, right, top, bottom } = strip.getBoundingClientRect();
        return { key: strip.dataset.spot, far: Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom)) };
      }).sort((a, b) => a.far - b.far)[0];
      const spot = near?.far < FINGER && spots.find(({ key }) => key === near.key);
      if (spot) return openSpot(spot);
    }
    press(event);
  }

  const strips = [...(shown?.strips ?? [])];
  const outside = strips.flatMap(([spot]) => (spot.path.length ? [] : [spot]));
  const formOf = (spot: Spot) => (spot.key === opened?.key ? form : undefined);
  // Where the column lies over the sheet, the strip that is open or has the focus comes out beside it, or else all of the line
  // that somebody went to.
  const right = ({ left, width }: Rect) => left + width;
  const strip = strips.find(([{ key }]) => key === (opened?.key ?? focused))?.[1];
  const line = at && !playing ? shown?.stops.find(({ id }) => id === current.id) : undefined;
  const ends = strip
    ? [right(strip.rects[0])]
    : line
      ? [
          shown!.places.get(line)!.end,
          ...line.pieces.flatMap(({ spot }) => (spot ? shown!.strips.get(spot)!.rects.map(right) : [])),
        ]
      : [];
  return (
    <div
      className={cn(
        "sheet relative isolate w-(--wide) [overflow-anchor:none]",
        !shown && "bg-paper shadow-paper",
        !byKeyboard() && "moves",
      )}
      style={{ height: shown?.high ?? "60vh", "--right": `${Math.max(0, ...ends)}px` } as CSSProperties}
      onClick={pressed}
      onFocus={({ target }) => setFocused(target.matches(":focus-visible") ? target.dataset.spot : undefined)}
      onBlur={() => setFocused(undefined)}
    >
      {/* A Word file can bring styles of its own. Whatever they do, they stay in here, under the domes. */}
      <div ref={host} aria-hidden inert className={cn("absolute inset-0 isolate [contain:strict]", shown && "shadow-paper")} />
      {outside.map((spot) => (
        <Domes
          key={spot.key}
          spot={spot}
          strip={shown!.strips.get(spot)!}
          open={spot === opened}
          form={formOf(spot)}
          motion={shown!.motion}
        />
      ))}
      {/* What a screen reader finds here is the list of lines. Every line lies over its place on the drawn page. */}
      <ol>
        {shown?.stops.map((stop) => (
          <Line
            key={stop.id}
            stop={stop}
            shown={shown}
            typed={typed}
            current={stop.id === current.id}
            {...(opened?.path[0] === stop.line && { opened: opened.key, form })}
          />
        ))}
      </ol>
      {shown?.motion === "sink" &&
        shown.gone.flatMap(({ look, rects }, i) =>
          rects.map((rect, k) => (
            <span
              key={`${i} ${k}`}
              aria-hidden
              className={cn("strip domes sink", look)}
              style={{ ...stripStyle(look, rect), ...waits(rect, shown.wave) }}
            />
          )),
        )}
    </div>
  );
}

interface LineProps {
  stop: Stop;
  shown: Shown;
  typed?: Typed;
  current: boolean;
  /** The key of the open spot, if it is in this line, and its form. */
  opened?: string;
  form?: ReactNode;
}

const Line = memo(function Line({ stop, shown: { places, strips, motion, wave }, typed, current, opened, form }: LineProps) {
  const place = places.get(stop)!;
  const spots = new Set(spotsIn([stop]));
  const boxes = stop.pieces.flatMap(({ spot, box }) => (spot && box ? strips.get(spot)!.rects[0] : []));
  return (
    <li
      id={stop.row === undefined ? `line-${stop.line + 1}` : undefined}
      data-stop={stop.id}
      tabIndex={-1}
      aria-current={current || undefined}
      className="line"
      style={rectStyle(place)}
    >
      {stop.pieces.map(({ text, spot, box }, i) => (
        <span key={i}>
          <span className="sr-only">{text}</span>
          {spot && box && (
            <span
              className={cn(
                "strip box",
                motion === "sink" && "appear",
                typed?.has(box.name) && "pen",
                !box.rows && "whitespace-nowrap",
              )}
              style={{
                ...(typed?.has(box.name) ? filledStyle : rectStyle)(strips.get(spot)!.rects[0], place, boxes),
                ...waits(strips.get(spot)!.rects[0], wave),
              }}
            >
              {typed?.get(box.name)}
            </span>
          )}
          {/* A spot can be in more than one piece of what is said, and needs one button. */}
          {spot && spots.delete(spot) && (
            <Domes
              spot={spot}
              strip={strips.get(spot)!}
              from={place}
              open={spot.key === opened}
              form={spot.key === opened && form}
              motion={motion}
            />
          )}
        </span>
      ))}
    </li>
  );
});

interface DomesProps {
  spot: Spot;
  strip: Strip;
  /** What the button lies in. */
  from?: Rect;
  open: boolean;
  form?: ReactNode;
  motion?: Shown["motion"];
}

/** A strip, and beside it its form when it is open. So Tab goes from one into the other, and then on to the next strip. */
function Domes({ spot, strip: { look, rects }, from, open, form, motion }: DomesProps) {
  const [first, ...more] = rects;
  return (
    <>
      <button
        type="button"
        data-spot={spot.key}
        aria-label={nameOf(spot)}
        aria-expanded={open}
        className={cn("strip domes", look, motion === "rise" && "rise")}
        style={{ ...stripStyle(look, first, from), "--wait": `${500 + Math.min(first.top, 1500)}ms` } as CSSProperties}
      >
        {look === "whole" && spot.said && <span className="word">{/^[^,]*/.exec(spot.said.trim())}</span>}
        {more.map((rect, i) => (
          <span key={i} className={cn("strip domes", look)} style={stripStyle(look, rect, first)} />
        ))}
      </button>
      {form && (
        <Hung strip={{ look, rects }} from={from}>
          {form}
        </Hung>
      )}
    </>
  );
}

/**
 * The form hangs from a line of ink. It runs under the words from the strip to the edge of the sheet, and on along the top of the
 * form.
 */
function Hung({
  strip: { look, rects },
  from = { left: 0, top: 0 },
  children,
}: Pick<DomesProps, "strip"> & { from?: Pick<Rect, "left" | "top">; children: ReactNode }) {
  const { left, top, width, height } = rects.at(-1)!;
  const start = left + width;
  // A picture has to be in sight while it is described, so there the line starts near its top.
  const at = Math.round(look === "whole" ? top + 12 : top + height + 1) - from.top;
  const moves = byKeyboard() ? "" : "moves";
  return (
    <>
      <span
        aria-hidden
        className={cn("ink-line", moves)}
        style={{ left: start - from.left, top: at, width: `calc(var(--wide) - ${start}px)` }}
      />
      {/* A press in here is no press on the line. */}
      <div
        className={cn("hung", moves)}
        style={{ left: `calc(var(--wide) - ${from.left}px)`, top: at }}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </>
  );
}

const rectStyle = (
  { left, top, width, height }: Rect,
  from: Pick<Rect, "left" | "top"> = { left: 0, top: 0 },
): CSSProperties => ({ left: left - from.left, top: top - from.top, width, height });
/** A long answer goes over the edge of its box, as it would on paper, but not into the next box. */
const filledStyle = (rect: Rect, from: Rect, boxes: Rect[]): CSSProperties => {
  const { width: minWidth, height: minHeight, ...at } = rectStyle(rect, from);
  const next = boxes
    .filter(({ left, top }) => left > rect.left && Math.abs(top - rect.top) < rect.height)
    .map(({ left }) => left - 4);
  return {
    ...at,
    minWidth,
    minHeight,
    width: "max-content",
    maxWidth: `max(${rect.width}px, min(var(--wide) - 40px, ${Math.min(9999, ...next)}px) - ${rect.left}px)`,
  };
};
/** How long something waits until the wave down the page has reached it. */
const waits = ({ top }: Rect, wave = Infinity) => ({ "--wait": `${Math.min(Math.max(top - wave, 0), 800)}ms` }) as CSSProperties;
/** What is covered whole gets as many rows of domes as fit, and two of them hold the word. */
const stripStyle = (look: Strip["look"], rect: Rect, from?: Rect) =>
  ({ ...rectStyle(rect, from), "--rows": look === "whole" ? 2 * Math.max(2, Math.round(rect.height / 55)) : 2 }) as CSSProperties;
