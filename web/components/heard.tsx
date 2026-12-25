// A line in the words the student hears: domes where nothing is said, a foot of domes under words that do not help, and ink boxes
// where the student types.
import { type CSSProperties, memo } from "react";
import { nameOf, type Piece } from "@/lib/line";

interface Props {
  pieces: Piece[];
  /** The letter the voice has reached, or -1. The word it is in gets underlined. */
  at?: number;
  /** Makes every spot a button. Whoever holds the line listens for the press. */
  buttons?: boolean;
  /** The key of the spot that is open. */
  opened?: string;
}

export const Heard = memo(function Heard({ pieces, at = -1, buttons, opened }: Props) {
  let from = 0;
  return pieces.map(({ text, spot, box }, i) => {
    const [, before, words, after] = /^(\s*)([^]*?)(\s*)$/.exec(text)!;
    const said = <Words text={words} at={at < 0 ? -1 : at - from - before.length} />;
    from += text.length;
    const look = box ? "answer" : spot && (words ? "domes foot" : "domes gap");
    const shown = look ? (
      <span
        className={look}
        data-open={(spot && spot.key === opened) || undefined}
        style={{ "--wide": spot?.box ? 3.8 : 2 } as CSSProperties}
      >
        {said}
      </span>
    ) : (
      said
    );
    return (
      <span key={i}>
        {before}
        {buttons && spot && !box ? (
          <button
            type="button"
            data-spot={spot.key}
            aria-label={nameOf(spot)}
            aria-expanded={spot.key === opened}
            className="spot"
          >
            {shown}
          </button>
        ) : (
          shown
        )}
        {after}
      </span>
    );
  });
});

function Words({ text, at }: { text: string; at: number }) {
  const word =
    at < 0 ? undefined : [...text.matchAll(/\S+/g)].find(({ 0: word, index }) => at >= index && at <= index + word.length);
  if (!word) return text;
  const end = word.index + word[0].length;
  return (
    <>
      {text.slice(0, word.index)}
      <span className="reading">{word[0]}</span>
      {text.slice(end)}
    </>
  );
}
