// How the worksheet stands, and the way to the next spot.
import { ArrowUUpLeftIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import type { Bench } from "@/lib/bench";

export function Summary({ bench, onFinish }: { bench: Bench; onFinish: () => void }) {
  const { open, spots, notes, done, openNext, undo } = bench;
  const { steps, note } = open;
  const count = spots.length;
  const boxes = steps.find((step) => step.boxes);
  return (
    <section aria-labelledby="standing" className="grid justify-items-start gap-4 text-lg">
      <h2 id="standing" className="text-[2.125rem] leading-[1.1] font-bold">
        {count === 1 ? "1 spot a blind student would miss" : count ? `${count} spots a blind student would miss` : steps.length ? "No spots left" : "Nothing found that a blind student would miss"}
      </h2>
      {note && <p className="font-semibold">{note}</p>}
      <p>
        {count ? "Yellow domes mark them. " : "Listen to the page once yourself before you hand it out. "}
        What you hear is close to the NVDA screen reader at its default settings.
      </p>
      {boxes && !done && (
        <p>
          Every place to answer has its box.{" "}
          <Button variant="link" className="min-h-0 py-0" onClick={() => undo(boxes)}>
            <ArrowUUpLeftIcon aria-hidden />
            Take the boxes out
          </Button>
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {count > 0 && !done && (
          <Button variant="primary" onClick={openNext}>
            {steps.length ? "Next spot" : "Fix the first one"}
          </Button>
        )}
        <Button variant={count || done ? "secondary" : "primary"} onClick={onFinish}>
          {count ? `Finish with ${count === 1 ? "1 spot" : `${count} spots`} left` : "Finish"}
        </Button>
      </div>
      {notes.length > 0 && (
        <details open={notes.length < 4}>
          <summary className="cursor-pointer py-2 font-semibold">{notes.length === 1 ? "1 part of this file is" : `${notes.length} parts of this file are`} not on the student page</summary>
          <ul className="grid list-disc gap-1 pl-5">
            {notes.map(({ why, found }) => (
              <li key={found}>{why}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
