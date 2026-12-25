// The teacher's own Word page, drawn again after every fix, with domes wherever a blind student would miss something. Every strip of domes is a button.
import { cn } from "cn";
import { type CSSProperties, memo, type MouseEvent, useLayoutEffect, useRef, useState } from "react";
import type { Box } from "../../core/boxes.ts";
import { type Bench, bringUp, inPlace, placeOf } from "@/lib/bench";
import { nameOf, type Spot, spotsIn, type Stop } from "@/lib/line";
import { byKeyboard } from "@/lib/motion";
import { measure, type Rect, type Strip, WIDE } from "@/lib/places";

const FINGER = 13; // a finger needs 44 pixels, and a strip is 18 high

/** What is on the screen now. After a fix the old page stays until all of the new one is ready. */
interface Shown {
  high: number;
  stops: Stop[];
  places: Map<Stop, Rect>;
  strips: Map<Spot, Strip>;
  /** The strips that the last fix took away. They sink into the page. */
  gone: Strip[];
  motion?: "rise" | "sink";
}

/** `typed` is what the teacher answered with the light off. */
export function Sheet({ bench, typed, onFail }: { bench: Bench; typed?: ReadonlyMap<Box, string>; onFail: () => void }) {
  const { open, sheet, stops, spots, current, opened, press, openSpot } = bench;
  const host = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<Shown>();

  // An ordinary effect waits until the light is on, and the light would go on over an empty page.
  useLayoutEffect(() => {
    let newest = true;
    async function redraw() {
      const { draw } = await import("@/lib/draw");
      const drawing = await draw(open.bytes, open.steps, sheet);
      if (!newest) return;
      const { page, wide } = drawing;
      Object.assign(page.style, { position: "absolute", top: "0", left: "0", width: `${wide}px`, transform: `scale(${WIDE / wide})`, transformOrigin: "0 0", visibility: "hidden" });
      host.current!.append(page);
      page.getBoundingClientRect(); // from here on the browser knows which typefaces the page needs
      await Promise.allSettled([document.fonts.ready, ...Array.from(page.shadowRoot!.querySelectorAll("img"), (picture) => picture.decode())]);
      if (!newest) return page.remove();

      const { stripFor, stopAt } = measure(drawing, host.current!);
      const places = new Map(stops.map((stop) => [stop, stopAt(stop)]));
      const strips = new Map(spots.map((spot) => [spot, stripFor(spot)]));
      for (const { spot, box } of stops.flatMap(({ pieces }) => pieces)) if (spot && box) strips.set(spot, stripFor(spot, true));
      const left = new Set(spots.map(({ key }) => key));
      inPlace(current.id, () => {
        host.current!.replaceChildren(page);
        page.style.visibility = "visible";
        setShown((last) => ({
          high: page.getBoundingClientRect().height,
          stops,
          places,
          strips,
          gone: last ? [...last.strips].flatMap(([{ key }, strip]) => (strip.look === "box" || left.has(key) ? [] : [strip])) : [],
          motion: byKeyboard() ? undefined : last ? "sink" : "rise",
        }));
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

  const outside = shown ? [...shown.strips.keys()].filter(({ path }) => !path.length) : [];
  return (
    <div className={cn("relative isolate [overflow-anchor:none]", !shown && "bg-paper shadow-paper")} style={{ width: WIDE, height: shown?.high ?? "60vh" }} onClick={pressed}>
      <div ref={host} aria-hidden inert />
      {outside.map((spot) => (
        <Domes key={spot.key} spot={spot} strip={shown!.strips.get(spot)!} open={spot === opened} motion={shown!.motion} />
      ))}
      {/* What a screen reader finds here is the list of lines. Every line lies over its place on the drawn page. */}
      <ol>
        {shown?.stops.map((stop) => (
          <Line key={stop.id} stop={stop} shown={shown} typed={typed} current={stop.id === current.id} opened={opened?.path[0] === stop.line ? opened.key : undefined} />
        ))}
      </ol>
      {shown?.motion === "sink" && shown.gone.flatMap(({ look, rects }, i) => rects.map((rect, k) => <span key={`${i} ${k}`} aria-hidden className={cn("strip domes sink", look)} style={stripStyle(look, rect)} />))}
    </div>
  );
}

interface LineProps {
  stop: Stop;
  shown: Shown;
  typed?: ReadonlyMap<Box, string>;
  current: boolean;
  /** The key of the open spot, if it is in this line. */
  opened?: string;
}

const Line = memo(function Line({ stop, shown: { places, strips, motion }, typed, current, opened }: LineProps) {
  const place = places.get(stop)!;
  const spots = new Set(spotsIn([stop]));
  const boxes = stop.pieces.flatMap(({ spot, box }) => (spot && box ? strips.get(spot)!.rects[0] : []));
  return (
    <li id={stop.row === undefined ? `line-${stop.line + 1}` : undefined} data-stop={stop.id} tabIndex={-1} aria-current={current || undefined} className="line" style={rectStyle(place)}>
      {stop.pieces.map(({ text, spot, box }, i) => (
        <span key={i}>
          <span className="sr-only">{text}</span>
          {spot && box && (
            <span className={cn("strip box", motion === "sink" && "appear", typed?.has(box) && "pen", !box.rows && "whitespace-nowrap")} style={(typed?.has(box) ? filledStyle : rectStyle)(strips.get(spot)!.rects[0], place, boxes)}>
              {typed?.get(box)}
            </span>
          )}
          {/* A spot can be in more than one piece of what is said, and needs one button. */}
          {spot && spots.delete(spot) && <Domes spot={spot} strip={strips.get(spot)!} from={place} open={spot.key === opened} motion={motion} />}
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
  motion?: Shown["motion"];
}

function Domes({ spot, strip: { look, rects }, from, open, motion }: DomesProps) {
  const [first, ...more] = rects;
  return (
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
  );
}

const rectStyle = ({ left, top, width, height }: Rect, from: Pick<Rect, "left" | "top"> = { left: 0, top: 0 }): CSSProperties => ({ left: left - from.left, top: top - from.top, width, height });
/** A long answer goes over the edge of its box, as it would on paper, but not into the next box. */
const filledStyle = (rect: Rect, from: Rect, boxes: Rect[]): CSSProperties => {
  const { width: minWidth, height: minHeight, ...at } = rectStyle(rect, from);
  const next = boxes.filter(({ left, top }) => left > rect.left && Math.abs(top - rect.top) < rect.height).map(({ left }) => left - 4);
  return { ...at, minWidth, minHeight, width: "max-content", maxWidth: Math.max(rect.width, Math.min(WIDE - 40, ...next) - rect.left) };
};
/** What is covered whole gets as many rows of domes as fit, and two of them hold the word. */
const stripStyle = (look: Strip["look"], rect: Rect, from?: Rect) => ({ ...rectStyle(rect, from), "--rows": look === "whole" ? 2 * Math.max(2, Math.round(rect.height / 55)) : 2 }) as CSSProperties;
