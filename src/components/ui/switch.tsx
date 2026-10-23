"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "cn";

function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "border-input bg-input/60 focus-visible:ring-ring/50 data-checked:border-primary data-checked:bg-primary relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors outline-none after:absolute after:inset-x-0 after:-inset-y-2 focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="bg-background pointer-events-none block size-5 translate-x-0.5 rounded-full shadow transition-transform data-checked:translate-x-6"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
