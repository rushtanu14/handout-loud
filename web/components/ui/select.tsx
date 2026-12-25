import { CaretDownIcon } from "@phosphor-icons/react";
import { cn } from "cn";
import type { ComponentProps } from "react";

/** The browser's own list, so phones and screen readers get the one they know. */
function Select({ className, ...props }: ComponentProps<"select">) {
  return (
    <span className="relative inline-flex max-w-full">
      <select
        data-slot="select"
        className={cn(
          "min-h-11 min-w-0 cursor-pointer truncate appearance-none rounded-control border-2 border-foreground bg-card py-2 pr-9 pl-3 text-base font-semibold",
          className,
        )}
        {...props}
      />
      <CaretDownIcon aria-hidden weight="bold" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" />
    </span>
  );
}

export { Select };
