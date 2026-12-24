// A page for tests and builders, not for teachers: the dark and the finish on their own, without the workspace around them.
import { StrictMode, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Box } from "../core/boxes.ts";
import { boxesOf } from "../core/boxes.ts";
import { fixes } from "../video/teacher.ts";
import { Dark } from "@/components/dark";
import { Button } from "@/components/ui/button";
import type { Step } from "@/lib/desk";
import { readDocx, ready, withSteps } from "@/lib/engine";
import { inTheDark, questionsOf, whatYouDid } from "@/lib/walk";
import "./index.css";

/** `?file=` another worksheet, `?left=9,12` the lines whose fixes are left out. */
const ask = new URLSearchParams(location.search);
const bytes = new Uint8Array(await (await fetch(ask.get("file") ?? "/sample.docx")).arrayBuffer());
await ready;
const worksheet = readDocx(bytes);
const left = (ask.get("left") ?? "").split(",").filter(Boolean).map(Number);
const steps: Step[] = ask.has("file") ? [] : fixes(bytes).filter(({ path }) => !left.includes(path[0]));

function Trial() {
  const sheet = useMemo(() => withSteps(worksheet, steps), []);
  const boxes = useMemo(() => boxesOf(sheet.blocks), [sheet]);
  const questions = questionsOf(sheet.blocks, boxes);
  const [dark, setDark] = useState<number>();
  const [typed, setTyped] = useState<ReadonlyMap<Box, string>>(new Map());
  return (
    <main className="page grid justify-items-start gap-4 py-10 text-lg">
      <h1 className="text-3xl font-bold">Trial</h1>
      {inTheDark(questions, left).map(({ name, from }) => (
        <Button key={from} onClick={() => setDark(from)}>
          Do {name} with the light off
        </Button>
      ))}
      <p>{whatYouDid(sheet.blocks, questions, typed)}</p>
      <ul>{Array.from(typed, ([box, answer]) => <li key={box.name}>{`${box.name}: ${answer}`}</li>)}</ul>
      {dark !== undefined && (
        <Dark
          blocks={sheet.blocks}
          boxes={boxes}
          start={dark}
          onLight={(typed) => {
            setDark(undefined);
            setTyped(typed);
          }}
        />
      )}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Trial />
  </StrictMode>,
);
