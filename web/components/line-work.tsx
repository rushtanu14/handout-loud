// What can be done with one line: the form of its open spot, what was done to it with the way back, and its answer box. The list
// shows this under the line, the drawn page at its side.
import { ArrowUUpLeftIcon, XIcon } from "@phosphor-icons/react";
import { useEffect } from "react";
import { blockAt, isSideBySide } from "../../core/fix.ts";
import { say } from "../../core/listen.ts";
import { hasBlank } from "../../core/questions.ts";
import { clip } from "../../core/text.ts";
import type { Block, Path, TextBlock } from "../../core/types.ts";
import { FixForm } from "@/components/fix";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { type Bench, bringUpOpen, isBox } from "@/lib/bench";
import { keep, setSteps, type Step } from "@/lib/desk";
import { sayWords } from "@/lib/heard";
import { kindOf, type Spot } from "@/lib/line";
import { stop } from "@/lib/voice";
import { questionFor } from "@/lib/walk";

interface Props {
  bench: Bench;
  /** Which line of the worksheet, or -1 for what is in no line. */
  line: number;
  onFinish: () => void;
}

export function LineWork({ bench, line, onFinish }: Props) {
  const { open, opened, done, at, current, playing } = bench;
  if (opened && (opened.path[0] ?? -1) === line) return <OpenSpot key={opened.key} bench={bench} spot={opened} />;
  if (done?.line === line) return <Report bench={bench} {...done} onFinish={onFinish} />;
  // The rest comes with a press on the line, as in the column.
  if (playing || line !== current.line) return null;
  const before = open.steps.findLast((step) => step.path[0] === line && step.problem && !isBox(step));
  return (
    <>
      {before && (
        <Report
          bench={bench}
          line={line}
          steps={[before]}
          says={`Line ${line + 1} is ${before.fix ? "fixed" : "left as it is"}.`}
        />
      )}
      {at && <BoxMenu bench={bench} line={line} />}
    </>
  );
}

/**
 * What can be done about the boxes of a line that somebody went to. While the file has no place to answer, the words in the cells
 * of a table can have one too.
 */
function BoxMenu({ bench, line }: Pick<Props, "bench" | "line">) {
  const { open, sheet, given, bare, stops, current, add, undo } = bench;
  const block = sheet.blocks[line];
  const none = open.steps.find(({ path, fix }) => path[0] === line && fix?.kind === "answer-space" && fix.lines === null);
  if (none)
    return (
      <Button className="justify-self-start" onClick={() => undo(line, none)}>
        Give the boxes back
      </Button>
    );
  if (isSideBySide(block)) return given && <AnswerBox bench={bench} path={[line]} name={`line ${line + 1}`} />;
  const filled =
    block.kind === "table"
      ? !bare && stops.some((stop) => stop.line === line && stop.pieces.some(({ box }) => box))
      : hasBlank(block);
  if (filled)
    return (
      given && (
        <Button
          className="justify-self-start"
          onClick={() => add(line, { path: [line], fix: { kind: "answer-space", lines: null } })}
        >
          No boxes here
        </Button>
      )
    );
  if (block.kind !== "table")
    return (
      (given || bare || open.steps.some((step) => step.path[0] === line && isBox(step))) &&
      mayAsk(block) && <AnswerBox bench={bench} path={[line]} name={`line ${line + 1}`} />
    );
  const { row = 0 } = current;
  return (
    bare &&
    block.rows[row].flatMap((cell, c) =>
      cell.map(
        (words, k) =>
          mayAsk(words) && (
            <AnswerBox key={`${c} ${k}`} bench={bench} path={[line, row, c, k]} name={`"${clip(say(words), 4)}"`} />
          ),
      ),
    )
  );
}

interface ReportProps {
  bench: Bench;
  /** Where it was done. A whole pile is done at no line. */
  line?: number;
  /** What was done with one press. */
  steps: Step[];
  says: string;
  /** Missing for what was done a while ago. */
  onFinish?: () => void;
}

/** What was done, with the way on and the way back. */
export function Report({ bench: { spots, add, undo, alike, openNext }, line, steps, says, onFinish }: ReportProps) {
  const [{ path }, more] = steps;
  const same = more ? [] : alike(steps[0]);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-lg">
      <p>{says}</p>
      {onFinish && (
        <Button
          key={steps.map(({ path }) => path).join(" ")}
          autoFocus
          variant="primary"
          onClick={spots.length ? openNext : onFinish}
        >
          {spots.length ? "Next spot" : "Finish"}
        </Button>
      )}
      {same.length > 0 && (
        <Button onClick={() => add(line, ...same)}>
          Same for {same.length === 1 ? "the other one" : `the ${same.length} others`} like it
        </Button>
      )}
      <Button
        variant="link"
        aria-label={more || !path.length ? undefined : `Undo the last change to line ${path[0] + 1}`}
        onClick={() => undo(line, ...steps)}
      >
        <ArrowUUpLeftIcon aria-hidden />
        Undo
      </Button>
    </div>
  );
}

