// Puts a worksheet where the app keeps it, with what the teacher has done to it so far, so that a scene can begin in the middle.
import { boxesOf } from "../core/boxes.ts";
import { groupsOf } from "../core/groups.ts";
import type { Step } from "../web/lib/desk.ts";
import { linesOf, readDocx, ready } from "../web/lib/engine.ts";
import { shelf } from "../web/lib/shelf.ts";
import { FILE } from "./app.ts";
import { byHand } from "./teacher.ts";

/**
 * "sure": only the one press for everything that is certain. "question 3": also the sentence for the graph and the new words of
 * the question.
 */
export type Done = "nothing" | "sure" | "question 3" | "all";

/** Gives the address that opens it. */
export async function kept(done: Done, { name, from } = { name: FILE, from: "/sample.docx" }): Promise<string> {
  await ready;
  const bytes = new Uint8Array(await (await fetch(from)).arrayBuffer());
  const sheet = readDocx(bytes);
  const { sure, yours } = groupsOf(sheet, boxesOf(sheet.blocks));
  const steps: Step[] =
    done === "nothing"
      ? []
      : [
          { path: [], fix: null, boxes: true },
          ...sure.flatMap(({ spots }) => spots.flatMap(({ path, fix, problem }) => (fix ? [{ path, fix, problem }] : []))),
          ...yours.flatMap(({ path, problem }) => {
            const fix =
              done === "sure" || (done === "question 3" && problem.code === "equation-picture") ? undefined : byHand(problem);
            return fix ? [{ path, fix, problem }] : [];
          }),
        ];
  const id = "film";
  await shelf("readwrite", (works, files) => {
    works.put({ id, name, at: Date.now(), lines: linesOf(sheet), steps, drafts: new Map() });
    files.put(bytes, id);
    return () => {};
  });
  return `/worksheet#go=${id}`;
}
