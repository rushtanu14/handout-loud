import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-control border-2 text-base font-semibold whitespace-nowrap transition-[background-color,border-color,scale] duration-150 ease-out select-none active:scale-[0.97] data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:size-5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /* Ink, for the next step only. */
        primary:
          "border-transparent bg-foreground text-background [--halo:light-dark(#1b1a16,#fff)] [--ring:light-dark(#fff,#1b1a16)] hover:bg-press",
        secondary: "border-foreground hover:bg-muted",
        link: "border-transparent underline underline-offset-4 hover:decoration-2",
      },
      size: {
        default: "min-h-11 px-4 py-2",
      },
    },
    compoundVariants: [{ variant: "link", className: "px-0" }],
    defaultVariants: { variant: "secondary", size: "default" },
  },
);

function Button({ className, variant, size, ...props }: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return <ButtonPrimitive data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

export { Button, buttonVariants };
