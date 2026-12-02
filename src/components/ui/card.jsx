import { cn } from "@/lib/cn";

export function Card({ className, children, ...props }) {
  return (
    <div
      className={cn(
        "rounded-lg border border-line bg-surface/70 min-w-0",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ className, title, description, actions, children }) {
  return (
    <div className={cn("flex flex-col items-start justify-between gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-start sm:gap-4", className)}>
      <div className="min-w-0">
        {title ? <h3 className="text-sm font-semibold text-primary truncate">{title}</h3> : null}
        {description ? <p className="mt-0.5 text-xs text-muted">{description}</p> : null}
        {children}
      </div>
      {actions ? <div className="w-full min-w-0 shrink-0 sm:w-auto sm:flex sm:items-center sm:gap-2">{actions}</div> : null}
    </div>
  );
}

export function CardBody({ className, children }) {
  return <div className={cn("p-4", className)}>{children}</div>;
}

export function SectionHeading({ title, description, actions, className }) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-3", className)}>
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-primary">{title}</h2>
        {description ? <p className="mt-1 text-sm text-secondary">{description}</p> : null}
      </div>
      {actions}
    </div>
  );
}

export function Stat({ label, value, hint, icon: Icon, tone = "default" }) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between">
        <p className="text-xs font-medium uppercase tracking-wider text-muted">{label}</p>
        {Icon ? (
          <Icon
            className={cn(
              "size-4",
              tone === "accent" && "text-accent",
              tone === "success" && "text-success",
              tone === "warning" && "text-warning",
              tone === "error" && "text-error",
              tone === "default" && "text-muted",
            )}
          />
        ) : null}
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-primary">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </Card>
  );
}

export function EmptyState({ icon: Icon, title, description, action, className }) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-line-strong bg-surface/40 px-6 py-14 text-center",
        className,
      )}
    >
      {Icon ? (
        <div className="grid size-10 place-items-center rounded-full border border-line bg-elevated text-muted">
          <Icon className="size-5" />
        </div>
      ) : null}
      <div>
        <p className="text-sm font-medium text-primary">{title}</p>
        {description ? <p className="mt-1 text-xs text-muted max-w-sm">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Skeleton({ className }) {
  return <div className={cn("skeleton rounded", className)} />;
}

export function Separator({ className }) {
  return <div className={cn("h-px w-full bg-line", className)} />;
}
