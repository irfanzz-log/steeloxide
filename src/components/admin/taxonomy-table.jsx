"use client";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useLang } from "@/components/lang-provider";
import {
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui/table";

/**
 * Shared taxonomy table shell (categories and tags).
 * Purely presentational; the data comes from the server page on each
 * router.refresh().
 */
export function TaxonomyTable({ columns, rows, emptyLabel, emptyHint, onCreate, createLabel }) {
  const router = useRouter();
  const { t } = useLang();

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted">
          {rows.length === 1 ? t("admin.cat.rowsOne") : t("admin.cat.rowsMany", { n: rows.length })}
        </p>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => router.refresh()}>
            {t("admin.cat.refresh")}
          </Button>
          <Button size="sm" onClick={onCreate}>
            {createLabel}
          </Button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-line bg-surface/70">
        <Table>
          <THead>
            <TR className="hover:bg-transparent">
              {columns.map((col) => (
                <TH key={col.key} className={col.align === "right" ? "text-right" : undefined}>
                  {col.label}
                </TH>
              ))}
            </TR>
          </THead>
          <TBody>
            {rows.map((row) => (
              <TR key={row.id}>
                {columns.map((col) => (
                  <TD key={col.key} className={col.align === "right" ? "text-right" : col.className}>
                    {col.render(row)}
                  </TD>
                ))}
              </TR>
            ))}
            {rows.length === 0 ? (
              <TR className="hover:bg-transparent">
                <TD colSpan={columns.length} className="py-10 text-center">
                  <p className="text-sm text-secondary">{emptyLabel}</p>
                  {emptyHint ? <p className="mt-1 text-xs text-muted">{emptyHint}</p> : null}
                </TD>
              </TR>
            ) : null}
          </TBody>
        </Table>
      </div>
    </div>
  );
}

export function UsageBadge({ count }) {
  const { t } = useLang();
  if (!count) return <Badge tone="outline">{t("admin.cat.usageUnused")}</Badge>;
  return <Badge tone="category">{t("admin.cat.usageCount", { n: count })}</Badge>;
}

export function slugCell(value) {
  return <span className="font-mono text-xs text-muted">{value}</span>;
}

export function nameCell(value) {
  return <span className="font-medium text-primary">{value}</span>;
}
