import type { ComponentProps, MouseEvent, ReactNode } from "react";
import { go, type Path } from "@/lib/route";

/** A link inside the page. It keeps the open worksheet in memory, for browsers that keep nothing else. */
export function PageLink({ to, run = () => go(to), ...props }: { to: Path; run?: () => void } & ComponentProps<"a">) {
  const open = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    run();
  };
  return <a href={to} onClick={open} {...props} />;
}

/** The name, with a strip of domes where a voice would say nothing, and what else a page has to say in its first row. */
export function SiteHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="page flex min-h-15 flex-wrap items-center justify-between gap-x-5 text-lg">
      <PageLink to="/" aria-label="Handout Loud, start page" className="inline-flex min-h-11 flex-wrap items-center font-bold">
        Handout <span className="domes mx-[5px] h-4 w-10" /> Loud
      </PageLink>
      {children}
    </header>
  );
}
