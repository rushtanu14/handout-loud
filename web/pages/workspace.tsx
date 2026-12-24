// The page of the open worksheet: which of its parts are there, and where they stand. What they show and do is in web/lib/bench.ts.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Band } from "@/components/band";
import { Summary } from "@/components/column";
import { Drop } from "@/components/drop";
import { HandOut } from "@/components/hand-out";
import { KeptList } from "@/components/kept";
import { LineWork } from "@/components/line-work";
import { Lines } from "@/components/lines";
import { Sheet } from "@/components/sheet";
import { PageLink, SiteHeader } from "@/components/site";
import { useBench } from "@/lib/bench";
import { drawn, type Open, restore, SAMPLE, useDesk } from "@/lib/desk";
import { stop } from "@/lib/voice";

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

/** The drawn page needs room for its words and for the band. web/index.css asks the same question under the name `sheet`. */
const roomy = matchMedia("(min-width: 900px) and (min-height: 30rem)");
const watch = (changed: () => void) => {
  roomy.addEventListener("change", changed);
  return () => roomy.removeEventListener("change", changed);
};

/** One open worksheet. On a wide screen it is the drawn page with a column beside it, and otherwise the list of its lines. */
function Work(open: Open) {
  const bench = useBench(open);
  const { sheet, blocks, stops, spots, outside, opened, done, playing, current, news, openSpot, moveTo } = bench;
  const wide = useSyncExternalStore(watch, () => roomy.matches);
  const [failed, setFailed] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const onDrawing = wide && !failed;
  /** The line that the column is about. It does not run along with the voice. */
  const line = opened ? (opened.path[0] ?? -1) : (done?.line ?? (playing ? undefined : current.line));

  useEffect(() => {
    title.current!.focus({ preventScroll: true });
    drawn();
  }, []);
  function finish() {
    stop();
    setFinishing(true);
  }
  /** Back from the end to the worksheet, or to one line of it with its first spot open. */
  function back(line?: number) {
    setFinishing(false);
    const spot = spots.find(({ path, problem }) => problem && (path[0] ?? -1) === line);
    if (spot) return openSpot(spot);
    title.current!.focus({ preventScroll: true });
    if (line !== undefined) moveTo(stops.findIndex((stop) => stop.line === line));
  }

  return (
    <div id="worksheet">
      <title>{`${open.name}, Handout Loud`}</title>
      <p role="status" className="sr-only">
        {news}
      </p>
      <SiteHeader>
        <h1 ref={title} tabIndex={-1} className="ml-auto min-w-0 truncate max-sm:sr-only">
          {open.name}
        </h1>
        <PageLink to="/" className="inline-flex min-h-11 shrink-0 items-center underline underline-offset-4">
          {!wide ? "Open a file" : open.id === SAMPLE ? "Open your own Word file" : "Open another file"}
        </PageLink>
      </SiteHeader>
      <Band bench={bench} keys={onDrawing && !finishing} />
      <main className="page pt-3 pb-(--under)">
        {finishing ? (
          <HandOut
            open={open}
            sheet={sheet}
            left={[...outside.map((problem) => ({ block: -1, problem })), ...blocks.flatMap(({ problems }, block) => problems.filter(({ code }) => code !== "blank").map((problem) => ({ block, problem })))]}
            onBack={() => back()}
            onSpot={back}
          />
        ) : onDrawing ? (
          // The column stands beside the sheet where there is room. On a narrower screen it stands above, and the work on a line lies over the sheet.
          <div className="grid grid-cols-[760px] gap-x-9 gap-y-6 min-[1200px]:grid-cols-[760px_minmax(0,1fr)]">
            <div className="grid content-start gap-4 min-[1200px]:sticky min-[1200px]:top-6 min-[1200px]:order-1 min-[1200px]:self-start">
              {/* The picture can be seen on the sheet itself, so its form needs no second one. */}
              <div className="over-sheet empty:hidden min-[1200px]:[&_img]:hidden">
                {line !== undefined && <LineWork bench={bench} line={line} onFinish={finish} />}
              </div>
              <div className={opened ? "min-[1200px]:hidden" : ""}>
                <Summary bench={bench} onFinish={finish} />
              </div>
            </div>
            <Sheet bench={bench} onFail={() => setFailed(true)} />
          </div>
        ) : (
          <div className="grid max-w-[760px] gap-6">
            {failed && wide && <p className="text-lg font-semibold">The page could not be drawn. Every line that could be read is still in the list.</p>}
            <Summary bench={bench} onFinish={finish} />
            <Lines bench={bench} onFinish={finish} />
          </div>
        )}
      </main>
    </div>
  );
}
