import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group";
import { cn } from "cn";

/** A switch between a few named choices. One is always on. */
function ToggleGroup({ className, ...props }: ToggleGroupPrimitive.Props) {
  return <ToggleGroupPrimitive data-slot="toggle-group" className={cn("inline-flex rounded-control border-2 border-input bg-card", className)} {...props} />;
}

function ToggleGroupItem({ className, ...props }: Toggle.Props) {
  return (
    <Toggle
      data-slot="toggle-group-item"
      className={cn(
        "min-h-10 px-3 text-base pointer-coarse:min-h-11 font-semibold transition-colors duration-150 ease-out select-none first:rounded-l-[8px] last:rounded-r-[8px] hover:bg-muted focus-visible:z-10 aria-pressed:bg-foreground aria-pressed:text-background",
        className,
      )}
      {...props}
    />
  );
}

export { ToggleGroup, ToggleGroupItem };
