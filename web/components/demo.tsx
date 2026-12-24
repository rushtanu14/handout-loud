import { PlayIcon, StopIcon } from "@phosphor-icons/react";
import { use, useState } from "react";
import type { Block, Part } from "../../core/types.ts";
import { Heard } from "@/components/heard";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ready } from "@/lib/engine";
import { spoken, type Stop } from "@/lib/line";
import { prepare } from "@/lib/sample";
import { play, stop, useReadingAt } from "@/lib/voice";

export const sample = Promise.all([fetch("/sample.docx").then((answer) => answer.arrayBuffer()), ready]).then(([file]) => prepare(new Uint8Array(file)));

/** One row for each check, made on the spot from the sample worksheet by the same code the tool uses. */
export function Spots() {
  const { rows } = use(sample);
  const [after, setAfter] = useState(false);
  return (
    <>
      <ToggleGroup
        aria-label="Hear the worksheet"
        value={[after ? "after" : "before"]}
        onValueChange={([value]) => {
          if (!value) return;
          stop();
          setAfter(value === "after");
        }}
      >
        <ToggleGroupItem value="before">Before fixing</ToggleGroupItem>
        <ToggleGroupItem value="after">After fixing</ToggleGroupItem>
      </ToggleGroup>

      <div className="relative mt-8">
        <div aria-hidden className="absolute inset-y-0 left-0 hidden w-[calc((100%-2.5rem)*5/12)] bg-paper shadow-paper lg:block" />
        <ul className="relative grid gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-x-10 lg:gap-y-0">
          {rows.map(({ code, block, why, done, ...line }, i) => (
            <li key={code} className="grid gap-4 lg:col-span-2 lg:grid-cols-subgrid">
              <div aria-hidden className="bg-paper px-5 py-4 text-lg text-ink shadow-paper lg:bg-transparent lg:px-8 lg:py-7 lg:shadow-none">
                <Printed block={block} />
              </div>
              <Example id={code} stops={after ? line.after : line.before} name={`Play spot ${i + 1}`} about={after ? done : why} />
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function Example({ id, stops, name, about }: { id: string; stops: Stop[]; name: string; about: string }) {
  const at = useReadingAt(id);
  let from = 0; // where each row starts in what the voice is given
  return (
    <div className="flex items-start gap-3 lg:py-5">
      <Button className="size-11 px-0" aria-label={at < 0 ? name : "Stop"} onClick={() => (at < 0 ? void play(id, stops.map(({ pieces }) => spoken(pieces)).join("\n")) : stop())}>
        {at < 0 ? <PlayIcon weight="fill" /> : <StopIcon weight="fill" />}
      </Button>
      <div className="min-w-0 pt-1">
        {stops.map(({ id, pieces }) => {
          const start = from;
          from += spoken(pieces).length + 1;
          return (
            <p key={id} className="text-2xl leading-[1.45] font-medium">
              <Heard pieces={pieces} at={at < start || at >= from ? -1 : at - start} />
            </p>
          );
        })}
        <p className="mt-1 max-w-[62ch] text-lg text-muted-foreground">{about}</p>
      </div>
    </div>
  );
}

export function StudentPage() {
  return <iframe title="The student page made from the sample" srcDoc={use(sample).page} className="h-[42rem] w-full bg-paper shadow-paper" />;
}

/** The way a block looks on paper. Only what the sample uses. */
function Printed({ block }: { block: Block }) {
  if (block.kind === "table")
    return (
      <table className="border-collapse">
        <tbody>
          {block.rows.map((row, r) => (
            <tr key={r}>
              {row.map((cell, c) => (
                <td key={c} className="border border-foreground px-3 py-1">
                  {cell.map((inner, k) => (
                    <Printed key={k} block={inner} />
                  ))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  return (
    <>
      {block.list?.text} {block.parts.map((part, i) => <PrintedPart key={i} part={part} />)}
    </>
  );
}

function PrintedPart({ part }: { part: Part }) {
  if (part.type === "image") return <img src={part.src!} alt="" className="max-h-48 max-w-full mix-blend-multiply" />;
  if (part.type !== "text") return null;
  const text = part.script === "sup" ? <sup>{part.text}</sup> : part.text;
  return part.bold ? <strong>{text}</strong> : text;
}
