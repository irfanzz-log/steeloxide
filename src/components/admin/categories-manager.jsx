"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { useLang } from "@/components/lang-provider";
import { api } from "@/components/admin/api";
import { nameCell, slugCell, TaxonomyTable, UsageBadge } from "@/components/admin/taxonomy-table";

/**
 * Categories CRUD.
 *
 * POST   /api/admin/categories        { name, description? }        → 201 Category
 * PATCH  /api/admin/categories/[id]   { name?, description?, sortOrder? } → Category
 * DELETE /api/admin/categories/[id]                                  → { ok: true }
 *
 * Contract notes (from the route source):
 *  - The slug is always derived server-side from `name`; it is not accepted.
 *  - PATCH ignores `name` shorter than 2 chars (silently), so validate here.
 *  - DELETE returns 409 while the category is linked to any asset.
 */
export function CategoriesManager({ categories }) {
  const router = useRouter();
  const { t } = useLang();
  const [editor, setEditor] = useState(null); // { mode: "create"|"edit", row }
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [busy, setBusy] = useState(false);

  const columns = [
    {
      key: "name",
      label: t("admin.cat.colName"),
      render: (row) => (
        <div className="flex min-w-0 flex-col">
          {nameCell(row.name)}
          {row.description ? (
            <span className="mt-0.5 line-clamp-1 text-xs text-muted">{row.description}</span>
          ) : null}
        </div>
      ),
    },
    { key: "slug", label: t("admin.cat.colSlug"), render: (row) => slugCell(row.slug) },
    {
      key: "usage",
      label: t("admin.cat.colUsage"),
      render: (row) => <UsageBadge count={row._count?.links ?? 0} />,
    },
    {
      key: "sortOrder",
      label: t("admin.cat.colOrder"),
      align: "right",
      render: (row) => <span className="font-mono text-xs text-secondary">{row.sortOrder}</span>,
    },
    {
      key: "actions",
      label: "",
      align: "right",
      render: (row) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t("admin.cat.editAria", { name: row.name })}
            onClick={() => setEditor({ mode: "edit", row })}
          >
            <Pencil className="size-3.5" />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t("admin.cat.deleteAria", { name: row.name })}
            className="text-muted hover:text-error"
            onClick={() => setConfirmDelete(row)}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  async function save(values) {
    setBusy(true);
    try {
      if (editor.mode === "create") {
        await api.post("/api/admin/categories", {
          name: values.name,
          description: values.description,
        });
        toast.success(t("admin.cat.created"));
      } else {
        await api.patch(`/api/admin/categories/${editor.row.id}`, {
          name: values.name,
          description: values.description,
          ...(values.sortOrder !== "" ? { sortOrder: Number(values.sortOrder) } : {}),
        });
        toast.success(t("admin.cat.updated"));
      }
      setEditor(null);
      router.refresh();
    } catch (error) {
      toast.error(error.message ?? t("admin.cat.saveError"));
    } finally {
      setBusy(false);
    }
  }

  async function destroy(row) {
    setBusy(true);
    try {
      await api.del(`/api/admin/categories/${row.id}`);
      toast.success(t("admin.cat.deleted"));
      setConfirmDelete(null);
      router.refresh();
    } catch (error) {
      // 409 when the category still has assets linked.
      toast.error(error.message ?? t("admin.cat.deleteError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TaxonomyTable
        columns={columns}
        rows={categories}
        emptyLabel={t("admin.cat.empty")}
        emptyHint={t("admin.cat.emptyHint")}
        createLabel={t("admin.cat.create")}
        onCreate={() => setEditor({ mode: "create" })}
      />

      <Dialog open={Boolean(editor)} onOpenChange={(open) => !open && setEditor(null)}>
        {editor ? (
          <CategoryDialogBody
            key={editor.mode === "edit" ? editor.row.id : "create"}
            initial={editor.mode === "edit" ? editor.row : null}
            busy={busy}
            onCancel={() => setEditor(null)}
            onSave={save}
          />
        ) : null}
      </Dialog>

      <Dialog open={Boolean(confirmDelete)} onOpenChange={(open) => !open && setConfirmDelete(null)}>
        {confirmDelete ? (
          <DialogContent
            title={t("admin.cat.deleteTitle", { name: confirmDelete.name })}
            description={t("admin.cat.deleteBody")}
            footer={
              <>
                <Button variant="ghost" onClick={() => setConfirmDelete(null)} disabled={busy}>
                  {t("common.cancel")}
                </Button>
                <Button variant="danger" loading={busy} onClick={() => destroy(confirmDelete)}>
                  {t("common.delete")}
                </Button>
              </>
            }
          >
            <p className="text-sm text-secondary">
              {(confirmDelete._count?.links ?? 0) > 0
                ? t("admin.cat.deleteLinked", { n: confirmDelete._count.links })
                : t("admin.cat.deleteUnlinked")}
            </p>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  );
}

function CategoryDialogBody({ initial, busy, onCancel, onSave }) {
  const { t } = useLang();
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [sortOrder, setSortOrder] = useState(String(initial?.sortOrder ?? "0"));
  const isEdit = Boolean(initial);

  function submit(event) {
    event.preventDefault();
    if (name.trim().length < 2) {
      toast.error(t("admin.cat.nameTooShort"));
      return;
    }
    onSave({ name: name.trim(), description: description.trim(), sortOrder });
  }

  return (
    <DialogContent
      title={isEdit ? t("admin.cat.editTitle") : t("admin.cat.create")}
      description={isEdit ? t("admin.cat.editDesc") : t("admin.cat.createDesc")}
      footer={
        <>
          <Button variant="ghost" type="button" onClick={onCancel} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="category-form" loading={busy}>
            {isEdit ? t("common.save") : t("admin.cat.createAction")}
          </Button>
        </>
      }
    >
      <form id="category-form" onSubmit={submit} className="space-y-4">
        <Field label={t("admin.cat.colName")} htmlFor="cat-name" hint={t("admin.cat.nameHint")}>
          <Input
            id="cat-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            required
            minLength={2}
            autoFocus
          />
        </Field>
        <Field
          label={t("admin.cat.fieldDesc")}
          htmlFor="cat-description"
          hint={t("admin.cat.descHint", { n: description.length })}
        >
          <Textarea
            id="cat-description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={300}
          />
        </Field>
        {isEdit ? (
          <Field
            label={t("admin.cat.colOrder")}
            htmlFor="cat-sort"
            hint={t("admin.cat.orderHint")}
          >
            <Input
              id="cat-sort"
              inputMode="numeric"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value.replace(/[^\d-]/g, ""))}
              className="font-mono"
            />
          </Field>
        ) : null}
      </form>
    </DialogContent>
  );
}
