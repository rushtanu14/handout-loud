import { WarningIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { PageLink } from "@/components/site";
import { look, openFile, openSample, useDesk } from "@/lib/desk";
import { byKeyboard } from "@/lib/motion";

/** Where a worksheet goes in. A file dropped anywhere on the page lands here too, so a near miss still counts. */
export function Drop() {
  const { kept, reading, refused } = useDesk();
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const reason = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    void look();
    const listening = new AbortController();
    const on = (type: "dragover" | "dragleave" | "drop", run: (event: DragEvent) => void) =>
      addEventListener(type, run, { signal: listening.signal });
    on("dragover", () => setOver(true));
    on("dragleave", (event) => event.relatedTarget === null && setOver(false));
    on("drop", (event) => {
      setOver(false);
      const file = event.dataTransfer?.files[0];
      if (file) void openFile(file);
    });
    return () => listening.abort();
  }, []);

  useEffect(() => {
    reason.current?.scrollIntoView({ block: "nearest", behavior: byKeyboard() ? "instant" : "smooth" });
  }, [refused]);

  return (
    <div className={`rounded-control border-2 px-4 py-4 transition-colors duration-150 ease-out sm:px-6 ${over ? "border-foreground bg-primary text-primary-foreground" : "border-border bg-muted"}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
        <p className="mr-auto min-w-0 text-lg font-semibold break-words">{reading ? `Reading ${reading}` : over ? "Let go to open it" : "Drop a Word worksheet here"}</p>
        <p role="status" className="sr-only">
          {reading && `Reading ${reading}`}
        </p>
        <input
          ref={picker}
          type="file"
          hidden
          accept=".docx"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = ""; // so the same file can be chosen again after it is mended
            if (file) void openFile(file);
          }}
        />
        <Button disabled={!!reading} focusableWhenDisabled onClick={() => picker.current!.click()}>
          Choose a Word file
        </Button>
        <Button disabled={!!reading} focusableWhenDisabled onClick={openSample}>
          Try the sample
        </Button>
      </div>
      {refused && (
        <p ref={reason} role="alert" className="mt-3 flex items-start gap-2 text-lg font-medium text-destructive">
          <WarningIcon weight="bold" aria-hidden className="mt-1 size-5 shrink-0" />
          {refused}
        </p>
      )}
      {kept && !reading && (
        <p className="mt-3">
          <PageLink to="/worksheet" className="font-semibold underline underline-offset-4 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
            Go back to {kept}
          </PageLink>
          . Opening another file forgets it and its fixes.
        </p>
      )}
    </div>
  );
}
