"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { T } from "@/components/t";

/**
 * Minimal accordion for the homepage FAQ. One item open at a time; keyboard
 * accessible (native <button> + aria-expanded / aria-controls); the panel
 * animates with grid-template-rows so height changes don't cause layout
 * shift outside the element itself. prefers-reduced-motion disables it.
 */
export function FaqAccordion({ items }) {
  const [open, setOpen] = useState(0);

  return (
    <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface/60">
      {items.map((item, i) => {
        const isOpen = open === i;
        return (
          <div key={item.q}>
            <h3>
              <button
                type="button"
                onClick={() => setOpen(isOpen ? -1 : i)}
                aria-expanded={isOpen}
                aria-controls={`faq-panel-${i}`}
                id={`faq-button-${i}`}
                className={cn(
                  "focus-ring flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-medium transition-colors sm:px-6 sm:text-[15px]",
                  isOpen ? "text-primary" : "text-secondary hover:text-primary",
                )}
              >
                <T k={item.q} />
                <ChevronDown
                  className={cn(
                    "size-4 shrink-0 text-muted transition-transform duration-200",
                    isOpen && "rotate-180 text-accent",
                  )}
                  strokeWidth={1.8}
                />
              </button>
            </h3>
            <div
              id={`faq-panel-${i}`}
              role="region"
              aria-labelledby={`faq-button-${i}`}
              className={cn(
                "grid transition-[grid-template-rows] duration-300 ease-out",
                isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
              )}
            >
              <div className="overflow-hidden">
                <p className="px-5 pb-5 text-sm leading-relaxed text-muted sm:px-6">
                  <T k={item.a} />
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
