// The end of the work: on one side the page the student will get, live, and on the other what is still missing in it and what the
// teacher can do with it now.
import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { boxesOf } from "../../core/boxes.ts";
import { toPage } from "../../core/page.ts";
import { clip, textBlocks } from "../../core/text.ts";
import type { Worksheet } from "../../core/types.ts";
import { Forget } from "@/components/kept";
import { NoBox } from "@/components/no-box";
import { Button } from "@/components/ui/button";
import { type Open, useDesk } from "@/lib/desk";
import { kindOf, type Spot, whereOf } from "@/lib/line";
import { inCopyToo } from "@/lib/missing";
import { useReady } from "@/lib/motion";
import { go } from "@/lib/route";
import { inTheDark, questionsOf } from "@/lib/walk";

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
  /** What is still missing: the same spots that the column counts, all with a problem. */
  left: Spot[];
  /** What the teacher left as it is. */
  asIs: Spot[];
  /** To the worksheet, to one spot in it, or to one line. */
  onBack: (to?: Spot | number) => void;
  /** Turns the light off at this line. */
  onDark: (block: number) => void;
}

export function Finish({ open, sheet, left, asIs, onBack, onDark }: Props) {
  const { id, name, bytes, steps, drafts } = open;
  const { unkept } = useDesk();
  const page = useMemo(() => toPage(sheet, name, id), [sheet, name, id]);
  const { count, byEar } = useMemo(() => {
    const boxes = boxesOf(sheet.blocks);
    const questions = questionsOf(sheet.blocks, boxes);
    const many = [...boxes.values()].flat().length;
    const count = many ? `${many} box${many === 1 ? "" : "es"} on the student's page.` : "No boxes.";
    // Where a question has no number, or a line may be one more of them, nobody can be sure how many there are.
    const sure =
      questions.length > 0 &&
      !left.some(({ problem }) => problem!.code === "no-box") &&
      !questions.some(({ name }) => name.startsWith("line"));
    const can = inTheDark(
      questions,
      left.map(({ path }) => path[0]),
    );
    const pictured = can.find(({ from, to }) =>
      Array.from(textBlocks(sheet.blocks.slice(from, to + 1))).some(({ block }) =>
        block.parts.some((part) => part.type === "image" && !part.decorative),
      ),
    );
    return {
      count: sure ? `${questions.length === 1 ? "1 question" : `${questions.length} questions`}, ${count}` : count,
      byEar: pictured ?? can[0],
    };
  }, [sheet, left]);
  /** What became of the last file of each kind. */
  const [saved, setSaved] = useState<{ page?: ReactNode; word?: ReactNode }>({});
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    scrollTo(0, 0);
    title.current!.focus({ preventScroll: true });
  }, []);

  const link = (to: Spot | number, name: string) => (
    <button
      type="button"
      className="font-semibold underline underline-offset-4 pointer-coarse:min-h-11"
      onClick={() => onBack(to)}
    >
      {name}
    </button>
  );
  /** "Line 3, Line 8", each of them a way there. */
  const toLines = (lines: number[]) =>
    lines.map((line, k) => (
      <Fragment key={line}>
        {k > 0 && ", "}
        {link(line, `Line ${line + 1}`)}
      </Fragment>
    ));
  /** Hands the file to the browser. Whether it was really saved, nobody tells the page. */
  function download(file: Blob, as: string) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = as;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    return `Look in your downloads for ${as}`;
  }
  function savePage() {
    // With the time in its name, a second download never looks like the first one.
    const as = `${name.replace(/\.docx$/i, "")} ${new Date().toTimeString().slice(0, 8).replaceAll(":", "-")}.html`;
    setSaved({ page: `${download(new Blob([page], { type: "text/html" }), as)}, then send that file to the student.` });
  }
  async function saveWord() {
    setSaved({ word: "Making the Word file." });
    try {
      const { writeDocx } = await import("../../core/write-docx.ts");
      await new Promise((resolve) => setTimeout(resolve, 50)); // writing holds the page still for a moment, so let the line above show first
      const copy = writeDocx(bytes, steps);
      const same = copy.bytes === bytes;
      const { lines, right } = copy.proof;
      const [, plain, ending = ".docx"] = /^(.*?)(\.do[ct][xm])?$/is.exec(name)!;
      const missed = [...new Set(copy.left.map(([i]) => i))].sort((a, b) => a - b);
      setSaved({
        word: (
          <>
            {same
              ? "No Word file was made, because it would be the same as yours."
              : `${download(new Blob([copy.bytes], { type: WORD_TYPES[ending.toLowerCase()] }), `${plain} fixed${ending}`)}. `}
            {!same && (
              <span className="font-normal">
                The new file was read again: {right} of {lines} lines match your sheet.
                {right === lines && " Everything you did not fix is as it was."} Look it over in Word before you pass it on.
              </span>
            )}
            {missed.length > 0 && (
              <>
                {` The ${missed.length === 1 ? "fix in this line" : "fixes in these lines"} could not be put into it safely: `}
                {toLines(missed)}. Make {missed.length === 1 ? "that change" : "those changes"} in Word yourself.
              </>
            )}
          </>
        ),
      });
    } catch {
      setSaved({
        word: `The Word file could not be made. Check your connection, then try again.${unkept ? "" : " If that does not help, load this page again. Your fixes are kept."}`,
      });
    }
  }

  const ready = useReady();
  /** A long list would push the buttons out of sight, so most of it opens on request. */
  const shown = left.length > 4 ? 3 : left.length;
  const list = (spots: Spot[]) => (
    <ul className="grid list-disc gap-2 pl-5">
      {spots.map((spot) => (
        <li key={spot.key}>
          {spot.path.length ? link(spot, `Line ${spot.path[0] + 1}`) : link(spot, kindOf(spot))}
          {spot.path.length
            ? `, ${kindOf(spot).toLowerCase()}`
            : spot.problem!.found && `, "${clip(spot.problem!.found, 6)}" ${whereOf(spot)}`}
          {drafts.has(spot.key) && ". What you typed there is not used yet."}
        </li>
      ))}
    </ul>
  );
  const noBox = (
    <NoBox
      open={open}
      sheet={sheet}
      noSpace={left.flatMap(({ path, problem }) => (problem!.code === "no-box" ? path : []))}
      onChange={() => title.current!.focus()}
    />
  );
  const asIsLines = [...new Set(asIs.flatMap(({ path }) => path.slice(0, 1)))];
  const others = asIs.flatMap((spot) =>
    spot.path.length || !spot.problem!.found ? [] : [`"${clip(spot.problem!.found, 6)}" ${whereOf(spot)}`],
  );
  return (
    <div className="grid max-w-[760px] grid-cols-[minmax(0,1fr)] gap-x-9 gap-y-8 min-[1024px]:max-w-none min-[1024px]:grid-cols-[608px_minmax(0,1fr)] min-[1176px]:grid-cols-[760px_minmax(0,1fr)]">
      {/* First for the keyboard and on a phone, and on the right where there is room. */}
      <section
        aria-labelledby="hand-out"
        className={`grid grid-cols-[minmax(0,1fr)] content-start gap-4 text-lg wrap-anywhere min-[1024px]:order-1 ${ready ? "" : "pointer-events-none"}`}
      >
        <h2 id="hand-out" ref={title} tabIndex={-1} className="text-[2.125rem] leading-[1.1] font-bold">
          {left.length === 1 ? "1 spot left" : `${left.length || "No"} spots left`}
        </h2>
        {left.length > 0 && list(left.slice(0, shown))}
        {left.length > shown && (
          <details>
            <summary className="cursor-pointer py-2 font-semibold underline underline-offset-4">
              The other {left.length - shown}
            </summary>
            <div className="grid gap-4">
              {list(left.slice(shown))}
              {noBox}
            </div>
          </details>
        )}
        {asIsLines.length + others.length > 0 && (
          <p>
            Left as it is: {toLines(asIsLines)}
            {asIsLines.length > 0 && others.length > 0 && ", "}
            {others.join(", ")}.
          </p>
        )}
        {left.length === shown && noBox}
        <p>{count} Handout Loud cannot find every spot, so try the page yourself first.</p>
        {byEar && (
          <Offer about={`The screen goes black, and you do ${byEar.name} by ear.`}>
            <Button onClick={() => onDark(byEar.from)}>Turn the light off and try it</Button>
          </Offer>
        )}
        <Offer
          news={saved.page}
          about="One file that opens in a browser. The student types the answers and pastes them into Classroom or an email."
        >
          <Button variant="primary" onClick={savePage}>
            Save the page for the student
          </Button>
        </Offer>
        <Offer
          news={saved.word}
          about={`A copy of yours with your fixes in it. The answer boxes are only on the page.${inCopyToo(sheet)}`}
        >
          <Button onClick={saveWord}>Save the Word file</Button>
        </Offer>
        <Offer
          about={
            unkept
              ? "This browser is not keeping what you do on this page, so closing it loses your fixes."
              : "Your last 20 worksheets and their fixes stay in this browser until you forget them or your browser clears them."
          }
        >
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => onBack()}>Back to the sheet</Button>
            <Forget variant="link" id={id} onGone={() => go("/")}>
              Forget this worksheet
            </Forget>
          </div>
        </Offer>
      </section>
      {/* Sealed: it is the real page with its script, but it cannot reach this one. What a link leads to would take its place, so here, and only here, a link opens a window of its own. */}
      <iframe
        title="The page the student gets"
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
        srcDoc={page.replaceAll('<a href="', '<a target="_blank" href="')}
        className="h-[calc(100dvh-var(--under,2rem)-5rem)] min-h-96 w-full bg-paper shadow-paper min-[1024px]:sticky min-[1024px]:top-6"
      />
    </div>
  );
}

/** One thing to do now, what comes of it, and what came of it. */
function Offer({ children, about, news }: { children: ReactNode; about: string; news?: ReactNode }) {
  const became = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (news) became.current!.scrollIntoView({ block: "nearest" });
  }, [news]);
  return (
    <div className="grid justify-items-start gap-2 border-t-2 border-foreground pt-4">
      {children}
      <p>{about}</p>
      <p ref={became} role="status" className="font-semibold">
        {news}
      </p>
    </div>
  );
}
