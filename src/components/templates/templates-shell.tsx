"use client";

import Link from "next/link";
import { Eye, Plus } from "lucide-react";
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
import type { TemplateListItem } from "@/lib/templates";

type TemplatesShellProps = {
  initialState?: "error";
  templates?: readonly TemplateListItem[];
};

const pageDescription =
  "Documents you send often, with their fields and signing order already in place.";

export function TemplatesShell({
  initialState,
  templates = [],
}: TemplatesShellProps) {
  const router = useRouter();
  const [filter, setFilter] = useState("");
  const [copying, setCopying] = useState<string>();
  const [copyError, setCopyError] = useState("");
  const shown = templates.filter((t) =>
    [t.name, ...t.roleNames].some((value) =>
      value.toLowerCase().includes(filter.trim().toLowerCase()),
    ),
  );
  async function copyTemplate(template: TemplateListItem) {
    const name = window
      .prompt(
        "Name the new template. It will have its own document, roles and fields.",
        ("Copy of " + template.name).slice(0, 160),
      )
      ?.trim();
    if (!name || copying) return;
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
        <input
          className="field-input max-w-md"
          aria-label="Search templates"
          type="search"
          placeholder="Search by template or role"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      {copyError && (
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
            <ShellButton href="/dashboard">Go to documents</ShellButton>
          </div>
        </section>
      ) : (
        <section
          className="panel p-5 sm:p-7"
          data-animate="enter"
          data-animate-delay="1"
        >
          <ul className="space-y-3">
            {shown.map((template) => (
              <li
                className="well flex flex-col gap-4 p-4 xl:flex-row xl:items-center xl:justify-between sm:p-5"
                key={template.id}
              >
                <div className="flex min-w-0 items-center gap-4">
                  <Link
                    className="group relative block h-[74px] w-14 shrink-0"
                    title="Click to preview"
                    aria-label={`Preview ${template.name}`}
                    href={`/templates/${template.id}/edit?preview=1`}
                  >
                    <TemplateThumbnail id={template.id} />
                    <span className="absolute inset-0 grid place-items-center rounded-md bg-white/70 text-sky-700 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                      <Eye className="size-6" />
                    </span>
                  </Link>
                  <div className="min-w-0 space-y-2">
                    <h2 className="truncate text-[1.0625rem] font-extrabold text-(--fg)">
                      <Link
                        href={`/templates/${template.id}/edit?preview=1`}
                        className="hover:underline"
                      >
                        {template.name}
                      </Link>
                    </h2>
                    <p className="text-sm leading-6 text-(--secondary)">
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
                    Edit
                  </Link>
                  <button
                    type="button"
                    className="btn-quiet min-h-11 px-3"
                    disabled={!!copying}
                    onClick={() => void copyTemplate(template)}
                  >
                    {copying === template.id ? "Copying…" : "Duplicate"}
                  </button>
                  <button
                    aria-label={`Delete the template ${template.name}`}
                    className="btn-quiet btn-quiet-danger min-h-11 px-4"
                    onClick={() => {
                      setDeleteError(null);
                      setPendingDelete(template);
                    }}
                    type="button"
                  >
                    Delete
                  </button>
                  <ShellButton
                    className="min-h-11"
                    href={`/templates/${template.id}/send-many`}
                    variant="secondary"
                  >
                    Send to many
                  </ShellButton>
                  <ShellButton
                    className="min-h-11"
                    href={`/templates/${template.id}/use`}
                  >
                    Use template
                  </ShellButton>
                </div>
              </li>
            ))}
          </ul>
        </section>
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
