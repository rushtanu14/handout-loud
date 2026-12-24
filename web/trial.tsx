// A page for tests and builders, not for teachers: the dark, the light after it and the finish, wired the way the workspace can do it.
import { StrictMode, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Box } from "../core/boxes.ts";
import { review } from "../core/listen.ts";
import { readDocx } from "../core/read-docx.ts";
import { fixes } from "../video/teacher.ts";
import { Dark } from "@/components/dark";
import { Finish } from "@/components/finish";
import { Light } from "@/components/light";
import { Lines } from "@/components/lines";
import { Sheet } from "@/components/sheet";
import { SiteHeader } from "@/components/site";
import { Button } from "@/components/ui/button";
import { bringUp, useBench } from "@/lib/bench";
import { type Open, openFile, setSteps, type Step, useDesk } from "@/lib/desk";
import { inTheDark, questionsOf } from "@/lib/walk";
import "./index.css";

/** `?file=` another worksheet, `?left=8,9` the lines whose fixes are left out, `?finish` to start at the end. */
const ask = new URLSearchParams(location.search);
const file = await (await fetch(ask.get("file") ?? "/sample.docx")).blob();
await openFile(new File([file], "Sample worksheet.docx"), true);
const left = (ask.get("left") ?? "").split(",").filter(Boolean).map(Number);
const bytes = new Uint8Array(await file.arrayBuffer());
const { blocks } = review(readDocx(bytes));
const steps = ask.has("file") ? [] : fixes(bytes).filter(({ path }) => !left.includes(path[0]));
// With the problem that it mends, a step can be taken back and its form opens again.
setSteps([{ path: [], fix: null, boxes: true }, ...steps.map((step): Step => ({ ...step, problem: blocks[step.path[0]].problems.find(({ part }) => "part" in step.fix && step.fix.part === part) }))]);

function Work({ open }: { open: Open }) {
  const bench = useBench(open);
  const { sheet, blocks, boxes, spots, stops, moveTo, undo } = bench;
  const [finishing, setFinishing] = useState(ask.has("finish"));
  /** The line where the light went off. */
  const [dark, setDark] = useState<number>();
  /** What was answered in the dark, until the teacher says whether it can be. */
  const [typed, setTyped] = useState<ReadonlyMap<Box, string>>(new Map());

  const title = useRef<HTMLHeadingElement>(null);
  const questions = questionsOf(sheet.blocks, boxes);
  const question = questions.find(({ boxes }) => boxes.some((box) => typed.has(box)));
  /** The words the teacher wrote for it: about its picture, or else instead of its color or its place. */
  const [mine] = ["describe", "reword"].flatMap((kind) => open.steps.findLast(({ path, fix }) => question && fix?.kind === kind && path[0] >= question.from && path[0] <= question.to) ?? []);
  const wide = innerWidth >= 900;
  return (
    <div id="worksheet">
      <SiteHeader>
        <h1 ref={title} tabIndex={-1} className="ml-auto min-w-0 truncate max-sm:sr-only">
          {open.name}
        </h1>
      </SiteHeader>
      <main className="page pt-3 pb-8">
        {finishing && !typed.size ? (
          <Finish
            open={open}
            sheet={sheet}
            left={blocks.flatMap(({ problems }, block) => problems.filter(({ code }) => code !== "blank").map((problem) => ({ block, problem })))}
            onBack={() => setFinishing(false)}
            onSpot={(line) => {
              setFinishing(false);
              moveTo(stops.findIndex((stop) => stop.line === line));
            }}
            onDark={setDark}
          />
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-x-9 gap-y-6 min-[1200px]:grid-cols-[760px_minmax(0,1fr)]">
            <div className="grid content-start justify-items-start gap-4 min-[1200px]:sticky min-[1200px]:top-6 min-[1200px]:order-1 min-[1200px]:self-start">
              {typed.size > 0 ? (
                <div className="over-sheet">
                  <Light
                    blocks={sheet.blocks}
                    boxes={boxes}
                    typed={typed}
                    onDone={() => {
                      setTyped(new Map());
                      title.current!.focus({ preventScroll: true }); // the button that had the focus goes away
                    }}
                    onWords={
                      mine &&
                      (() => {
                        setTyped(new Map());
                        setFinishing(false);
                        undo(mine);
                        bringUp(stops.find(({ line }) => line === mine.path[0])!.id); // the form is open there
                      })
                    }
                  />
                </div>
              ) : (
                inTheDark(questions, spots.map(({ path }) => path[0])).map(({ name, from }) => (
                  <Button key={from} onClick={() => setDark(from)}>
                    Do {name} with the light off
                  </Button>
                ))
              )}
            </div>
            {wide ? <Sheet bench={bench} typed={typed} onFail={() => {}} /> : <Lines bench={bench} onFinish={() => setFinishing(true)} />}
          </div>
        )}
      </main>
      {/* Outside of main, whose children keep clear of the band when they scroll. */}
      {dark !== undefined && (
        <Dark
          blocks={sheet.blocks}
          boxes={boxes}
          start={dark}
          onLight={(typed) => {
            setDark(undefined);
            setTyped(typed);
            if (typed.size && wide) moveTo(stops.findIndex(({ pieces }) => pieces.some(({ box }) => box && typed.has(box))));
          }}
        />
      )}
    </div>
  );
}

function Trial() {
  const { open } = useDesk();
  return open && <Work open={open} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Trial />
  </StrictMode>,
);
