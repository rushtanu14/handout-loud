import { WarningIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { look, MOST, openFile, openSample, tried, useDesk } from "@/lib/desk";
import { byKeyboard } from "@/lib/motion";

/** Opens what was chosen in this field. */
export function take(field: HTMLInputElement) {
  const file = field.files?.[0];
  field.value = ""; // so the same file can be chosen again after it is mended
  if (file) void openFile(file);
}

/** Takes in a file that is chosen, or dropped anywhere on the page, so a near miss still counts. */
export function useDrop() {
  const { kept } = useDesk();
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void look();
    const listening = new AbortController();
    const on = (type: "dragover" | "dragleave" | "drop", run: (event: DragEvent) => void) =>
      addEventListener(type, run, { signal: listening.signal });
    addEventListener("focus", look, { signal: listening.signal }); // another tab may have opened or forgotten one
    on("dragover", () => setOver(true));
    on("dragleave", (event) => event.relatedTarget === null && setOver(false));
    on("drop", (event) => {
      setOver(false);
      const [file, ...others] = event.dataTransfer?.files ?? [];
      if (file) void openFile(file, false, others.length);
    });
    return () => listening.abort();
  }, []);

  return {
    over,
    /** The sample would lose something when it starts over. */
    tried: tried(kept),
    choose: () => input.current!.click(),
    /** Has to be somewhere on the page. */
    picker: <input ref={input} type="file" hidden accept=".docx" onChange={(event) => take(event.target)} />,
  };
}

/** Where a worksheet goes in. */
export function Drop() {
  const { reading } = useDesk();
  const { over, tried, choose, picker } = useDrop();
  return (
    <div
      className={`rounded-control border-2 px-4 py-4 transition-colors duration-150 ease-out sm:px-6 ${over ? "border-foreground bg-foreground text-background" : "border-border bg-muted"}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
        <p className="mr-auto min-w-0 text-lg font-semibold break-words">
          {reading ? `Reading ${reading}` : over ? "Let go to open it" : "Drop a Word worksheet here"}
        </p>
        <p role="status" className="sr-only">
          {reading && `Reading ${reading}`}
        </p>
        {picker}
        <Button disabled={!!reading} focusableWhenDisabled onClick={choose}>
          Choose a Word file
        </Button>
        <Button disabled={!!reading} focusableWhenDisabled className="max-w-full whitespace-normal" onClick={openSample}>
          Try the sample{tried && " from the start"}
        </Button>
      </div>
      <DropNotes />
    </div>
  );
}

/** Why a file was not opened, and what would be lost with the next one. */
export function DropNotes() {
  const { open, unkept, kept, refused } = useDesk();
  const full = kept.filter(({ id }) => !unkept || id !== open?.id).length >= MOST; // the one that is not kept takes no place
  const reason = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    reason.current?.scrollIntoView({ block: "nearest", behavior: byKeyboard() ? "instant" : "smooth" });
  }, [refused]);
  return (
    <>
      {refused && (
        <p ref={reason} role="alert" className="mt-3 flex items-start gap-2 text-lg font-medium text-destructive">
          <WarningIcon weight="bold" aria-hidden className="mt-1 size-5 shrink-0" />
          {refused}
        </p>
      )}
      {unkept && open && (
        <p className="mt-3 text-lg">This browser is not keeping {open.name}. Opening another worksheet loses it and its fixes.</p>
      )}
      {full && (
        <p className="mt-3 text-lg">
          This browser keeps {MOST} worksheets. Opening another one forgets the oldest, {kept.at(-1)!.name}, and its fixes.
        </p>
      )}
    </>
  );
}
