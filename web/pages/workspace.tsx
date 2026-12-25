// The page of the open worksheet: which of its parts are there, and where they stand. What they show and do is in web/lib/bench.ts.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Band } from "@/components/band";
import { Column } from "@/components/column";
import { Dark } from "@/components/dark";
import { Drop } from "@/components/drop";
import { Finish } from "@/components/finish";
import { KeptList } from "@/components/kept";
import { Light } from "@/components/light";
import { LineWork, OpenSpot } from "@/components/line-work";
import { Lines } from "@/components/lines";
import { Sheet } from "@/components/sheet";
import { PageLink, SiteHeader } from "@/components/site";
import { Button } from "@/components/ui/button";
import { useBench } from "@/lib/bench";
import { drawn, type Open, restore, SAMPLE, useDesk } from "@/lib/desk";
import type { Spot } from "@/lib/line";
import { stop } from "@/lib/voice";
import { inTheDark, type Typed, wordsFor } from "@/lib/walk";

export function Workspace() {
  const { open, reading } = useDesk();
  const [looked, setLooked] = useState(false);
  useEffect(() => {
    const look = () => void restore().then(() => setLooked(true));
    look();
    addEventListener("popstate", look); // "Go back to ..." leads here from this same page
    return () => removeEventListener("popstate", look);
  }, []);
  if (open) return <Work key={open.id} {...open} />;
  return (
    <>
      <title>Open a worksheet, Handout Loud</title>
      <SiteHeader />
      <main className="page py-12">
        <h1 className="text-3xl font-bold sm:text-4xl">{reading ? `Opening ${reading}` : looked ? "No worksheet is open" : "Looking for your worksheet"}</h1>
        {looked && (
          <div className="mt-6">
            <Drop />
            <KeptList />
          </div>
        )}
      </main>
    </>
  );
}

/** Whether the window is like this now. */
function useMedia(query: string) {
  const media = matchMedia(query);
  const watch = (changed: () => void) => {
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  };
  return useSyncExternalStore(watch, () => media.matches);
}

