import { createHash } from "node:crypto";
import { formatBytes, formatDate, formatPrice, formatRelative, slugify } from "./format";

export function sha256(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}

export { formatBytes, formatDate, formatPrice, formatRelative, slugify };
