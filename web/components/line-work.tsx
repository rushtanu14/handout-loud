// What can be done with one line: the form of its open spot, what was done to it with the way back, and its answer box. The list shows this under the line, the drawn page at its side.
import { ArrowUUpLeftIcon, XIcon } from "@phosphor-icons/react";
import { useEffect } from "react";
import { blockAt } from "../../core/fix.ts";
import { flatText } from "../../core/text.ts";
import type { Block, TextBlock } from "../../core/types.ts";
import { FixForm } from "@/components/fix";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { type Bench, bringUpOpen } from "@/lib/bench";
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
  const { open, sheet, given, noSpace, opened, done, current, playing } = bench;
  if (opened && (opened.path[0] ?? -1) === line) return <OpenSpot key={opened.key} bench={bench} spot={opened} />;
  const block = sheet.blocks[line];
  if (done?.line === line) return <Report bench={bench} {...done} onFinish={onFinish} />;
  // The rest comes with a press on the line, as in the column. Only where a box may be missing, its menu is always there.
  const here = !playing && line === current.line;
  const before = here && open.steps.findLast(({ path, problem }) => path[0] === line && problem);
  const askable = noSpace.includes(line) ? block.kind !== "table" : here && given && mayAsk(block);
  return (
    <>
      {before && <Report bench={bench} line={line} steps={[before]} says={`Line ${line + 1} is ${before.fix ? "fixed" : "left as it is"}.`} />}
      {askable && <AnswerBox bench={bench} line={line} block={block as TextBlock} />}
    </>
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
        <Button key={steps.map(({ path }) => path).join(" ")} autoFocus variant="primary" onClick={spots.length ? openNext : onFinish}>
          {spots.length ? "Next spot" : "Finish"}
        </Button>
      )}
      {same.length > 0 && <Button onClick={() => add(line, ...same)}>Same for {same.length === 1 ? "the other one" : `the ${same.length} others`} like it</Button>}
      <Button variant="link" aria-label={more || !path.length ? undefined : `Undo the last change to line ${path[0] + 1}`} onClick={() => undo(line, ...steps)}>
        <ArrowUUpLeftIcon aria-hidden />
        Undo
      </Button>
    </div>
  );
}

/** Whether the student may have to answer this line, so its box can be changed. The rules that add the boxes miss some. A picture may be a question itself. */
const mayAsk = (block?: Block): block is TextBlock =>
  !!block && block.kind !== "table" && !block.parts.some(({ type }) => type === "blank") && (block.answer !== undefined || (block.kind === "heading" ? !!block.list || flatText(block.parts).includes("?") : block.parts.some((part) => part.type !== "image" || !part.decorative)));

function AnswerBox({ bench: { open }, line, block }: { bench: Bench; line: number; block: TextBlock }) {
  return (
    <label className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 text-lg">
      Answer box for line {line + 1}
      <Select
        value={block.answer ?? 0}
        onChange={(event) => {
          const lines = Number(event.target.value) as 0 | 1 | 3;
          stop();
          setSteps([...open.steps.filter(({ path, fix }) => path[0] !== line || fix?.kind !== "answer-space"), { path: [line], fix: { kind: "answer-space", lines } }]);
        }}
      >
        <option value={0}>No box</option>
        <option value={1}>Small box</option>
        <option value={3}>Large box</option>
      </Select>
    </label>
  );
}

/** The form of the spot that is open. Escape closes it, and what was typed is kept. */
export function OpenSpot({ bench, spot }: { bench: Bench; spot: Spot }) {
  const { open, sheet, count, questions, add, close } = bench;
  const { key, path, problem, box, said, part } = spot;
  const line = path[0] ?? -1;
  useEffect(() => queueMicrotask(bringUpOpen), []); // once the rest of the page is in its place
  return (
    <div className="@container grid w-full grid-cols-[minmax(0,1fr)] gap-2 text-lg" onKeyDown={(event) => event.key === "Escape" && !event.defaultPrevented && close()}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="py-1 text-xl font-bold">{kindOf(spot)}</h2>
        <button type="button" aria-label="Close" onClick={close} className="-mt-1 -mr-2.5 grid size-11 shrink-0 place-items-center hover:bg-muted">
          <XIcon weight="bold" className="size-5" />
        </button>
      </div>
      {problem ? (
        <FixForm
          block={path.length ? blockAt(sheet, path) : undefined}
          problem={problem}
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
            add(line, { path: [], fix: null, boxes: true });
          }}
        >
          <p id="box-why">
            {said ? `The student hears "${said.trim()}" and has nowhere to type.` : part === undefined ? "There is nowhere to type the answer." : "The student hears nothing here, so nobody knows that there is something to fill in."} Its box will be heard as "{sayWords(box!.name)}".
          </p>
          <Button type="submit" variant="primary" autoFocus aria-describedby="box-why">
            {count === 1 ? "Put in the box" : `Put in all ${count} boxes`}
          </Button>
        </form>
      )}
    </div>
  );
}
