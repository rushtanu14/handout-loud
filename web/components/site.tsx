import { MoonIcon, SunIcon } from "@phosphor-icons/react";
import type { ComponentProps, MouseEvent } from "react";
import { Button } from "@/components/ui/button";
import { go } from "@/lib/route";
import { useTheme } from "@/lib/theme";

/** A link inside the page. It keeps the open worksheet in memory, for browsers that keep nothing else. */
export function PageLink({ to, run = () => go(to), ...props }: { to: "/" | "/worksheet"; run?: () => void } & ComponentProps<"a">) {
  const open = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    run();
  };
  return <a href={to} onClick={open} {...props} />;
}

export function ThemeToggle() {
  const { dark, toggle } = useTheme();
  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label={dark ? "Use the light theme" : "Use the dark theme"}>
      {dark ? <SunIcon /> : <MoonIcon />}
    </Button>
  );
}

export function SiteHeader() {
  return (
    <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-3 sm:px-8">
      <PageLink to="/" className="-ml-1 inline-flex min-h-11 items-center gap-2.5 rounded-control px-1 text-lg font-bold">
        <img src="/icon.svg" alt="" width="28" height="28" />
        Handout Loud
      </PageLink>
      <ThemeToggle />
    </header>
  );
}
