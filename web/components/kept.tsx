import { type ComponentProps, useEffect, useId, useRef, useState } from "react";
import { PageLink } from "@/components/site";
import { Button } from "@/components/ui/button";
import { forget, goOn, MOST, useDesk } from "@/lib/desk";
import { useReady } from "@/lib/motion";

/** The answer to a question that comes up right where the teacher pressed. A key that is still held is no answer either. */
function Yes({ onClick, ...props }: ComponentProps<typeof Button>) {
  const ready = useReady();
  return (
    <Button
      autoFocus
      className={ready ? "" : "pointer-events-none"}
      onKeyDown={(event) => event.repeat && event.preventDefault()}
      onClick={ready ? onClick : undefined}
      {...props}
    />
  );
}

/** Forgets the worksheet with this `id`, or all of them without one. It asks first. */
export function Forget({ id, onGone, ...props }: { id?: string; onGone: () => void } & ComponentProps<typeof Button>) {
  const [asking, setAsking] = useState<boolean>(); // undefined until asked, so "Keep it" can give the focus back
  const [stuck, setStuck] = useState(false); // the browser would not forget it
  return (
    <>
      {asking ? (
        <>
          <Yes onClick={async () => ((await forget(id)) ? onGone() : setStuck(true))}>Yes, forget {id ? "it" : "them all"}</Yes>
          <Button variant="link" onClick={() => setAsking(false)}>
            Keep {id ? "it" : "them"}
          </Button>
        </>
      ) : (
        <Button {...props} autoFocus={asking === false} onClick={() => setAsking(true)} />
      )}
      {stuck && (
        <p role="alert" className="max-w-[60ch] basis-full text-lg font-semibold">
          This browser did not let go of the {id ? "worksheet" : "worksheets"}. Clear the data of this site in your browser's
          settings.
        </p>
      )}
    </>
  );
}

/** The way back to every worksheet that is kept, newest first. */
export function KeptList() {
  const { open, unkept, kept } = useDesk();
  const [gone, setGone] = useState<{ what: string }>(); // a new one each time, so the focus moves each time
  const news = useRef<HTMLParagraphElement>(null);
  const about = useId();
  useEffect(() => news.current?.focus(), [gone]); // the button that had the focus is gone too
  return (
    <>
      {gone && (
        <p ref={news} tabIndex={-1} className="mt-6 text-lg font-semibold wrap-anywhere">
          {gone.what} forgotten.
        </p>
      )}
      {kept.length > 0 && (
        <section aria-labelledby={about} className="mt-8 text-lg">
          <h2 id={about} className="text-2xl font-bold">
            Go back to a worksheet
          </h2>
          {!unkept && kept.length < MOST && (
            <p className="mt-1">
              Each one stays in this browser, with your fixes, until you forget it or your browser clears it.
            </p>
          )}
          <ul className="mt-4 border-t-2 border-border">
            {kept.map(({ id, name, at, left }, i) => {
              const last = `last open ${new Date(at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}`;
              return (
                <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b-2 border-border py-3">
                  <div className="min-w-0 flex-1 basis-60 wrap-anywhere">
                    <PageLink
                      to="/worksheet"
                      href={`/worksheet#go=${encodeURIComponent(id)}`}
                      run={() => goOn(id)}
                      aria-describedby={`${about}${i}`}
                      className="font-semibold underline underline-offset-4 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
                    >
                      <span className="sr-only">Go back to </span>
                      {name}
                    </PageLink>
                    <p id={`${about}${i}`} className="text-muted-foreground">
                      {unkept && id === open?.id
                        ? "Not kept by this browser"
                        : left === undefined
                          ? last.replace("l", "L")
                          : `${left === 1 ? "1 spot" : `${left || "No"} spots`} left, ${last}`}
                    </p>
                  </div>
                  <Forget
                    id={id}
                    aria-label={`Forget ${name}`}
                    aria-describedby={`${about}${i}`}
                    onGone={() => setGone({ what: `${name} is` })}
                  >
                    Forget
                  </Forget>
                </li>
              );
            })}
          </ul>
          {kept.length > 1 && (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Forget onGone={() => setGone({ what: `All ${kept.length} worksheets are` })}>
                Forget all {kept.length} worksheets
              </Forget>
            </div>
          )}
        </section>
      )}
    </>
  );
}
