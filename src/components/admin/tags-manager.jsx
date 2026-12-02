"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { useLang } from "@/components/lang-provider";
import { api } from "@/components/admin/api";
import { nameCell, slugCell, TaxonomyTable, UsageBadge } from "@/components/admin/taxonomy-table";

/**
 * Tags CRUD.
 *
 * POST   /api/admin/tags        { name }                 → 201 Tag
 * PATCH  /api/admin/tags/[id]   { name }                 → Tag
 * DELETE /api/admin/tags/[id]                            → { ok: true }
 *
 * Contract notes (from the route source):
 *  - Slug is derived from the name server-side (never accepted).
 *  - Names are truncated to 32 chars by the API; PATCH replaces name AND slug,
 *    so renaming a tag breaks any existing /tags/<slug> links.
 *  - DELETE returns 409 while the tag is linked to assets.
 */
export function TagsManager({ tags }) {
  const router = useRouter();
  const { t } = useLang();
  const [editor, setEditor] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [busy, setBusy] = useState(false);

  const columns = [
    { key: "name", label: t("admin.tags.colName"), render: (row) => nameCell(row.name) },
    { key: "slug", label: t("admin.tags.colSlug"), render: (row) => slugCell(row.slug) },
    {
      key: "usage",
      label: t("admin.tags.colUsage"),
      render: (row) => <UsageBadge count={row._count?.links ?? 0} />,
    },
    {
      key: "createdAt",
      label: t("admin.tags.colCreated"),
      render: (row) => (
        <span className="font-mono text-xs text-muted">
          {new Date(row.createdAt).toISOString().slice(0, 10)}
        </span>
      ),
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
            aria-label={t("admin.tags.renameAria", { name: row.name })}
            onClick={() => setEditor({ mode: "edit", row })}
          >
            <Pencil className="size-3.5" />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t("admin.tags.deleteAria", { name: row.name })}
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
        await api.post("/api/admin/tags", { name: values.name });
        toast.success(t("admin.tags.created"));
      } else {
        await api.patch(`/api/admin/tags/${editor.row.id}`, { name: values.name });
        toast.success(t("admin.tags.renamed"));
      }
      setEditor(null);
      router.refresh();
    } catch (error) {
      toast.error(error.message ?? t("admin.tags.saveError"));
    } finally {
      setBusy(false);
    }
  }

  async function destroy(row) {
    setBusy(true);
    try {
      await api.del(`/api/admin/tags/${row.id}`);
      toast.success(t("admin.tags.deleted"));
      setConfirmDelete(null);
      router.refresh();
    } catch (error) {
      toast.error(error.message ?? t("admin.tags.deleteError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TaxonomyTable
        columns={columns}
        rows={tags}
        emptyLabel={t("admin.tags.empty")}
        emptyHint={t("admin.tags.emptyHint")}
        createLabel={t("admin.tags.create")}
        onCreate={() => setEditor({ mode: "create" })}
      />

      <Dialog open={Boolean(editor)} onOpenChange={(open) => !open && setEditor(null)}>
        {editor ? (
          <TagDialogBody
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
            title={t("admin.tags.deleteTitle", { name: confirmDelete.name })}
            description={t("admin.tags.deleteBody")}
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
                ? t("admin.tags.deleteLinked", { n: confirmDelete._count.links })
                : t("admin.tags.deleteUnlinked")}
            </p>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  );
}

function TagDialogBody({ initial, busy, onCancel, onSave }) {
  const { t } = useLang();
  const [name, setName] = useState(initial?.name ?? "");
  const isEdit = Boolean(initial);

  function submit(event) {
    event.preventDefault();
    if (!name.trim()) {
      toast.error(t("admin.tags.nameRequired"));
      return;
    }
    onSave({ name: name.trim().slice(0, 32) });
  }

  return (
    <DialogContent
      title={isEdit ? t("admin.tags.editTitle") : t("admin.tags.create")}
      description={t("admin.tags.dialogDesc")}
      footer={
        <>
          <Button variant="ghost" type="button" onClick={onCancel} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="tag-form" loading={busy}>
            {isEdit ? t("common.save") : t("admin.tags.createAction")}
          </Button>
        </>
      }
    >
      <form id="tag-form" onSubmit={submit}>
        <Field label={t("admin.tags.colName")} htmlFor="tag-name" hint={`${name.length}/32`}>
          <Input
            id="tag-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={32}
            required
            autoFocus
          />
        </Field>
      </form>
    </DialogContent>
  );
}