/** One open worksheet. On a wide screen it is the drawn page with a column beside it, and otherwise the list of its lines. */
function Work(open: Open) {
  const bench = useBench(open);
  const { sheet, boxes, questions, stops, spots, asIs, opened, done, playing, current, news, openSpot, moveTo, undo } = bench;
  /** The drawn page needs room for its words and for the band. web/index.css asks the same question under the name `sheet`. */
  const wide = useMedia("(min-width: 900px) and (min-height: 30rem)");
  /** From here on the column has room beside it, and web/index.css asks for the same width. */
  const beside = useMedia("(min-width: 1024px)");
  /** And from here on the sheet has its whole width. */
  const roomy = useMedia("(min-width: 1176px)");
  const [failed, setFailed] = useState(false);
  const [finishing, setFinishing] = useState(false);
  /** The line where the light went off. */
  const [dark, setDark] = useState<number>();
  /** What was answered in the dark, until the teacher says whether it can be. */
  const [typed, setTyped] = useState<Typed>(new Map());
  /** How many times a file was dropped here, until the next press. */
  const [dropped, setDropped] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const onDrawing = wide && !failed;
  /** The line that the column is about. It does not run along with the voice. */
  const line = opened ? (opened.path[0] ?? -1) : (done?.line ?? (playing ? undefined : current.line));

  useEffect(() => {
    title.current!.focus({ preventScroll: true });
    drawn();
    function drop({ dataTransfer }: DragEvent) {
      if (!dataTransfer?.files.length) return;
      setDropped((times) => times + 1);
      scrollTo(0, 0); // where the way to another file is
    }
    addEventListener("drop", drop);
    return () => removeEventListener("drop", drop);
  }, []);
  function finish() {
    stop();
    setTyped(new Map());
    setFinishing(true);
  }
  /** Back from the end to the worksheet, to one spot in it, or to one line. */
  function back(to?: Spot | number) {
    setFinishing(false);
    if (typeof to === "object") return openSpot(to);
    title.current!.focus({ preventScroll: true });
    if (to !== undefined) moveTo(stops.findIndex(({ line }) => line === to));
  }

  /** After a change to the worksheet the box of an answer can be gone. */
  const lit = !opened && [...boxes.values()].flat().some(({ name }) => typed.has(name));
  const answered = questions.find(({ boxes }) => boxes.some(({ name }) => typed.has(name)));
  const words = answered && wordsFor(answered, open.steps);
  const light = lit && (
    <Light
      blocks={sheet.blocks}
      boxes={boxes}
      typed={typed}
      onDone={() => {
        setTyped(new Map());
        title.current!.focus({ preventScroll: true }); // the button that had the focus goes away
      }}
      onWords={
        words &&
        (() => {
          setTyped(new Map());
          setFinishing(false);
          moveTo(stops.findIndex(({ line }) => line === words.path[0]));
          undo(words.path[0], words);
        })
      }
    />
  );
  /** The question of this line, once nothing in it is silent any more. */
  const ready = !lit && !opened && line !== undefined && inTheDark(questions, spots.map(({ path }) => path[0])).find(({ from, to }) => line >= from && line <= to);
  const offer = ready && (
    <Button onClick={() => setDark(ready.from)}>Do {ready.name} with the light off</Button>
  );
  const form = opened && <OpenSpot key={opened.key} bench={bench} spot={opened} />;
  /** What takes the place of the column. Where there is room, the form hangs from its strip on the sheet instead. */
  const instead = light || (!beside && form);
  /** What the student page lacks. The answer boxes are in it, whether the teacher has pressed the button for them or not. */
  const left = spots.filter(({ problem }) => problem);
  const other = !wide ? "Open a file" : open.id === SAMPLE ? "Open your own Word file" : "Open another file";

  return (
    <div id="worksheet" onClick={() => setDropped(0)}>
      <title>{`${open.name}, Handout Loud`}</title>
      <p role="status" className="sr-only">
        {news}
      </p>
      <SiteHeader>
        <h1 ref={title} tabIndex={-1} className="ml-auto min-w-0 truncate max-sm:sr-only">
          {open.name}
        </h1>
        <PageLink to="/" className="inline-flex min-h-11 shrink-0 items-center underline underline-offset-4">
          {other}
        </PageLink>
      </SiteHeader>
      <Band bench={finishing ? { ...bench, spots: left } : bench} keys={onDrawing && !finishing && dark === undefined} />
      {/* Outside of main, whose children keep clear of the band when they scroll. */}
      {dark !== undefined && (
        <Dark
          blocks={sheet.blocks}
          boxes={boxes}
          start={dark}
          onLight={(typed) => {
            setDark(undefined);
            setTyped(typed);
            if (typed.size && onDrawing) moveTo(stops.findIndex(({ pieces }) => pieces.some(({ box }) => box && typed.has(box.name))));
          }}
        />
      )}
      <main className="page pt-3 pb-(--under)">
        {dropped > 0 && (
          <p key={dropped} role="alert" className="mb-3 text-lg font-semibold">
            That file was not opened. Press "{other}" first.
          </p>
        )}
        {finishing && !typed.size ? (
          <Finish open={open} sheet={sheet} left={left} asIs={asIs} onBack={back} onDark={setDark} />
        ) : onDrawing ? (
          <div className="bench">
            {instead && (
              <div key={opened?.key} className="column">
                {instead}
              </div>
            )}
            {/* Hidden and not taken away, so the ticks stay as they are. */}
            <div className="column" hidden={!!opened || lit}>
              <Column bench={bench} offer={offer} onFinish={finish}>
                {!opened && line !== undefined && <LineWork bench={bench} line={line} onFinish={finish} />}
              </Column>
            </div>
            <Sheet key={`${beside} ${roomy}`} bench={bench} typed={typed} form={beside && form} onFail={() => setFailed(true)} />
          </div>
        ) : (
          <div className="grid max-w-[760px] gap-6">
            {failed && wide && <p className="text-lg font-semibold">The page could not be drawn. Every line that could be read is still in the list.</p>}
            {light || <Column bench={bench} onFinish={finish} />}
            <Lines bench={bench} onFinish={finish} offer={offer} />
          </div>
        )}
      </main>
    </div>
  );
}
