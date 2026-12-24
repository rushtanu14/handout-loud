// When the light is on again: what the teacher did in the dark, the answers in blue ink, and what follows from it.
import { useEffect, useRef } from "react";
import type { Box, Boxes } from "../../core/boxes.ts";
import type { Block } from "../../core/types.ts";
import { Button } from "@/components/ui/button";
import { questionsOf, whatYouDid } from "@/lib/walk";

interface Props {
  blocks: Block[];
  boxes: Boxes;
  /** What came out of the dark. Where nothing was typed there is nothing to say, so then this must not be shown. */
  typed: ReadonlyMap<Box, string>;
  /** The question can be answered. */
  onDone: () => void;
  /** Back to the words the teacher wrote for this question, if there are any. */
  onWords?: () => void;
}

export function Light({ blocks, boxes, typed, onDone, onWords }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current!.focus({ preventScroll: true });
    // On a phone the list goes to its line in this same moment, and what is said here comes first.
    const frame = requestAnimationFrame(() => title.current!.scrollIntoView({ block: "nearest" }));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <section aria-labelledby="light" className="grid grid-cols-[minmax(0,1fr)] justify-items-start gap-4 text-lg">
      <h2 id="light" ref={title} tabIndex={-1} className="text-[2.125rem] leading-[1.1] font-bold">
        {whatYouDid(blocks, questionsOf(blocks, boxes), typed)}
      </h2>
      <dl className="on-paper grid w-full gap-3 px-4 py-3">
        {Array.from(typed, ([{ name }, answer]) => (
          <div key={name}>
            <dt className="text-base text-muted-foreground">{name}</dt>
            <dd className="pen text-2xl whitespace-pre-wrap wrap-break-word">{answer}</dd>
          </div>
        ))}
      </dl>
      <p>Handout Loud does not know if that is right. You do.</p>
      <div className="flex flex-wrap gap-3">
        <Button variant="primary" onClick={onDone}>
          It can be answered
        </Button>
        {onWords && <Button onClick={onWords}>Change my words</Button>}
      </div>
    </section>
  );
}
