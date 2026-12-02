import { formatDate, EMPTY_VALUE } from "@/lib/format";
import { TimeAgo } from "@/components/time-ago";
import { Badge } from "@/components/ui/badge";
import { T } from "@/components/t";

/**
 * Small presentational cells shared by Server Components (admin tables) and
 * Client Components (asset preview panel).
 *
 * This module is deliberately free of "use client" and of any server-only API,
 * so BOTH sides can import it. Anything that touches the filesystem, the
 * database, or node:crypto belongs in a separate server-only module — a client
 * import of such a module yields `undefined` component exports at runtime
 * ("Element type is invalid ... got: undefined").
 *
 * admin-ui.jsx re-exports these for backwards compatibility.
 */

const PREVIEW_KEY = {
  PENDING: "admin.ui.previewPending",
  PROCESSING: "admin.ui.previewProcessing",
  READY: "admin.ui.previewReady",
  FAILED: "admin.ui.previewFailed",
  MANUAL: "admin.ui.previewManual",
};

const PREVIEW_TONE = {
  READY: "info",
  MANUAL: "info",
  PROCESSING: "warning",
  PENDING: "warning",
  FAILED: "error",
};

export function PreviewBadge({ status }) {
  const key = PREVIEW_KEY[status];
  return (
    <Badge tone={PREVIEW_TONE[status] ?? "neutral"}>
      {key ? <T k={key} /> : String(status ?? EMPTY_VALUE).toLowerCase()}
    </Badge>
  );
}

export function DateCell({ value, relative = false }) {
  if (!value) return <span className="text-muted">—</span>;
  return (
    <span className="whitespace-nowrap text-xs text-secondary" title={new Date(value).toISOString()}>
      {relative ? <TimeAgo date={value} /> : formatDate(value)}
    </span>
  );
}
