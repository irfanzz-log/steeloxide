import { cn } from "@/lib/cn";

const base =
  "w-full rounded bg-surface border border-line-strong px-3 text-sm text-primary placeholder:text-muted transition-colors focus-ring focus:border-accent/60 disabled:opacity-50";

export function Input({ className, type = "text", ...props }) {
  return <input type={type} className={cn(base, "h-9", className)} {...props} />;
}

export function Textarea({ className, rows = 4, ...props }) {
  return (
    <textarea rows={rows} className={cn(base, "py-2 leading-relaxed resize-y", className)} {...props} />
  );
}

export function Select({ className, children, ...props }) {
  return (
    <select className={cn(base, "h-9 pr-8 appearance-none", className)} {...props}>
      {children}
    </select>
  );
}

export function Field({ label, hint, error, htmlFor, children, className }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {label ? (
        <label htmlFor={htmlFor} className="block text-xs font-medium text-secondary">
          {label}
        </label>
      ) : null}
      {children}
      {error ? (
        <p className="text-xs text-error">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function Checkbox({ className, label, ...props }) {
  return (
    <label className="inline-flex items-center gap-2 text-sm text-secondary cursor-pointer select-none">
      <input
        type="checkbox"
        className={cn(
          "size-4 rounded-sm border border-line-strong bg-surface accent-accent focus-ring",
          className,
        )}
        {...props}
      />
      {label}
    </label>
  );
}
