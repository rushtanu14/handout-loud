import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "cn";
import type { ComponentProps } from "react";

function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <InputPrimitive
      data-slot="input"
      className={cn(
        "min-h-11 w-full min-w-0 rounded-control border-2 border-foreground bg-card px-3 py-2 text-lg aria-invalid:border-destructive",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
