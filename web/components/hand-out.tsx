// What the student would still miss, and the two files to hand out: the student page, and the copy of the Word file.
import { useEffect, useMemo, useRef, useState } from "react";
import { boxesOf } from "../../core/boxes.ts";
import { say } from "../../core/listen.ts";
import { toPage } from "../../core/page.ts";
import { withoutSpace } from "../../core/questions.ts";
import { clip } from "../../core/text.ts";
import type { Problem, Worksheet } from "../../core/types.ts";
import { Forget } from "@/components/kept";
import { PageLink } from "@/components/site";
import { Button, buttonVariants } from "@/components/ui/button";
import { type Open, setSteps, type Step, useDesk } from "@/lib/desk";
import { keyOf } from "@/lib/heard";
import { go } from "@/lib/route";

/** Word opens a template, or a file with macros, only under the ending that belongs to it. */
const WORD_TYPES: Record<string, string> = {
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".dotx": "application/vnd.openxmlformats-officedocument.wordprocessingml.template",
  ".docm": "application/vnd.ms-word.document.macroEnabled.12",
  ".dotm": "application/vnd.ms-word.template.macroEnabled.12",
};

interface Props {
  open: Open;
  sheet: Worksheet;
  /** What is not fixed, by the number of its line, or -1 for what is in no line, such as the header of the file. */
  left: { block: number; problem: Problem }[];
  onBack: () => void;
  onSpot: (block: number) => void;
}

