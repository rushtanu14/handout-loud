// The teacher's own Word page, drawn again after every fix, with domes wherever a blind student would miss something. Every strip of domes is a button.
import { cn } from "cn";
import { type CSSProperties, type MouseEvent, useEffect, useRef, useState } from "react";
import { type Bench, inPlace } from "@/lib/bench";
import { nameOf, type Spot, type Stop } from "@/lib/line";
import { byKeyboard } from "@/lib/motion";
import { measure, type Rect, type Strip } from "@/lib/places";

const WIDE = 760;
const FINGER = 13; // a finger needs 44 pixels, and a strip is 18 high

/** A drawing on the screen, with what belongs to it. After a fix the old one stays until all of the new one is ready. */
interface Shown {
  high: number;
  stops: Stop[];
  outside: Spot[];
  places: Map<Stop, Rect>;
  strips: Map<Spot, Strip>;
  /** The strips that the last fix took away. They sink into the page. */
  gone: Strip[];
  motion: "rise" | "sink" | "none";
}

export function Sheet({ bench, onFail }: { bench: Bench; onFail: () => void }) {
  const { open, sheet, stops, spots, current, opened, press, openSpot } = bench;
  const host = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<Shown>();

  useEffect(() => {
    let newest = true;
    async function redraw() {
      const { draw } = await import("@/lib/draw");
      const drawing = await draw(open.bytes, open.steps, sheet);
      if (!newest) return;
      const { page, wide } = drawing;
      const scale = WIDE / wide;
      Object.assign(page.style, { position: "absolute", top: "0", left: "0", width: `${wide}px`, transform: `scale(${scale})`, transformOrigin: "0 0", visibility: "hidden" });
      host.current!.append(page);
      page.getBoundingClientRect(); // from here on the browser knows which typefaces the page needs
      await Promise.allSettled([document.fonts.ready, ...Array.from(page.shadowRoot!.querySelectorAll("img"), (picture) => picture.decode())]);
      if (!newest) return discard(page);
      const { stripFor, stopAt } = measure(drawing, host.current!);
      const outside = spots.filter(({ path }) => !path.length);
      const strips = new Map([...outside.map((spot) => [spot, false] as const), ...stops.flatMap(({ pieces }) => pieces.flatMap(({ spot, box }) => (spot ? [[spot, !!box] as const] : [])))].map(([spot, given]) => [spot, stripFor(spot, given)]));
      const next = { high: page.offsetHeight * scale, stops, outside, places: new Map(stops.map((stop) => [stop, stopAt(stop)])), strips };
      const keys = new Set(spots.map(({ key }) => key));
      inPlace(current.id, () => {
        for (const old of [...host.current!.children]) if (old !== page) discard(old);
        page.style.visibility = "visible";
        setShown((last) => ({
          ...next,
          gone: last ? [...last.strips].flatMap(([{ key }, strip]) => (strip.look !== "box" && !keys.has(key) ? [strip] : [])) : [],
          motion: byKeyboard() ? "none" : last ? "sink" : "rise",
        }));
      });
    }
    redraw().catch(() => newest && onFail());
    return () => void (newest = false);
  }, [stops]);
  useEffect(() => {
    const paper = host.current!;
    return () => [...paper.children].forEach(discard);
  }, []);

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

  const { places, strips, outside = [], gone = [], motion } = shown ?? {};
  let nth = 0;
  const strip = (spot: Spot, given = false, from: Rect = { left: 0, top: 0, width: 0, height: 0 }) => {
    const { look, rects } = strips!.get(spot)!;
    const [style, ...more] = rects.map((rect, i) => boxStyle(rect, i ? rects[0] : from));
    if (given) return <span aria-hidden className={cn("strip box", motion === "sink" && "appear")} style={style} />;
    return (
      <button
        type="button"
        data-spot={spot.key}
        aria-label={nameOf(spot)}
        aria-expanded={spot.key === opened?.key}
        className={cn("strip domes", look, motion === "rise" && "rise")}
        style={{ ...style, "--rows": rowsIn(look, rects[0]), "--wait": `${500 + Math.min(40 * nth++, 1500)}ms` } as CSSProperties}
      >
        {look === "whole" && spot.said && <span className="word">{/^[^,]*/.exec(spot.said.trim())}</span>}
        {more.map((style, i) => (
          <span key={i} className={cn("strip domes", look)} style={style} />
        ))}
      </button>
    );
  };

  return (
    <div className={cn("relative isolate w-[760px] [overflow-anchor:none]", !shown && "bg-paper shadow-paper")} style={{ height: shown?.high ?? "60vh" }} onClick={pressed}>
      <div ref={host} aria-hidden inert />
      {outside.map((spot) => (
        <span key={spot.key}>{strip(spot)}</span>
      ))}
      {/* What a screen reader finds here is the list of lines. Every line lies over its place on the drawn page. */}
      <ol>
        {shown?.stops.map((stop) => {
          const place = places!.get(stop)!;
          return (
            <li key={stop.id} id={stop.row === undefined ? `line-${stop.line + 1}` : undefined} data-stop={stop.id} aria-current={stop.id === current.id || undefined} className="line" style={boxStyle(place)}>
              {stop.pieces.map(({ text, spot, box }, i) => (
                <span key={i}>
                  <span className="sr-only">{text}</span>
                  {spot && strip(spot, !!box, place)}
                </span>
              ))}
            </li>
          );
        })}
      </ol>
      {motion === "sink" && gone.flatMap(({ look, rects }, i) => rects.map((rect, k) => <span key={`${i} ${k}`} aria-hidden className={cn("strip domes sink", look)} style={{ ...boxStyle(rect), "--rows": rowsIn(look, rect) } as CSSProperties} />))}
    </div>
  );
}

const boxStyle = ({ left, top, width, height }: Rect, from: Pick<Rect, "left" | "top"> = { left: 0, top: 0 }): CSSProperties => ({ left: left - from.left, top: top - from.top, width, height });
/** What is covered whole gets as many rows of domes as fit. */
const rowsIn = (look: Strip["look"], { height }: Rect) => (look === "whole" ? 2 * Math.max(1, Math.round(height / 55)) : 2);

/** Takes a page away, with the pictures that were made for it. */
function discard(page: Element) {
  for (const picture of page.shadowRoot!.querySelectorAll("img")) if (picture.src.startsWith("blob:")) URL.revokeObjectURL(picture.src);
  page.remove();
}
