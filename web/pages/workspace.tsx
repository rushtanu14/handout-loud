import { ArrowDownIcon, ArrowUUpLeftIcon, FileTextIcon, PlayIcon, StopIcon, WrenchIcon } from "@phosphor-icons/react";
import { cn } from "cn";
import { Fragment, lazy, type ReactNode, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { boxesOf } from "../../core/boxes.ts";
import { applyFix, blockAt } from "../../core/fix.ts";
import { review, say, sayBox } from "../../core/listen.ts";
import { opening, toPage } from "../../core/page.ts";
import { withoutSpace } from "../../core/questions.ts";
import { clip, flatText, textBlocks } from "../../core/text.ts";
import type { Block, Fix, Problem, TextBlock } from "../../core/types.ts";
import { Drop } from "@/components/drop";
import { FixForm, SPOT } from "@/components/fix";
import { Heard, PlayButton } from "@/components/heard";
import { PageLink, SiteHeader, ThemeToggle } from "@/components/site";
import { Button, buttonVariants } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { drawn, forget, type Open, restore, setSteps, type Step, useDesk } from "@/lib/desk";
import { withSteps } from "@/lib/engine";
import { pieces } from "@/lib/heard";
import { type Piece, spoken } from "@/lib/line";
import { byKeyboard } from "@/lib/motion";
import { play, rate, setRate, stop, useReadingId, useVoiceState } from "@/lib/voice";

const Paper = lazy(() => import("@/components/paper").then((part) => ({ default: part.Paper })));

/** Word opens a template, or a file with macros, only under the ending that belongs to it. */
const WORD_TYPES: Record<string, string> = {
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".dotx": "application/vnd.openxmlformats-officedocument.wordprocessingml.template",
  ".docm": "application/vnd.ms-word.document.macroEnabled.12",
  ".dotm": "application/vnd.ms-word.template.macroEnabled.12",
};

export function Workspace() {
  const { open, reading } = useDesk();
  const [looked, setLooked] = useState(false);
  useEffect(() => {
    const look = () => void restore().then(() => setLooked(true));
    look();
    addEventListener("popstate", look); // "Go back to ..." leads here from this same page
    return () => {
      removeEventListener("popstate", look);
      stop();
    };
  }, []);
  if (open) return <Sheet key={open.id} {...open} />;
  return (
    <>
      <title>Open a worksheet, Handout Loud</title>
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-8">
        <h1 className="text-3xl font-bold sm:text-4xl">{reading ? `Opening ${reading}` : looked ? "No worksheet is open" : "Looking for your worksheet"}</h1>
        {looked && (
          <div className="mt-6">
            <Drop />
          </div>
        )}
      </main>
    </>
  );
}

/** Two problems are the same spot when they are about the same words or picture, even after another fix moved them. */
const keyOf = (line: number, { code, at, id, found, part }: Problem) => [line, code, at, id ?? found ?? part].join(" ");

/** One line as it is heard, with its play button. `end` comes right after the words, the rest under them. */
function Line({ id, line, name, end, children }: { id: string; line: Piece[]; name: string; end?: ReactNode; children?: ReactNode }) {
  return (
    <div className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-1.5 py-2.5 sm:gap-x-3">
      <PlayButton id={id} line={line} name={name} />
      <div className="min-w-0">
        <p className="text-[clamp(1.5rem,1.15rem+1.1vw,2.1rem)] leading-[1.45] font-medium text-wrap break-words">
          <Heard id={id} line={line} /> {end}
        </p>
        {children}
      </div>
    </div>
  );
}

const LineLink = ({ i, onClick }: { i: number; onClick?: () => void }) => (
  <a href={`#line-${i + 1}`} onClick={onClick} className="rounded-paper font-semibold underline underline-offset-4 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
    Line {i + 1}
  </a>
);
const LineLinks = ({ lines, onClick }: { lines: number[]; onClick?: () => void }) =>
  lines.map((i, k) => (
    <Fragment key={i}>
      {k > 0 && ", "}
      <LineLink i={i} onClick={onClick} />
    </Fragment>
  ));

/** Whether the student may have to answer this line, so its box can be changed. The rules that add the boxes miss some. */
const mayAsk = (block: Block): block is TextBlock =>
  block.kind !== "table" && !block.parts.some(({ type }) => type === "blank") && (block.answer !== undefined || block.kind === "paragraph" || block.kind === "list item" || block.kind === "equation" || (block.kind === "heading" && (!!block.list || flatText(block.parts).includes("?"))));

/** How tall this can be and still show whole, between whatever covers the top and the bottom of the window. */
function room(part: Element) {
  const { scrollMarginTop, scrollMarginBottom } = getComputedStyle(part);
  return innerHeight - parseFloat(scrollMarginTop) - parseFloat(scrollMarginBottom);
}

function Sheet({ name, bytes, worksheet, steps, drafts, note }: Open) {
  const { unkept } = useDesk();
  const voice = useVoiceState();
  const reading = useReadingId();
  const [after, setAfter] = useState(steps.length > 0);
  const [opened, setOpened] = useState<{ block: number; key: string }>();
  /** The line that was fixed last. It stays in view, with the way to the next spot. */
  const [mended, setMended] = useState<{ block: number; switched: boolean }>();
  const [warned, setWarned] = useState(""); // the button that was pressed when something typed was not used yet
  const [all, setAll] = useState(false);
  const [top, setTop] = useState(0);
  const [showPaper, setShowPaper] = useState(false);
  const [news, setNews] = useState("");
  /** What became of the last file, and the lines with a fix that could not be put into it. */
  const [saved, setSaved] = useState<{ said: string; left: number[] }>();
  const [leaving, setLeaving] = useState<boolean>(); // undefined until asked, so "Keep it" can give the focus back
  const [stuck, setStuck] = useState(false); // the browser would not forget the worksheet
  const title = useRef<HTMLHeadingElement>(null);
  const finish = useRef<HTMLHeadingElement>(null);
  const buttons = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);

  const sheet = useMemo(() => withSteps(worksheet, steps), [worksheet, steps]);
  const original = useMemo(() => review(worksheet), [worksheet]);
  const { blocks, file } = useMemo(() => (sheet === worksheet ? original : review(sheet)), [sheet, original]);
  const boxes = useMemo(() => boxesOf(sheet.blocks), [sheet]);
  // The student page names every blank on its own, so blanks are shown but never asked about.
  const spots = useMemo(() => {
    const left = new Set(steps.filter(({ fix }) => !fix).map(({ path, problem }) => keyOf(path[0], problem!)));
    return blocks.map(({ problems }, i) => problems.filter((problem) => problem.code !== "blank" && !left.has(keyOf(i, problem))));
  }, [blocks, steps]);
  const lines = useMemo(
    () => (after ? blocks.map(({ block, problems }) => pieces(block, problems.filter(({ code }) => code !== "blank"), boxes)) : original.blocks.map(({ block, problems }) => pieces(block, problems))),
    [after, blocks, boxes, original],
  );
  /** What the student page has above the first line of the worksheet. */
  const added = useMemo(() => {
    const { title, heading, nameBox } = opening(sheet, name, boxes);
    const out: Piece[][] = [];
    if (heading) out.push([{ kind: "words", text: say({ kind: "heading", level: 1, list: null, title: true, parts: [{ type: "text", text: title }] }) }]);
    if (nameBox) out.push([{ kind: "gap", key: "name", slabs: 4, box: sayBox({ name: "Name", rows: 0 }) }]);
    return out.map((line, i) => ({ id: `added ${i}`, line }));
  }, [sheet, name, boxes]);
  const count = spots.flat().length;
  const gaps = lines.flat().filter((piece) => piece.kind === "gap");
  // What the student page does by itself, so nothing is asked about it.
  const names = original.blocks.some(({ problems }) => problems.some(({ code }) => code === "blank"));
  const adds = [...textBlocks(worksheet.blocks)].some(({ block }) => block.answer);
  const noSpace = withoutSpace(sheet.blocks);
  const readingLine = reading?.startsWith("line ") ? Number(reading.slice(5)) : undefined;
  // An open spot is where the teacher is working, until they scroll well away from it.
  const working = opened ?? mended;
  const current = readingLine ?? (working && Math.abs(working.block - top) < 9 ? working.block : top);

  function show(i: number) {
    const line = list.current!.children[i] as HTMLElement;
    const field = line.contains(document.activeElement) ? document.activeElement! : line;
    // The words belong with their field. Only when both cannot fit does the field come first.
    const apart = field.getBoundingClientRect().bottom - line.getBoundingClientRect().top > room(field) && field !== line;
    const block = apart ? "center" : line.offsetHeight < room(line) ? "nearest" : "start";
    (apart ? field : line).scrollIntoView({ block, behavior: byKeyboard() ? "instant" : "smooth" });
  }

  useEffect(() => {
    title.current!.focus({ preventScroll: true });
    if (note) setNews(note);
    drawn();
  }, []);

  useEffect(() => {
    const seen = new Set<number>();
    const items = [...list.current!.children];
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) seen[isIntersecting ? "add" : "delete"](items.indexOf(target));
        if (seen.size) setTop(Math.min(...seen));
      },
      // The band just under whatever covers the top of the window.
      { rootMargin: showPaper ? "-47% 0px -35% 0px" : "-12% 0px -70% 0px" },
    );
    for (const item of items) watcher.observe(item);
    return () => watcher.disconnect();
  }, [showPaper]);

  /** A line that has to stay where it is on the screen while the lines above it change. */
  const held = useRef<{ line: Element; at: number }>(undefined);
  function hold(i: number) {
    const line = list.current!.children[i];
    held.current = { line, at: line.getBoundingClientRect().top };
  }
  useLayoutEffect(() => {
    if (!held.current) return;
    scrollBy({ top: held.current.line.getBoundingClientRect().top - held.current.at, behavior: "instant" });
    held.current = undefined;
  });

  function switchTo(view: string) {
    stop();
    hold(top);
    setAfter(view === "after");
  }

  function openSpot(block: number, problem: Problem) {
    stop();
    setMended(undefined);
    setOpened({ block, key: keyOf(block, problem) });
  }
  useEffect(() => {
    if (opened) show(opened.block);
  }, [opened]);

  /** Opens the first spot from this line on, then from the top. With none left, goes to the end. */
  function moveOn(from: number) {
    const order = [...spots.keys()].filter((i) => spots[i].length);
    const next = order.find((i) => i >= from) ?? order[0];
    if (next === undefined) return toFinish();
    openSpot(next, spots[next][0]);
  }
  /** After a save the buttons are the part to show: what became of the file stands under them, and on a phone that is far below the heading. */
  function toFinish(part: Element = finish.current!) {
    setOpened(undefined);
    setMended(undefined);
    finish.current!.focus({ preventScroll: true });
    part.scrollIntoView({ block: "center", behavior: byKeyboard() ? "instant" : "smooth" });
  }
  /** What to say and where to go once the words have changed. */
  const change = useRef<{ said: string; block: number; reopen?: Problem; mended?: { switched: boolean } }>(undefined);
  function add(step: Step) {
    const [block] = step.path;
    const { fix } = step;
    let said = "Left as it is.";
    if (fix) {
      const { blocks } = applyFix(sheet, step.path, fix);
      said = fix.kind === "decorative" ? "Fixed. The student's screen reader skips this picture." : `Fixed. The student now hears: ${clip(say(blocks[block], { boxes: boxesOf(blocks) }), 25).replace(/([^.])$/, "$1.")}`;
      if (!after) said += " The list now shows the student page.";
    }
    change.current = { block, said, mended: fix ? { switched: !after } : undefined };
    stop();
    hold(block);
    setAfter(true);
    setSaved(undefined);
    setWarned("");
    setSteps([...steps, step]);
  }
  function undo(block: number) {
    const last = steps.findLastIndex(({ path, problem }) => path[0] === block && problem);
    change.current = { block, said: "Undone.", reopen: steps[last].problem };
    hold(block);
    setSaved(undefined);
    setSteps(steps.toSpliced(last, 1));
  }
  useEffect(() => {
    if (!change.current) return;
    const { said, block, reopen, mended } = change.current;
    change.current = undefined;
    const next = reopen ?? (mended && spots[block][0]);
    if (next) openSpot(block, next);
    else if (mended) {
      setOpened(undefined);
      setMended({ block, ...mended });
    } else moveOn(block);
    setNews(`${said} ${count ? `${count} left to fix.` : "Nothing is left to fix."}`);
  }, [spots]);

  async function playAll() {
    if (all) return stop();
    setAll(true);
    setOpened(undefined);
    setMended(undefined);
    // The page follows the voice until the teacher scrolls somewhere else.
    const away = new AbortController();
    const leave = (event: Event) => (!(event instanceof KeyboardEvent) || /^(?:Arrow|Page|Home|End)/.test(event.key)) && away.abort();
    for (const type of ["wheel", "touchmove", "keydown"]) addEventListener(type, leave, { signal: away.signal, passive: true });
    const queue = lines.map((line, i) => ({ id: `line ${i}`, line, i })).slice(current);
    for (const { id, line, i } of [...(after && !current ? added.map((one) => ({ ...one, i: 0 })) : []), ...queue]) {
      if (!away.signal.aborted) show(i);
      if (!(await play(id, spoken(line)))) break;
    }
    away.abort();
    setAll(false);
  }

  const findUnused = () => spots.flatMap((problems, i) => problems.map((problem) => ({ i, problem }))).find(({ i, problem }) => drafts.has(keyOf(i, problem)));
  useEffect(() => {
    // Fixes come back after a refresh. What is still being typed does not.
    const ask = (event: BeforeUnloadEvent) => findUnused() && event.preventDefault();
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [spots]);

  const page = () => new Blob([toPage(sheet, name)], { type: "text/html" });
  const ownName = name.replace(/\.docx$/i, "");
  /** Whether something typed is not used yet. Says so once, and goes there. */
  function warn(button: string) {
    const unused = !warned && findUnused();
    if (!unused) return false;
    setWarned(button);
    setNews("What you typed here is not used yet.");
    openSpot(unused.i, unused.problem);
    return true;
  }
  function download(file: Blob, as: string) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = as;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    return `Saved as ${as}. Look in your downloads`;
  }
  function tell(said: string, left: number[] = []) {
    setSaved({ said, left });
    setNews(said + (left.length ? ` Not fixed in it: ${left.map((i) => `line ${i + 1}`).join(", ")}.` : ""));
  }
  function save() {
    if (warn("Get the student page")) return;
    // With the time in its name, a second download never looks like the first one.
    tell(`${download(page(), `${ownName} ${new Date().toTimeString().slice(0, 8).replaceAll(":", "-")}.html`)}, then send that file to the student.`);
    toFinish(buttons.current!);
  }
  async function saveWord() {
    if (warn("Get the Word file")) return;
    tell("Making the Word file.");
    toFinish(buttons.current!);
    try {
      const { writeDocx } = await import("../../core/write-docx.ts");
      await new Promise((resolve) => setTimeout(resolve, 50)); // writing holds the page still for a moment, so let the line above show first
      const copy = writeDocx(bytes, steps);
      const left = [...new Set(copy.left.map(([i]) => i))].sort((a, b) => a - b);
      if (copy.bytes === bytes) return tell("No Word file was saved, because it would be the same as yours.", left);
      const [, plain, ending = ".docx"] = /^(.*?)(\.do[ct][xm])?$/is.exec(name)!;
      tell(`${download(new Blob([copy.bytes], { type: WORD_TYPES[ending.toLowerCase()] }), `${plain} fixed${ending}`)}.`, left);
    } catch {
      tell(`The Word file could not be made. Check your connection, then try again.${unkept ? "" : " If that does not help, load this page again. Your fixes are kept."}`);
    }
  }

  const silent = [...blocks.flatMap(({ problems }, i) => problems.filter(({ code }) => code !== "blank").map((problem) => ({ i, problem }))), ...file.map((problem) => ({ i: -1, problem }))];

  return (
    <div id="worksheet" data-page={showPaper || undefined} className="flex min-h-dvh flex-col">
      <title>{`${name}, Handout Loud`}</title>
      <p role="status" className="sr-only">
        {news}
      </p>

      <header className="top-0 z-10 border-b-2 border-border bg-background lg:tall:sticky">
        <div className="mx-auto flex max-w-[96rem] flex-wrap items-center gap-3 px-4 py-2.5 lg:flex-nowrap lg:px-8">
          <PageLink to="/" aria-label="Handout Loud, start page" className="-m-1.5 rounded-paper p-1.5">
            <img src="/icon.svg" alt="" width="32" height="32" />
          </PageLink>
          <h1 ref={title} tabIndex={-1} className="min-w-0 flex-1 truncate text-lg font-bold">
            {name}
          </h1>
          <div className="flex items-center gap-3 max-lg:order-1 max-lg:basis-full max-lg:justify-between">
            <ToggleGroup
              aria-label="Hear the worksheet"
              value={[after ? "after" : "before"]}
              onValueChange={([view]) => view && switchTo(view)}
            >
              <ToggleGroupItem value="before">Before</ToggleGroupItem>
              <ToggleGroupItem value="after">After</ToggleGroupItem>
            </ToggleGroup>
            <Select aria-label="Speed" defaultValue={rate} onChange={(event) => setRate(Number(event.target.value))}>
              {[0.75, 1, 1.5, 2].map((speed) => (
                <option key={speed} value={speed}>
                  {speed}x
                </option>
              ))}
            </Select>
          </div>
          <div className="flex items-center gap-3 max-lg:order-1 max-lg:basis-full max-lg:flex-wrap max-lg:tall:fixed max-lg:tall:inset-x-0 max-lg:tall:bottom-0 max-lg:tall:border-t-2 max-lg:tall:border-border max-lg:tall:bg-background max-lg:tall:px-3 max-lg:tall:py-2.5 max-sm:gap-2 max-sm:*:px-3">
            <Button className="xl:w-44" onClick={playAll}>
              {all ? <StopIcon weight="fill" /> : <PlayIcon weight="fill" />}
              {all ? (
                "Stop"
              ) : (
                <span>
                  Play<span className="max-xl:sr-only">{current ? " from here" : " all"}</span>
                </span>
              )}
            </Button>
            <Button className="lg:hidden" onClick={() => setShowPaper(!showPaper)}>
              <FileTextIcon weight={showPaper ? "fill" : "regular"} />
              <span className="max-sm:sr-only">{showPaper ? "Hide the page" : "Show the page"}</span>
            </Button>
            {count > 0 && (
              <Button variant={working ? "secondary" : "primary"} className="max-lg:grow sm:max-lg:ml-auto sm:max-lg:grow-0" onClick={() => moveOn(opened ? opened.block + 1 : current)}>
                {count === 1 ? "1 spot to fix" : `${count} spots to fix`}
                <ArrowDownIcon weight="bold" />
              </Button>
            )}
            <Button variant={count ? "secondary" : "primary"} className={count ? "max-lg:hidden" : "max-lg:grow sm:max-lg:ml-auto sm:max-lg:grow-0"} onClick={save}>
              Get the student page
            </Button>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <div className="mx-auto w-full max-w-[96rem] flex-1 max-lg:pb-36 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className={`${showPaper ? "border-b-2 border-border" : "max-lg:hidden"} sticky top-0 z-[5] h-[45vh] bg-background lg:top-[68px] lg:h-[calc(100dvh-68px)] lg:border-0`}>
          <Suspense>
            <Paper bytes={bytes} blocks={worksheet.blocks} current={current} />
          </Suspense>
        </div>

        <main className="min-w-0 px-4 pt-6 pb-16 lg:pr-8 lg:pl-2">
          {note && <p className="mb-3 max-w-[60ch] text-lg font-semibold lg:pl-14">{note}</p>}
          <p className="max-w-[60ch] text-lg lg:pl-14">
            {after ? "This is close to how the student page sounds." : "This is how your Word file sounds, close to the NVDA screen reader at its default settings."}
            {gaps.some(({ box }) => box) && ' "Edit" means a box to type in.'}
            {gaps.some(({ box }) => !box) && (
              <>
                {" Yellow domes mark what the student would "}
                {after && "still "}miss.<span className="sr-only"> They are read here as "silent" or "needs fixing".</span>
              </>
            )}
            {!after && (names || adds) && ` The student page ${[names && "names each blank", adds && "adds a box for each open question it finds"].filter(Boolean).join(" and ")}.`}
            {!count && !steps.length && !file.length && ` Nothing ${names || adds ? "else" : "in it"} needs fixing.`}
          </p>
          {(voice === "none" || unkept) && (
            <p className="mt-2 max-w-[60ch] text-lg font-semibold lg:pl-14">
              {voice === "none" && "This browser has no English voice of its own, so the words show without sound. "}
              {unkept && `${unkept}, so finish before you close or refresh this page.`}
            </p>
          )}

          {file.length > 0 && (
            <details open={file.length < 4} className="mt-4 max-w-[62ch] text-lg lg:ml-14">
              <summary className="cursor-pointer rounded-paper py-2 font-semibold">{file.length === 1 ? "1 part of this file is" : `${file.length} parts of this file are`} not on the student page</summary>
              <ul className="grid list-disc gap-1 pl-5">
                {file.map(({ why, found }) => (
                  <li key={found}>{why}</li>
                ))}
              </ul>
            </details>
          )}

          {after && added.length > 0 && (
            <section aria-label="Added at the top of the student page" className="mt-5">
              <p className="text-lg text-muted-foreground lg:pl-14">The student page adds this at the top:</p>
              {added.map(({ id, line }) => (
                <Line key={id} id={id} line={line} name={line[0].kind === "words" ? "Play the added title" : "Play the added name box"} />
              ))}
            </section>
          )}

          {/* A held Enter must not run through the spots, which open with their button ready. */}
          <ol ref={list} className="mt-4 grid gap-1 [overflow-anchor:none]" onKeyDown={(event) => event.repeat && event.key === "Enter" && !(event.target instanceof HTMLTextAreaElement) && event.preventDefault()}>
            {blocks.map(({ block }, i) => {
              const done = steps.filter(({ path, problem }) => path[0] === i && problem);
              return (
                <li key={i} id={`line-${i + 1}`} className={showPaper ? "" : "scroll-mb-[20vh]"}>
                  <Line
                    id={`line ${i}`}
                    line={lines[i]}
                    name={`Play line ${i + 1}`}
                    end={
                      after &&
                      mayAsk(block) && (
                        <Select
                          aria-label={`Answer box for line ${i + 1}`}
                          className="field-sizing-content border-transparent bg-transparent pl-0 font-normal text-muted-foreground"
                          value={block.answer ?? 0}
                          onChange={(event) => {
                            const lines = Number(event.target.value) as 0 | 1 | 3;
                            stop();
                            setSaved(undefined);
                            setSteps([...steps.filter(({ path, fix }) => path[0] !== i || fix?.kind !== "answer-space"), { path: [i], fix: { kind: "answer-space", lines } }]);
                          }}
                        >
                          <option value={0}>No box</option>
                          <option value={1}>Small box</option>
                          <option value={3}>Large box</option>
                        </Select>
                      )
                    }
                  >
                    {done.length > 0 && (
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 text-lg text-muted-foreground">
                        {done.at(-1)!.fix ? "Fixed." : "Left as it is."}
                        {mended?.block === i && mended.switched && " The list now shows the student page."}
                        <Button variant="link" aria-label={`Undo the last change to line ${i + 1}`} onClick={() => undo(i)}>
                          <ArrowUUpLeftIcon />
                          Undo
                        </Button>
                        {mended?.block === i && (
                          <Button autoFocus variant="primary" onClick={() => moveOn(i)}>
                            {count ? "Next spot" : "Finish"}
                            <ArrowDownIcon weight="bold" />
                          </Button>
                        )}
                      </p>
                    )}
                    {spots[i].map((problem) => {
                      const key = keyOf(i, problem);
                      const draft = drafts.get(key);
                      const at = problem.at ?? [i];
                      return (
                        <div key={key} className={cn("mt-2", opened?.key === key && "not-last:mb-6")}>
                          {opened?.key === key ? (
                            <>
                              {warned && draft && <p className="mt-3 max-w-[60ch] text-lg font-semibold">What you typed here is not used yet. Use it below, or press "{warned}" again to go on without it.</p>}
                              <FixForm
                                block={blockAt(sheet, at)}
                                problem={problem}
                                draft={draft}
                                onDraft={(draft) => {
                                  setWarned("");
                                  if (draft.text.trim()) drafts.set(key, draft);
                                  else drafts.delete(key);
                                }}
                                onFix={(fix: Fix) => add({ path: at, fix, problem })}
                                onLeave={() => add({ path: at, fix: null, problem })}
                              />
                            </>
                          ) : (
                            <Button className="max-w-full text-left whitespace-normal" onClick={() => openSpot(i, problem)}>
                              <WrenchIcon />
                              {SPOT[problem.code as keyof typeof SPOT]}
                              {draft && ". What you typed is kept, but not used yet"}
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </Line>
                </li>
              );
            })}
          </ol>

          <section aria-labelledby="finish" className="mt-14 lg:pl-14">
            <h2 id="finish" ref={finish} tabIndex={-1} className="text-3xl font-bold">
              {count ? `${count === 1 ? "1 spot is" : `${count} spots are`} not fixed yet` : "The student page is ready"}
            </h2>
            <p className="mt-3 max-w-[60ch] text-lg">The student page is one web page in one file. The student opens it in a browser, types the answers and saves a copy to hand in.</p>
            <p className="mt-3 max-w-[60ch] text-lg">
              The Word file is a copy of yours with your fixes in it. Nothing else in it is changed{sheet.elsewhere.some(([where]) => /^(?:hidden|white) text$/.test(where)) && ", so its hidden words are still there too"}. The answer boxes are only on the student page. Copies like this have not been opened in Word itself yet, so look yours over there before you pass it on.
            </p>
            {noSpace.length > 0 && (
              <p className="mt-3 max-w-[60ch] text-lg">
                {noSpace.length === 1 ? "This line has" : "These lines have"} no box to answer in:{" "}
                <LineLinks lines={noSpace} onClick={() => setAfter(true)} />. If the student should answer there, change "No box" on that line.
                {noSpace.some((i) => sheet.blocks[i].kind === "table") && " In a table, add an empty cell for the answer in Word, save, and open the file again."}
              </p>
            )}
            <div ref={buttons} className="mt-5 flex flex-wrap gap-3">
              <Button variant={count ? "secondary" : "primary"} onClick={save}>
                Get the student page
              </Button>
              <Button onClick={() => window.open(URL.createObjectURL(page()), "_blank", "noopener")}>See it as the student</Button>
              <Button onClick={saveWord}>Get the Word file</Button>
            </div>
            {saved && (
              <p className="mt-4 max-w-[60ch] text-lg font-semibold">
                {saved.said}
                {saved.left.length > 0 && (
                  <>
                    {` The ${saved.left.length === 1 ? "fix in this line" : "fixes in these lines"} could not be put into it safely: `}
                    <LineLinks lines={saved.left} />. Make {saved.left.length === 1 ? "that change" : "those changes"} in Word yourself.
                  </>
                )}
              </p>
            )}
            <h3 className="mt-10 text-xl font-bold">Still silent or unclear</h3>
            {silent.length ? (
              <ul className="mt-3 grid max-w-[65ch] list-disc gap-2 pl-5 text-lg">
                {silent.map(({ i, problem }) => (
                  <li key={keyOf(i, problem)}>
                    {i >= 0 && (
                      <>
                        <LineLink i={i} />
                        {`, "${clip(say(blocks[i].block), 6)}": `}
                      </>
                    )}
                    {problem.why}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 max-w-[60ch] text-lg">Nothing that Handout Loud can find.</p>
            )}
            <p className="mt-2 max-w-[60ch] text-lg">Handout Loud flags some directions that only work by eye, not all of them. Listen to the page once yourself before you hand it out.</p>
            <h3 className="mt-10 text-xl font-bold">When you are done</h3>
            <p className="mt-2 max-w-[60ch] text-lg">{unkept ? "This browser is not keeping what you do on this page, so closing it loses your fixes." : "This worksheet and your fixes stay in this browser until you forget them or open another file."}</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <PageLink to="/" className={cn(buttonVariants())}>
                Open another worksheet
              </PageLink>
              {leaving ? (
                <>
                  <Button autoFocus onClick={async () => (stop(), setStuck(!(await forget())))}>
                    Yes, forget it
                  </Button>
                  <Button variant="link" onClick={() => setLeaving(false)}>
                    Keep it
                  </Button>
                </>
              ) : (
                <Button autoFocus={leaving === false} onClick={() => setLeaving(true)}>
                  Forget this worksheet
                </Button>
              )}
            </div>
            {stuck && (
              <p role="alert" className="mt-4 max-w-[60ch] text-lg font-semibold">
                This browser did not let go of the worksheet. Clear the data of this site in your browser's settings.
              </p>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
