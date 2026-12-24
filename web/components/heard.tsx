import { PlayIcon, StopIcon } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { type CSSProperties, Fragment, memo } from "react";
import { Button } from "@/components/ui/button";
import { type Piece, spoken } from "@/lib/line";
import { byKeyboard, fade } from "@/lib/motion";
import { play, stop, useReadingAt, useReadingId } from "@/lib/voice";

/** A line in the words the student hears: domes where nothing is said, and a mark under the word being read. */
export const Heard = memo(function Heard({ id, line }: { id: string; line: Piece[] }) {
  const at = useReadingAt(id);
  let from = 0; // counts letters the way `spoken` joins them, so the voice and the mark agree
  const words = (text: string) => {
    const start = from;
    from += text.length + 1;
    return Array.from(text.matchAll(/\S+/g), ({ 0: word, index }) => {
      const offset = at - start - index;
      return (
        <Fragment key={index}>
          <span className="relative">
            {word}
            {offset >= 0 && offset <= word.length && (
              <motion.span layoutId={`mark ${id}`} transition={fade} className="reading absolute inset-x-0 -bottom-[0.14em] h-[max(4px,0.1em)] rounded-full bg-foreground" />
            )}
          </span>{" "}
        </Fragment>
      );
    });
  };

  return (
    <>
      <span className="sr-only">
        {line.map((piece) => (piece.kind === "words" ? piece.text : piece.kind === "break" ? "." : (piece.box ?? (piece.silent ? "(silent)" : "(needs fixing)")))).join(" ")}
      </span>
      <span aria-hidden className="contents">
        {line.map((piece, i) => {
          if (piece.kind === "words") return <Fragment key={i}>{words(piece.text)}</Fragment>;
          if (piece.kind === "break") {
            from += 2;
            return <br key={i} />;
          }
          const box = piece.box && words(piece.box);
          return (
            <Fragment key={piece.key}>
              <span className="inline-grid items-center align-middle">
                <AnimatePresence initial={false}>
                  <motion.span
                    key={box ? "box" : "domes"}
                    initial={{ opacity: 0, transform: "scale(0.96)" }}
                    animate={{ opacity: 1, transform: "scale(1)" }}
                    exit={{ opacity: 0 }}
                    transition={byKeyboard() ? { duration: 0 } : fade}
                    className={`col-start-1 row-start-1 ${box ? "answer" : "paving"}`}
                    style={{ "--slabs": piece.slabs } as CSSProperties}
                  >
                    {box}
                  </motion.span>
                </AnimatePresence>
              </span>{" "}
            </Fragment>
          );
        })}
      </span>
    </>
  );
});

export const PlayButton = memo(function PlayButton({ id, line, name }: { id: string; line: Piece[]; name: string }) {
  const reading = useReadingId() === id;
  return (
    <Button variant="ghost" size="icon" aria-label={reading ? "Stop" : name} onClick={() => (reading ? stop() : void play(id, spoken(line)))}>
      {reading ? <StopIcon weight="fill" /> : <PlayIcon weight="fill" />}
    </Button>
  );
});
