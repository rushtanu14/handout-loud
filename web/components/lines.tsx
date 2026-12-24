// The worksheet as the list of lines a student hears. It is there on small screens, at 400% zoom, and when the page cannot be drawn.
import { useEffect } from "react";
import { Heard } from "@/components/heard";
import { LineWork } from "@/components/line-work";
import { type Bench, bringUp } from "@/lib/bench";
import { nameOf } from "@/lib/line";

export function Lines({ bench, onFinish }: { bench: Bench; onFinish: () => void }) {
  const { blocks, stops, spots, current, opened, press } = bench;
  const outside = spots.filter(({ path }) => !path.length);
  useEffect(() => {
    if (current !== stops[0]) bringUp(current.id); // back from the end, or from a wide window
  }, []);
  return (
    <div className="bg-paper px-2 py-5 text-ink shadow-paper max-sm:-mx-2 sm:px-8 sm:py-8" onClick={press}>
      {outside.map((spot) => (
        <button key={spot.key} type="button" data-spot={spot.key} aria-label={nameOf(spot)} aria-expanded={spot === opened} className="spot mb-2 block">
          <span className="domes gap" />
        </button>
      ))}
      <LineWork bench={bench} line={-1} onFinish={onFinish} />
      {/* A held Enter must not run through the spots, which open with their button ready. */}
      <ol className="grid gap-1 [overflow-anchor:none]" onKeyDown={(event) => event.repeat && event.key === "Enter" && !(event.target instanceof HTMLTextAreaElement) && event.preventDefault()}>
        {blocks.map((_, i) => (
          <li key={i} id={`line-${i + 1}`} tabIndex={-1}>
            {stops.filter(({ line }) => line === i).map((stop) => (
              <p key={stop.id} data-stop={stop.id} aria-current={stop === current || undefined} className="border-l-4 border-transparent py-1.5 pl-2.5 text-xl leading-[1.5] break-words aria-[current]:border-ink">
                <Heard pieces={stop.pieces} buttons opened={opened?.key} />
              </p>
            ))}
            <div className="pl-3.5 *:mb-5">
              <LineWork bench={bench} line={i} onFinish={onFinish} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
