"use client";

import Link from "next/link";
import {
  Eye,
  Plus,
  Search,
  CopyPlus,
  Pencil,
  Ellipsis,
  Send,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { renderPdfThumbnail } from "@/lib/pdf-thumbnail";
import { createSharedSerialQueue } from "@/lib/shared-serial-queue";

import { DocumentThumbnail } from "@/components/shared/document-thumbnail";
import { ShellButton } from "@/components/shared/form-shell";
import { PageHeader } from "@/components/shared/page-header";
import { StatusPanel } from "@/components/shared/status-panel";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { TemplateListItem } from "@/lib/templates";

type TemplatesShellProps = {
  initialState?: "error";
  initialSearch?: string;
  templates?: readonly TemplateListItem[];
};

const pageDescription =
  "Reusable documents with saved fields and recipient roles.";

export function TemplatesShell({
  initialState,
  initialSearch = "",
  templates = [],
}: TemplatesShellProps) {
  const router = useRouter();
  const [filter, setFilter] = useState(initialSearch);
  const [copying, setCopying] = useState<string>();
  const [copyError, setCopyError] = useState("");
  const [pendingCopy, setPendingCopy] = useState<TemplateListItem | null>(null);
  const [copyName, setCopyName] = useState("");
  const [sort, setSort] = useState("recent");
  const shown = templates.filter((t) =>
    [t.name, ...t.roleNames].some((value) =>
      value.toLowerCase().includes(filter.trim().toLowerCase()),
    ),
  );
  if (sort === "name") shown.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === "name-desc") shown.sort((a, b) => b.name.localeCompare(a.name));
  function openCopy(template: TemplateListItem) {
    setCopyError("");
    setCopyName(("Copy of " + template.name).slice(0, 160));
    setPendingCopy(template);
  }
  async function copyTemplate() {
    const template = pendingCopy;
    const name = copyName.trim();
    if (!template || !name || copying) return;
    setCopying(template.id);
    setCopyError("");
    try {
      const response = await fetch("/api/templates/" + template.id, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await response.json();
      if (!response.ok || !data.id) {
        setCopyError(data.error ?? "Could not copy this template.");
        return;
      }
      setFilter("");
      setPendingCopy(null);
      router.push("/templates/" + data.id + "/edit");
      router.refresh();
    } catch {
      setCopyError(
        "Could not copy this template. Check the template list before retrying.",
      );
    } finally {
      setCopying(undefined);
    }
  }

  const [pendingDelete, setPendingDelete] = useState<TemplateListItem | null>(
    null,
  );
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleConfirmDelete() {
    if (!pendingDelete || isDeleting) {
      return;
    }

    setDeleteError(null);
    setIsDeleting(true);

    try {
      const response = await fetch(`/api/templates/${pendingDelete.id}`, {
        method: "DELETE",
      });

      // Already gone is as good as deleted.
      if (!response.ok && response.status !== 404) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;

        setDeleteError(payload?.error ?? "Unable to delete this template.");
        return;
      }

      setPendingDelete(null);
      router.refresh();
    } catch {
      setDeleteError("Unable to delete this template.");
    } finally {
      setIsDeleting(false);
    }
  }

  if (initialState === "error") {
    return (
      <div className="space-y-5">
        <PageHeader
          description={pageDescription}
          title="Templates"
          action={
            <ShellButton href="/templates/new">
              <Plus className="size-4" />
              Create template
            </ShellButton>
          }
        />
        <StatusPanel
          action={{ href: "/templates", label: "Retry" }}
          description="We couldn't load your templates. Try again in a moment."
          title="Couldn't load templates"
          tone="error"
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        description={pageDescription}
        title="Templates"
        action={
          <ShellButton href="/templates/new">
            <Plus className="size-4" />
            Create template
          </ShellButton>
        }
      />

      {templates.length > 0 && (
        <div className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <label className="relative min-w-0 basis-full flex-1 sm:basis-auto sm:max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-(--secondary)" />
            <input
              className="field-input w-full pl-9"
              aria-label="Search templates"
              type="search"
              placeholder="Search templates or recipient roles"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-(--secondary)" role="status">
              {shown.length} of {templates.length} templates
            </span>
            <select
              aria-label="Sort templates"
              className="field-input w-auto"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="recent">Most recent</option>
              <option value="name">Name A–Z</option>
              <option value="name-desc">Name Z–A</option>
            </select>
          </div>
        </div>
      )}
      {copyError && !pendingCopy && (
        <p role="alert" className="notice notice-danger">
          {copyError}
        </p>
      )}
      {templates.length > 0 && !shown.length && (
        <p role="status">No matching templates.</p>
      )}
      {templates.length === 0 ? (
        <section
          className="panel px-6 py-14 sm:py-16"
          data-animate="enter"
          data-animate-delay="1"
        >
          <div className="mx-auto flex max-w-lg flex-col items-center gap-5 text-center">
            <span className="flex h-28 items-center justify-center">
              <DocumentThumbnail title="" />
            </span>
            <div className="space-y-2">
              <h2 className="text-2xl font-extrabold tracking-[-0.03em] text-(--fg)">
                No templates yet
              </h2>
              <p className="text-[0.9375rem] leading-6 text-(--secondary)">
                Choose Create template to write a document or upload a PDF or
                Word file and place fields. You can also save any prepared
                document as a template.
              </p>
            </div>
          </div>
        </section>
      ) : (
        <section
          className="panel overflow-hidden"
          data-animate="enter"
          data-animate-delay="1"
        >
          <ul className="divide-y divide-(--border)">
            {shown.map((template) => (
              <li
                className="flex min-w-0 flex-col gap-3 px-4 py-4 transition-colors hover:bg-(--page) xl:flex-row xl:items-center xl:justify-between sm:px-5"
                key={template.id}
              >
                <div className="flex min-w-0 items-center gap-4">
                  <Link
                    className="group relative block h-[66px] w-12 shrink-0"
                    title="Click to preview"
                    aria-label={`Preview ${template.name}`}
                    href={`/templates/${template.id}/edit?preview=1`}
                  >
                    <TemplateThumbnail id={template.id} />
                    <span className="absolute inset-0 grid place-items-center rounded-md bg-white/70 text-sky-700 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                      <Eye className="size-6" />
                    </span>
                  </Link>
                  <div className="min-w-0 space-y-1.5">
                    <h2 className="break-words text-base font-semibold text-(--fg)">
                      <Link
                        href={`/templates/${template.id}/edit?preview=1`}
                        className="hover:underline"
                      >
                        {template.name}
                      </Link>
                    </h2>
                    <p className="text-xs leading-5 text-(--secondary)">
                      {template.pageCountLabel} · {template.fieldCountLabel} ·
                      Saved {template.createdAtLabel}
                    </p>
                    <ul
                      aria-label={`Signers in ${template.name}`}
                      className="flex flex-wrap gap-2"
                    >
                      {template.roleNames.map((roleName, index) => (
                        <li
                          className="pill pill-neutral"
                          key={`${String(index)}-${roleName}`}
                        >
                          {index + 1}. {roleName}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Link
                    className="btn-quiet min-h-11 px-3"
                    href={`/templates/${template.id}/edit`}
                  >
                    <Pencil className="size-4" /> Edit template
                  </Link>
                  <ShellButton
                    className="min-h-11"
                    href={`/templates/${template.id}/use`}
                  >
                    Use template
                  </ShellButton>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className="btn-quiet min-h-11 px-3"
                        aria-label={`Actions for ${template.name}`}
                      >
                        <Ellipsis className="size-5" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-48">
                      <DropdownMenuItem asChild>
                        <Link href={`/templates/${template.id}/edit?preview=1`}>
                          <Eye /> Preview
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={!!copying}
                        onSelect={() => openCopy(template)}
                        aria-label={`Create template copy of ${template.name}`}
                      >
                        <CopyPlus /> Copy template
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href={`/templates/${template.id}/send-many`}>
                          <Send /> Send to many
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => {
                          setDeleteError(null);
                          setPendingDelete(template);
                        }}
                        aria-label={`Delete the template ${template.name}`}
                      >
                        <Trash2 /> Delete template
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {pendingCopy && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !copying) setPendingCopy(null);
          }}
        >
          <DialogContent className="max-w-md sm:p-7">
            <DialogHeader>
              <DialogTitle>Create template copy</DialogTitle>
              <DialogDescription>
                Create an independent reusable copy of “{pendingCopy.name}”. Its
                document, named fields and roles will be preserved; changes
                won’t affect the original.
              </DialogDescription>
            </DialogHeader>
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void copyTemplate();
              }}
            >
              <label className="grid gap-2 text-sm font-semibold">
                Copy name
                <input
                  aria-label="Copy name"
                  className="field-input"
                  maxLength={160}
                  required
                  value={copyName}
                  disabled={!!copying}
                  onChange={(event) => setCopyName(event.target.value)}
                />
              </label>
              {copyError && (
                <p role="alert" className="notice notice-danger text-sm">
                  {copyError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <ShellButton
                  variant="secondary"
                  disabled={!!copying}
                  onClick={() => setPendingCopy(null)}
                >
                  Cancel
                </ShellButton>
                <ShellButton
                  type="submit"
                  loading={!!copying}
                  disabled={!copyName.trim()}
                >
                  {copying ? "Creating…" : "Create copy"}
                </ShellButton>
              </div>
            </form>
            <p className="text-xs text-(--secondary)">
              To prepare an employee’s separate document instead, choose Use
              template. You can name that draft, personalize its values and add
              recipients.
            </p>
          </DialogContent>
        </Dialog>
      )}

      {pendingDelete ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !isDeleting) {
              setPendingDelete(null);
            }
          }}
        >
          <DialogContent className="max-w-md sm:p-8" showCloseButton={false}>
            <div className="space-y-4">
              <DialogHeader className="space-y-3">
                <DialogTitle>Delete this template?</DialogTitle>
                <DialogDescription asChild>
                  <div className="space-y-2 text-sm leading-6 text-(--secondary)">
                    <p>
                      &ldquo;{pendingDelete.name}&rdquo; will be removed for
                      good.
                    </p>
                    <p>Documents you already made from it are not affected.</p>
                  </div>
                </DialogDescription>
              </DialogHeader>

              {deleteError ? (
                <div className="notice notice-danger" role="alert">
                  <p>{deleteError}</p>
                </div>
              ) : null}

              <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
                <ShellButton
                  disabled={isDeleting}
                  onClick={() => setPendingDelete(null)}
                  variant="secondary"
                >
                  Cancel
                </ShellButton>
                <ShellButton
                  loading={isDeleting}
                  onClick={handleConfirmDelete}
                  variant="danger"
                >
                  {isDeleting ? "Deleting..." : "Delete template"}
                </ShellButton>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

const thumbnails = createSharedSerialQueue((id: string) =>
  renderPdfThumbnail({ url: "/api/templates/" + encodeURIComponent(id) }),
);
function TemplateThumbnail({ id }: { id: string }) {
  const target = useRef<HTMLSpanElement>(null);
  const [image, setImage] = useState("");
  useEffect(() => {
    const el = target.current;
    if (!el) return;
    let stopped = false;
    let release: (() => void) | undefined;
    let objectUrl: string | undefined;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting) || release) return;
      observer.disconnect();
      const request = thumbnails.request(id);
      release = request.release;
      void request.result
        .then((blob) => {
          if (!stopped) {
            objectUrl = URL.createObjectURL(blob);
            setImage(objectUrl);
          }
        })
        .catch(() => undefined);
    });
    observer.observe(el);
    return () => {
      stopped = true;
      observer.disconnect();
      release?.();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);
  return (
    <span
      ref={target}
      aria-hidden="true"
      className="block size-full rounded-sm bg-white bg-contain bg-center bg-no-repeat shadow-sm"
      style={image ? { backgroundImage: "url(" + image + ")" } : undefined}
    >
      {!image && <DocumentThumbnail title="" />}
    </span>
  );
}
