// What can be done with one line: the form of its open spot, what was done to it with the way back, and its answer box. The list shows this under the line, the column beside the sheet.
import { ArrowUUpLeftIcon } from "@phosphor-icons/react";
import { blockAt } from "../../core/fix.ts";
import { flatText } from "../../core/text.ts";
import type { Block, TextBlock } from "../../core/types.ts";
import { FixForm } from "@/components/fix";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import type { Bench } from "@/lib/bench";
import { keep, setSteps } from "@/lib/desk";
import { sayWords } from "@/lib/heard";
import type { Spot } from "@/lib/line";
import { stop } from "@/lib/voice";

interface Props {
  bench: Bench;
  /** Which line of the worksheet, or -1 for what is in no line. */
  line: number;
  onFinish: () => void;
}

export function LineWork({ bench, line, onFinish }: Props) {
  const { open, sheet, given, noSpace, spots, opened, done, add, undo, openNext } = bench;
  if (opened && (opened.path[0] ?? -1) === line) return <OpenSpot key={opened.key} bench={bench} spot={opened} />;
  const now = done?.line === line ? done.steps : [];
  const last = now[0] ?? open.steps.findLast(({ path, problem }) => path[0] === line && problem);
  const same = last && now.length < 2 ? bench.alike(last) : [];
  const block = sheet.blocks[line];
  const askable = (given || noSpace.includes(line)) && mayAsk(block);
  if (!last && !askable) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-lg">
      {last && (
        <>
          <p>{last.boxes ? "Every place to answer has its box now." : !last.fix ? "Left as it is." : now.length > 1 ? `${now.length} lines are fixed.` : last.path[0] === line ? "Fixed." : `Line ${last.path[0] + 1} is fixed too.`}</p>
          {now.length > 0 && (
            <Button key={now.map(({ path }) => path).join(" ")} autoFocus variant="primary" onClick={spots.length ? openNext : onFinish}>
              {spots.length ? "Next spot" : "Finish"}
            </Button>
          )}
          {same.length > 0 && <Button onClick={() => add(...same)}>Same for {same.length === 1 ? "the other one" : `the ${same.length} others`} like it</Button>}
          <Button variant="link" aria-label={now.length > 1 || last.boxes ? undefined : `Undo the last change to line ${last.path[0] + 1}`} onClick={() => undo(...(now.length ? now : [last]))}>
            <ArrowUUpLeftIcon aria-hidden />
            Undo
          </Button>
        </>
      )}
      {askable && <AnswerBox bench={bench} line={line} block={block} />}
    </div>
  );
}

/** Whether the student may have to answer this line, so its box can be changed. The rules that add the boxes miss some. A picture may be a question itself. */
const mayAsk = (block?: Block): block is TextBlock =>
  !!block && block.kind !== "table" && !block.parts.some(({ type }) => type === "blank") && (block.answer !== undefined || (block.kind === "heading" ? !!block.list || flatText(block.parts).includes("?") : block.parts.some((part) => part.type !== "image" || !part.decorative)));

function AnswerBox({ bench: { open }, line, block }: { bench: Bench; line: number; block: TextBlock }) {
  return (
    <label className="flex items-center gap-2">
      Answer box
      <Select
        aria-label={`Answer box for line ${line + 1}`}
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
function OpenSpot({ bench, spot }: { bench: Bench; spot: Spot }) {
  const { open, sheet, boxes, add, close } = bench;
  const { key, path, problem, box, said } = spot;
  const count = [...boxes.values()].flat().length;
  return (
    <div onKeyDown={(event) => event.key === "Escape" && !event.defaultPrevented && close()}>
      {problem ? (
        <FixForm
          block={path.length ? blockAt(sheet, path) : undefined}
          problem={problem}
          draft={open.drafts.get(key)}
          onDraft={(draft) => {
            if (draft.text.trim()) open.drafts.set(key, draft);
            else open.drafts.delete(key);
            void keep();
          }}
          onFix={(fix) => add({ path, fix, problem })}
          onLeave={() => add({ path, fix: null, problem })}
        />
      ) : (
        <form
          className="mt-3 grid max-w-[62ch] justify-items-start gap-4 text-lg"
          onSubmit={(event) => {
            event.preventDefault();
            add({ path: [], fix: null, boxes: true });
          }}
        >
          <p id="box-why">
            {said ? `The student hears "${said.trim()}" and has nowhere to type.` : spot.part === undefined ? "There is nowhere to type the answer." : "The student hears nothing here, so nobody knows that there is something to fill in."} Its box will be heard as "{sayWords(box!.name)}".
          </p>
          <Button type="submit" variant="primary" autoFocus aria-describedby="box-why">
            {count === 1 ? "Put in the box" : `Put in all ${count} boxes`}
          </Button>
        </form>
      )}
    </div>
  );
}
