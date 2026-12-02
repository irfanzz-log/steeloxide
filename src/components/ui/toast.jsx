"use client";

import { Toaster as Sonner } from "sonner";

export function Toaster() {
  return (
    <Sonner
      theme="dark"
      position="bottom-right"
      toastOptions={{
        style: {
          background: "var(--surface-elevated)",
          border: "1px solid var(--border-strong)",
          color: "var(--text-primary)",
          borderRadius: "6px",
          fontSize: "13px",
        },
      }}
    />
  );
}

export { toast } from "sonner";
