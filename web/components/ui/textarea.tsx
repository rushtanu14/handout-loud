import { cn } from "cn";
import type { ComponentProps } from "react";

function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "block field-sizing-content text-wrap min-h-24 w-full resize-none rounded-control border-2 border-foreground bg-card px-3 py-2 text-lg aria-invalid:border-destructive",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
