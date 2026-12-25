// The worksheet as the list of lines a student hears. It is there on small screens, at 400% zoom, and when the page cannot be
// drawn.
import { type ReactNode, useEffect } from "react";
import { Heard } from "@/components/heard";
import { LineWork } from "@/components/line-work";
import { type Bench, bringUp, placeOf } from "@/lib/bench";
import { nameOf } from "@/lib/line";

interface Props {
  bench: Bench;
  onFinish: () => void;
  /** What else can be done at the line that is read now. */
  offer: ReactNode;
}

export function Lines({ bench, onFinish, offer }: Props) {
  const { blocks, stops, spots, current, opened, playing, press } = bench;
  const outside = spots.filter(({ path }) => !path.length);
  useEffect(() => {
    if (current !== stops[0]) bringUp(placeOf(current.id)); // back from the end, or from a wide window
  }, []);
  return (
    <div className="on-paper px-2 py-5 max-sm:-mx-2 sm:px-8 sm:py-8" onClick={press}>
      <div className="mb-5 grid justify-items-start gap-3 pl-3.5 empty:hidden">
        {outside.map((spot) => (
          <button
            key={spot.key}
            type="button"
            data-spot={spot.key}
            aria-expanded={spot === opened}
            className="spot text-lg text-muted-foreground"
          >
            <span className="domes gap" /> {nameOf(spot)}
          </button>
        ))}
        <LineWork bench={bench} line={-1} onFinish={onFinish} />
      </div>
      {/* A held Enter must not run through the spots, which open with their button ready. */}
      <ol
        className="grid gap-1 [overflow-anchor:none]"
        onKeyDown={(event) =>
          event.repeat && event.key === "Enter" && !(event.target instanceof HTMLTextAreaElement) && event.preventDefault()
        }
      >
        {blocks.map((_, i) => (
          <li key={i} id={`line-${i + 1}`} tabIndex={-1}>
            {stops
              .filter(({ line }) => line === i)
              .flatMap((stop, _, its) => [
                <p
                  key={stop.id}
                  data-stop={stop.id}
                  aria-current={stop === current || undefined}
                  className="border-l-4 border-transparent py-1.5 pl-2.5 text-xl leading-[1.5] wrap-anywhere aria-[current]:border-foreground"
                >
                  <Heard pieces={stop.pieces} buttons opened={opened?.key} />
                </p>,
                // Under the row of a table that somebody went to. A form stays under all of them, because the voice may go on to
                // the next row.
                stop === (i === current.line && !opened && !playing ? current : its.at(-1)) && (
                  <div key="work" className="pl-3.5 *:mb-5">
                    <LineWork bench={bench} line={i} onFinish={onFinish} />
                    {i === current.line && offer}
                  </div>
                ),
              ])}
          </li>
        ))}
      </ol>
    </div>
  );
}