/**
 * Whether the student may have to answer this line, so its box can be changed. The rules that add the boxes miss some. A picture
 * may be a question itself, and a heading such as "Hypothesis" too.
 */
const mayAsk = (block: Block): block is TextBlock =>
  block.kind !== "table" &&
  !hasBlank(block) &&
  (block.answer !== undefined || block.parts.some((part) => part.type !== "image" || !part.decorative));

/** `name` says what the box comes after. Problems side by side have a box each, and get the size together. */
function AnswerBox({ bench: { open, sheet }, path, name }: { bench: Bench; path: Path; name: string }) {
  const block = blockAt(sheet, path) as TextBlock;
  const many = isSideBySide(block);
  const size =
    many && block.answer !== null
      ? block.parts.some((part) => part.type === "blank" && part.large)
        ? 3
        : 1
      : (block.answer ?? 0);
  const box = many ? "boxes" : "box";
  return (
    <label className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-lg">
      Answer {box} for {name}
      <Select
        value={size}
        onChange={(event) => {
          const lines = Number(event.target.value) as 0 | 1 | 3;
          stop();
          setSteps([
            ...open.steps.filter((step) => step.path.join() !== path.join() || step.fix?.kind !== "answer-space"),
            { path, fix: { kind: "answer-space", lines } },
          ]);
        }}
      >
        <option value={0}>No {box}</option>
        <option value={1}>Small {box}</option>
        <option value={3}>Large {box}</option>
      </Select>
    </label>
  );
}

/**
 * What a spot about a place to answer says, and what the teacher can say to it. The first answer is ready under Enter. The other
 * spots have a form in fix.tsx.
 */
function aboutBox(
  { sheet, count }: Bench,
  { path, problem, box, said, part }: Spot,
): { why: string; answers: [label: string, step: Step][] } | undefined {
  const give = (label: string, lines: 0 | 1 | 3 | null): [string, Step] => [
    label,
    { path: path.slice(0, 1), fix: { kind: "answer-space", lines }, problem },
  ];
  if (box) {
    const hears = said
      ? `The student hears "${said.trim()}" and has nowhere to type.`
      : part === undefined
        ? "There is nowhere to type the answer."
        : "The student hears nothing here, so nobody knows that there is something to fill in.";
    return {
      why: `${hears} Its box will be heard as "${sayWords(box.name)}".`,
      answers: [
        [count === 1 ? "Put in the box" : `Put in all ${count} boxes`, { path: [], fix: null, boxes: true }],
        give("No boxes here", null),
      ],
    };
  }
  const { code, why } = problem!;
  if (code === "no-place") return { why, answers: [["They only read it", { path: [], fix: null, problem }]] };
  if (code !== "no-box") return;
  const block = sheet.blocks[path[0]];
  const none = give("It needs no box", 0);
  if (block.kind === "table") return { why, answers: [none] };
  return {
    why: `The student hears "${clip(say(block), 25)}" and has nowhere to type.`,
    answers: [give("Give it a small box", 1), give("Give it a large box", 3), none],
  };
}

/** The form of the spot that is open. Escape closes it, and what was typed is kept. */
export function OpenSpot({ bench, spot }: { bench: Bench; spot: Spot }) {
  const { open, sheet, questions, add, close } = bench;
  const { key, path, problem } = spot;
  const line = path[0] ?? -1;
  const place = aboutBox(bench, spot);
  useEffect(() => queueMicrotask(bringUpOpen), []); // once the rest of the page is in its place
  return (
    <div
      className="@container grid w-full grid-cols-[minmax(0,1fr)] gap-2 text-lg"
      onKeyDown={(event) => event.key === "Escape" && !event.defaultPrevented && close()}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="py-1 text-xl font-bold">{kindOf(spot)}</h2>
        <button
          type="button"
          aria-label="Close"
          onClick={close}
          className="-mt-1 -mr-2.5 grid size-11 shrink-0 place-items-center hover:bg-muted"
        >
          <XIcon weight="bold" className="size-5" />
        </button>
      </div>
      {!place ? (
        <FixForm
          block={path.length ? blockAt(sheet, path) : undefined}
          problem={problem!}
          asked={questionFor(sheet.blocks, questions, line)}
          draft={open.drafts.get(key)}
          onDraft={(draft) => {
            if (draft.text.trim()) open.drafts.set(key, draft);
            else open.drafts.delete(key);
            void keep();
          }}
          onFix={(fix) => add(line, { path, fix, problem })}
          onLeave={() => add(line, { path, fix: null, problem })}
        />
      ) : (
        <form
          className="grid max-w-[62ch] justify-items-start gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            add(line, place.answers[0][1]);
          }}
        >
          <p id="box-why">{place.why}</p>
          <div className="flex flex-wrap gap-x-5 gap-y-3">
            {place.answers.map(([label, step], i) =>
              i ? (
                <Button key={label} onClick={() => add(line, step)}>
                  {label}
                </Button>
              ) : (
                <Button key={label} type="submit" variant="primary" autoFocus aria-describedby="box-why">
                  {label}
                </Button>
              ),
            )}
          </div>
        </form>
      )}
    </div>
  );
}
