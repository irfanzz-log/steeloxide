import { cn } from "@/lib/cn";
import { T } from "@/components/t";

export function Table({ className, children }) {
  return (
    <div className="w-full overflow-x-auto scrollbar-thin">
      <table className={cn("w-full border-collapse text-sm", className)}>{children}</table>
    </div>
  );
}

export function THead({ children }) {
  return <thead className="bg-surface">{children}</thead>;
}

export function TH({ className, children, ...props }) {
  return (
    <th
      className={cn(
        "border-b border-line px-4 py-2.5 text-left text-[11px] font-medium uppercase tracking-wider text-muted",
        className,
      )}
      {...props}
    >
      {children}
    </th>
  );
}

export function TBody({ children }) {
  return <tbody>{children}</tbody>;
}

export function TR({ className, children, ...props }) {
  return (
    <tr className={cn("border-b border-line/70 last:border-0 hover:bg-elevated/60", className)} {...props}>
      {children}
    </tr>
  );
}

export function TD({ className, children, ...props }) {
  return (
    <td className={cn("px-4 py-2.5 align-middle text-secondary", className)} {...props}>
      {children}
    </td>
  );
}

export function ProgressBar({ value = 0, className, tone = "accent" }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  const tones = {
    accent: "bg-accent",
    success: "bg-success",
    warning: "bg-warning",
    error: "bg-error",
  };
  return (
    <div
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-line", className)}
      role="progressbar"
      aria-valuenow={v}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-300", tones[tone])}
        style={{ width: `${v}%` }}
      />
    </div>
  );
}

export function Pagination({ page, totalPages, onChange, className }) {
  if (totalPages <= 1) return null;
  return (
    <div className={cn("flex items-center justify-between gap-3 text-xs text-muted", className)}>
      <span>
        Page {page} of {totalPages}
      </span>
      <div className="flex gap-1.5">
        <a
          aria-disabled={page <= 1}
          className={cn(
            "rounded border border-line-strong px-2.5 py-1 hover:bg-elevated",
            page <= 1 && "pointer-events-none opacity-40",
          )}
          href={onChange(page - 1)}
        >
          <T k="pagination.previous" />
        </a>
        <a
          aria-disabled={page >= totalPages}
          className={cn(
            "rounded border border-line-strong px-2.5 py-1 hover:bg-elevated",
            page >= totalPages && "pointer-events-none opacity-40",
          )}
          href={onChange(page + 1)}
        >
          <T k="pagination.next" />
        </a>
      </div>
    </div>
  );
}
