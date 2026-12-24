/** One line as it is heard, cut at the places a student would miss. The wording is always the engine's own. */
export type Piece =
  | { kind: "words"; text: string }
  /** A place to mark. `silent`: nothing at all is said here. On the student page it can be an answer box, which does say something. */
  | { kind: "gap"; key: string; slabs: number; box?: string; silent?: boolean }
  | { kind: "break" };

/** What the voice is given. A gap says nothing unless it holds a box. */
export function spoken(line: Piece[]): string {
  return line.map((piece) => (piece.kind === "words" ? piece.text : piece.kind === "break" ? "\n" : (piece.box ?? ""))).filter(Boolean).join(" ");
}

/** The answer line of the sample worksheet, as the engine reads it. Kept as text so the first screen needs no engine. */
export const answerLine = (labelled: boolean): Piece[] =>
  ["x equals", "or x equals"].flatMap((text, i) => {
    const gap = { kind: "gap", key: `blank-${i + 3}`, slabs: 4 } as const;
    return [{ kind: "words", text }, labelled ? { ...gap, box: `Question 1, blank ${i + 1} of 2, after ${text}, edit` } : { ...gap, silent: true }];
  });
