"use client";

import * as DropdownPrimitive from "@radix-ui/react-dropdown-menu";
import { cn } from "@/lib/cn";

export const Dropdown = DropdownPrimitive.Root;
export const DropdownTrigger = DropdownPrimitive.Trigger;

export function DropdownContent({ className, align = "end", children, ...props }) {
  return (
    <DropdownPrimitive.Portal>
      <DropdownPrimitive.Content
        align={align}
        sideOffset={6}
        className={cn(
          "z-50 min-w-44 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-line-strong bg-elevated p-1 shadow-2xl",
          className,
        )}
        {...props}
      >
        {children}
      </DropdownPrimitive.Content>
    </DropdownPrimitive.Portal>
  );
}

export function DropdownItem({ className, destructive, children, ...props }) {
  return (
    <DropdownPrimitive.Item
      className={cn(
        "flex cursor-pointer select-none items-center gap-2 rounded px-2.5 py-1.5 text-sm outline-none",
        destructive
          ? "text-error data-[highlighted]:bg-error/10"
          : "text-secondary data-[highlighted]:bg-hover data-[highlighted]:text-primary",
        className,
      )}
      {...props}
    >
      {children}
    </DropdownPrimitive.Item>
  );
}

export function DropdownLabel({ children }) {
  return (
    <DropdownPrimitive.Label className="px-2.5 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wider text-muted">
      {children}
    </DropdownPrimitive.Label>
  );
}

export function DropdownSeparator() {
  return <DropdownPrimitive.Separator className="my-1 h-px bg-line" />;
}