export function HandOut({ open: { id, name, bytes, steps, drafts }, sheet, left, onBack, onSpot }: Props) {
  const { unkept } = useDesk();
  const [noSpace, boxes] = useMemo(() => [withoutSpace(sheet.blocks), [...boxesOf(sheet.blocks).values()].flat().length], [sheet]);
  /** What became of the last file, and the lines with a fix that could not be put into it. */
  const [saved, setSaved] = useState<{ said: string; left: number[] }>();
  const title = useRef<HTMLHeadingElement>(null);
  const became = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    scrollTo(0, 0);
    title.current!.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (saved) became.current!.scrollIntoView({ block: "nearest" });
  }, [saved]);

  /** `mark` goes into the name under which the page keeps the typed answers. */
  const page = (mark = "") => new Blob([toPage(sheet, name, id).replace(/data-sheet="[^"]*/, `$&${mark}`)], { type: "text/html" });
  function download(file: Blob, as: string) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = as;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    return `Saved as ${as}. Look in your downloads`;
  }
  function savePage() {
    // With the time in its name, a second download never looks like the first one.
    const as = `${name.replace(/\.docx$/i, "")} ${new Date().toTimeString().slice(0, 8).replaceAll(":", "-")}.html`;
    setSaved({ said: `${download(page(), as)}, then send that file to the student.`, left: [] });
  }
  async function saveWord() {
    setSaved({ said: "Making the Word file.", left: [] });
    try {
      const { writeDocx } = await import("../../core/write-docx.ts");
      await new Promise((resolve) => setTimeout(resolve, 50)); // writing holds the page still for a moment, so let the line above show first
      const copy = writeDocx(bytes, steps);
      const left = [...new Set(copy.left.map(([i]) => i))].sort((a, b) => a - b);
      if (copy.bytes === bytes) return setSaved({ said: "No Word file was saved, because it would be the same as yours.", left });
      const [, plain, ending = ".docx"] = /^(.*?)(\.do[ct][xm])?$/is.exec(name)!;
      setSaved({ said: `${download(new Blob([copy.bytes], { type: WORD_TYPES[ending.toLowerCase()] }), `${plain} fixed${ending}`)}.`, left });
    } catch {
      setSaved({ said: `The Word file could not be made. Check your connection, then try again.${unkept ? "" : " If that does not help, load this page again. Your fixes are kept."}`, left: [] });
    }
  }

  const missing = [
    ...left.map(({ block, problem }) => ({ block, why: problem.why + (drafts.has(keyOf(block, problem)) ? " What you typed there is not used yet." : "") })),
    ...noSpace.map((block) => ({ block, why: `The student has no box to answer in.${sheet.blocks[block].kind === "table" ? " Add an empty cell for the answer in Word, save, and open the file again." : ""}` })),
  ].sort((a, b) => a.block - b.block);
  const toLine = (block: number) => (
    <button type="button" className="font-semibold underline underline-offset-4 pointer-coarse:min-h-11" onClick={() => onSpot(block)}>
      {block < 0 ? "Outside the lines" : `Line ${block + 1}`}
    </button>
  );
  return (
    <section aria-labelledby="hand-out" className="grid max-w-[65ch] grid-cols-[minmax(0,1fr)] gap-4 pb-12 text-lg">
      <Button className="justify-self-start" onClick={onBack}>
        Back to the worksheet
      </Button>
      <h2 id="hand-out" ref={title} tabIndex={-1} className="mt-4 text-3xl font-bold">
        {missing.length ? `Ready, except for ${missing.length === 1 ? "1 thing" : `${missing.length} things`}` : "The student page is ready"}
      </h2>
      {missing.length > 0 && (
        <ul className="grid list-disc gap-2 pl-5">
          {missing.map(({ block, why }, i) => (
            <li key={i}>
              {toLine(block)}
              {block < 0 ? ": " : `, "${clip(say(sheet.blocks[block]), 6)}": `}
              {why}
            </li>
          ))}
        </ul>
      )}
      {noSpace.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          {noSpace.some((i) => sheet.blocks[i].kind !== "table") && <p>If the student should answer on a line without a box, go to that line and give it one.</p>}
          <Button
            onClick={() => {
              setSteps([...steps, ...noSpace.map((i): Step => ({ path: [i], fix: { kind: "answer-space", lines: 0 } }))]);
              title.current!.focus();
            }}
          >
            {noSpace.length === 1 ? "This line needs" : `These ${noSpace.length} lines need`} no box
          </Button>
        </div>
      )}
      <p>Handout Loud flags many directions that need sight or a pen, not all of them. Listen to the page once yourself before you hand it out.</p>
      <p>The student page is one web page in one file, with {boxes === 1 ? "1 box" : `${boxes || "no"} boxes`} to answer in. The student opens it in a browser, types the answers, and pastes them into Classroom or an email. Saving the page as a file or printing it works too.</p>
      <p>
        The Word file is a copy of yours with your fixes in it. Nothing else in it is changed{sheet.elsewhere.some(([where]) => /^(?:hidden|white) text$/.test(where)) && ", so its hidden words are still there too"}. The answer boxes are only on the student page. Look it over in Word before you pass it on.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button variant="primary" onClick={savePage}>
          Get the student page
        </Button>
        <Button onClick={() => window.open(URL.createObjectURL(page(` ${id}`)), "_blank", "noopener")}>See it as the student</Button>
        <Button onClick={saveWord}>Get the Word file</Button>
      </div>
      <p ref={became} role="status" className="font-semibold">
        {saved?.said}
        {!!saved?.left.length && (
          <>
            {` The ${saved.left.length === 1 ? "fix in this line" : "fixes in these lines"} could not be put into it safely: `}
            {saved.left.map((block, k) => (
              <span key={block}>
                {k > 0 && ", "}
                {toLine(block)}
              </span>
            ))}
            . Make {saved.left.length === 1 ? "that change" : "those changes"} in Word yourself.
          </>
        )}
      </p>
      <h3 className="mt-6 text-xl font-bold">When you are done</h3>
      <p>{unkept ? "This browser is not keeping what you do on this page, so closing it loses your fixes." : "This worksheet and your fixes stay in this browser until you forget them. The start page lists them."}</p>
      <div className="flex flex-wrap items-center gap-3">
        <PageLink to="/" className={buttonVariants()}>
          Open another worksheet
        </PageLink>
        <Forget id={id} onGone={() => go("/")}>
          Forget this worksheet
        </Forget>
      </div>
    </section>
  );
}
