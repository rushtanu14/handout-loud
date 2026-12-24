import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-control border-2 text-base font-semibold whitespace-nowrap transition-[background-color,border-color,scale] duration-150 ease-out select-none active:scale-[0.97] data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:size-5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /* Yellow means "press this", so only the next step gets it. */
        primary: "border-transparent bg-primary text-primary-foreground hover:bg-primary-press",
        secondary: "border-input bg-card hover:border-foreground",
        ghost: "border-transparent hover:bg-muted",
        link: "border-transparent underline underline-offset-4 hover:decoration-2",
      },
      size: {
        default: "min-h-11 px-4 py-2",
        icon: "size-11",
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
