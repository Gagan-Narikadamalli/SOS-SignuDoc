"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { normalizeSigningSteps } from "@/lib/signing-steps";
import { renumberPrefills } from "@/lib/field-design";
import Link from "next/link";
import {
  FileUp,
  Plus,
  Trash2,
  FilePenLine,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { PrepareLiveShell } from "@/components/envelopes/prepare-live-shell";
import { ShellButton } from "@/components/shared/form-shell";
import { loadPdfJsModule } from "@/lib/pdfjs-client";
import { type TemplateRole, templateRolesSchema } from "@/lib/schemas/template";
import { type FieldPlacement } from "@/lib/schemas/field";
import { type PrepareEnvelopeData } from "@/lib/envelopes";
import { type getTemplateDesign } from "@/lib/templates";
import { MAX_UPLOAD_SIZE_BYTES, MAX_PDF_PAGES } from "@/lib/types/domain";
import {
  createDraftFromDirectUpload,
  createDraftFromForm,
} from "@/lib/upload-document";

const WordProcessor = dynamic(() => import("./word-processor"), {
  ssr: false,
  loading: () => <p className="p-10 text-center">Opening document editor…</p>,
});

function sequence(roles: TemplateRole[]) {
  const steps = normalizeSigningSteps(roles.map((r, i) => r.step ?? i + 1));
  return roles.map((r, i) => ({ ...r, step: steps[i] }));
}

type Props = {
  maxRoles: number;
  existing?: NonNullable<Awaited<ReturnType<typeof getTemplateDesign>>>;
  uploadPrefix?: string | null;
  preview?: boolean;
};

async function measurePdf(source: string | File) {
  const pdfjs = await loadPdfJsModule();
  const task = pdfjs.getDocument(
    typeof source === "string"
      ? { url: source }
      : { data: new Uint8Array(await source.arrayBuffer()) },
  );
  try {
    const pdf = await task.promise;
    if (pdf.numPages > MAX_PDF_PAGES) throw new Error("Too many pages");
    const pages = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const { width, height } = page.getViewport({ scale: 1 });
      pages.push({ widthPt: width, heightPt: height, pageNumber });
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

export function TemplateDesigner({
  existing,
  uploadPrefix,
  maxRoles,
  preview,
}: Props) {
  const router = useRouter();
  const [name, setName] = useState(existing?.name ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [roles, setRoles] = useState<TemplateRole[]>(
    existing?.roles ?? [{ id: "role-1", name: "Employee", kind: "signer" }],
  );
  const [record, setRecord] = useState<PrepareEnvelopeData>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(Boolean(existing && preview));
  const [documentSource, setDocumentSource] = useState(
    existing?.documentSource ?? "",
  );
  const [writing, setWriting] = useState<"new" | "edit" | File>();
  const [removing, setRemoving] = useState<string>();
  const [destination, setDestination] = useState("");
  const [workingFields, setWorkingFields] = useState<FieldPlacement[]>(
    existing?.fields ?? [],
  );
  const remaining = roles.filter(
    (r) => r.id !== removing && r.kind !== "approver",
  );
  const affected = workingFields.filter(
    (f) => f.signerId === removing && !f.prefillKey,
  );
  function moveRole(index: number, delta: number) {
    // Swap people and their field assignments while keeping parallel steps together.
    const positions = sequence(roles);
    const reordered = [...roles];
    const from = reordered.splice(index, 1)[0]!;
    reordered.splice(index + delta, 0, from);
    setRoles(
      reordered.map((role, i) => ({ ...role, step: positions[i]!.step })),
    );
  }
  function removeRole(id: string, target: string) {
    const next = roles.filter((role) => role.id !== id);
    const signer = next.find((role) => role.kind !== "approver");
    if (!signer) {
      setError(
        "Keep at least one signer. Add a new signer before removing this one.",
      );
      return;
    }
    setWorkingFields(
      renumberPrefills(
        workingFields.flatMap((field) => {
          if (field.signerId !== id) return [field];
          if (!field.prefillKey && !target) return [];
          return [{ ...field, signerId: target || signer.id }];
        }),
      ),
    );
    setRemoving(undefined);
    setRoles(sequence(next));
    setError("");
  }
  const [initialPreview, setInitialPreview] = useState(preview);
  const pdfUrl = record?.pdfUrl;
  useEffect(
    () => () => {
      if (pdfUrl?.startsWith("blob:")) URL.revokeObjectURL(pdfUrl);
    },
    [pdfUrl],
  );

  useEffect(() => {
    if (!editing || (!existing && !file)) return;
    let stopped = false;
    const source = file ?? "/api/templates/" + existing!.id;
    async function open() {
      setLoading(true);
      try {
        const pages = await measurePdf(source);
        if (stopped) return;
        const envelopeId = existing?.id ?? crypto.randomUUID();
        setRecord({
          envelopeId,
          fieldsRevision: 0,
          pageCount: pages.length,
          pages,
          title: name,
          status: "draft",
          pdfUrl:
            typeof source === "string" ? source : URL.createObjectURL(source),
          signers: roles.map((role, i) => ({
            id: role.id,
            name: role.name,
            email: "",
            order: i + 1,
            step: role.step ?? i + 1,
            role: role.kind ?? "signer",
          })),
          fields: workingFields.map((field) => ({
            ...field,
            id: field.id ?? crypto.randomUUID(),
            createdAt: 0,
            updatedAt: 0,
          })),
        });
      } catch {
        if (!stopped) {
          setError(
            "Unable to open the PDF. Check that it is unlocked and has at most " +
              MAX_PDF_PAGES +
              " pages.",
          );
          setEditing(false);
        }
      } finally {
        if (!stopped) setLoading(false);
      }
    }
    void open();
    return () => {
      stopped = true;
    };
  }, [editing, existing, file, name, roles, workingFields]);

  async function save(fields: FieldPlacement[]) {
    const design = {
      roles,
      fields,
      ...(file && documentSource
        ? {
            documentSource,
            replace: existing
              ? { id: existing.id, revision: existing.revision }
              : undefined,
          }
        : {}),
    };
    let response: Response;
    if (existing && !file) {
      response = await fetch("/api/templates/" + existing.id, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...design, name, revision: existing.revision }),
      });
    } else {
      if (!file) throw new Error("Choose a PDF first.");
      const input = { file, title: name, design };
      response = uploadPrefix
        ? await createDraftFromDirectUpload({ ...input, uploadPrefix })
        : await createDraftFromForm(input);
    }
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.id)
      throw new Error(
        result?.error ?? "Could not save this template. Please retry.",
      );
    router.replace("/templates");
    router.refresh();
  }

  if (writing)
    return (
      <WordProcessor
        initial={writing === "edit" ? documentSource : undefined}
        upload={writing instanceof File ? writing : undefined}
        title={
          writing instanceof File
            ? writing.name.replace(/\.docx$/i, "").slice(0, 160)
            : name
        }
        cancel={() => setWriting(undefined)}
        done={(pdf, source, title, pages) => {
          const reset = writing !== "edit" && workingFields.length > 0;
          const missing = workingFields.filter((f) => f.page > pages).length;
          if (
            reset &&
            !confirm(
              "Replacing this document will remove its fields. Continue?",
            )
          )
            return;
          if (
            !reset &&
            missing &&
            !confirm("Remove " + missing + " fields on deleted pages?")
          )
            return;
          if (reset || missing)
            setWorkingFields(
              reset
                ? []
                : renumberPrefills(
                    workingFields.filter((f) => f.page <= pages),
                  ),
            );
          setFile(pdf);
          setDocumentSource(source);
          setName(title);
          setWriting(undefined);
          setError("");
        }}
      />
    );

  if (editing && record)
    return (
      <PrepareLiveShell
        envelopeId={record.envelopeId}
        record={record}
        template={{
          preview: initialPreview,
          save,
          setup(fields) {
            setWorkingFields(fields);
            setInitialPreview(false);
            setEditing(false);
            setRecord(undefined);
          },
        }}
      />
    );
  if (loading || editing)
    return (
      <main className="p-10 text-center" role="status">
        Opening document…
      </main>
    );

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-10">
      <Link href="/templates" className="btn-quiet">
        ← Templates
      </Link>
      <form
        className="panel space-y-6 p-6 sm:p-9"
        onSubmit={(event) => {
          event.preventDefault();
          if (removing) return;
          const checked = templateRolesSchema.safeParse(roles);
          if (!checked.success) {
            setError(checked.error.issues[0]?.message ?? "Check role names.");
            return;
          }
          if (!name.trim() || (!existing && !file)) {
            setError("Name the template and choose a PDF.");
            return;
          }
          setError("");
          setName(name.trim());
          setRoles(checked.data);
          setEditing(true);
        }}
      >
        <div>
          <p className="section-eyebrow">1 of 3 · Document</p>
          <h1 className="mt-1 text-3xl font-extrabold">
            {existing ? "Template settings" : "Create template"}
          </h1>
        </div>
        {!existing && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="relative flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-(--border-strong) bg-(--page) px-3 py-6 text-center hover:border-(--accent) focus-within:ring-2">
              <FileUp className="size-7 text-(--accent)" />
              <strong>Upload a document</strong>
              <span className="text-sm text-(--secondary)">
                PDF or Word (.docx) · Up to 20 MB
              </span>
              <input
                type="file"
                aria-label="Upload PDF or DOCX"
                accept=".pdf,.docx"
                className="absolute inset-0 size-full cursor-pointer opacity-0"
                onChange={(event) => {
                  const next = event.target.files?.[0];
                  if (!next) return;
                  event.target.value = "";
                  if (
                    next.size > MAX_UPLOAD_SIZE_BYTES ||
                    !/\.(docx|pdf)$/i.test(next.name)
                  ) {
                    setError("Choose a PDF or DOCX up to 20 MB.");
                    return;
                  }
                  if (/\.docx$/i.test(next.name)) {
                    setWriting(next);
                    return;
                  }
                  if (
                    (workingFields.length || documentSource) &&
                    !confirm("Replace the document and clear its fields?")
                  )
                    return;
                  setDocumentSource("");
                  setWorkingFields([]);
                  setError("");
                  setFile(next);
                  if (!name.trim())
                    setName(next.name.slice(0, -4).slice(0, 160));
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => setWriting("new")}
              className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-(--border-strong) px-3 py-6 text-center hover:border-(--accent)"
            >
              <FilePenLine className="size-7 text-(--accent)" />
              <strong>Create your own document</strong>
              <span className="text-sm text-(--secondary)">
                Start with a blank page
              </span>
            </button>
          </div>
        )}
        {(file || existing) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-(--page) p-3">
            <span className="truncate text-sm font-semibold">
              {documentSource
                ? (name.trim() || "Untitled document") + " · Editable"
                : (file?.name ?? existing?.name)}
            </span>
            {documentSource && (
              <button
                type="button"
                className="btn-quiet"
                onClick={() => setWriting("edit")}
              >
                Edit document
              </button>
            )}
            {file && workingFields.length > 0 && (
              <span className="text-sm">
                Check field positions in preview after changing the document.
              </span>
            )}
          </div>
        )}
        <label className="block text-sm font-semibold">
          Template name
          <input
            required
            className="field-input mt-2"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={160}
            placeholder="Offer letter"
          />
        </label>
        <fieldset className="space-y-3">
          <legend className="font-bold">Recipient roles</legend>
          <p className="text-sm text-(--secondary)">
            Use a role like Employee or Manager. You’ll enter names and email
            addresses when you use the template.
          </p>
          {roles.map((role, index) => (
            <div className="flex items-center gap-2" key={role.id}>
              <span className="pill pill-neutral">
                {role.step ?? index + 1}
              </span>
              <input
                required
                aria-label={"Role " + (index + 1)}
                className="field-input min-w-0"
                maxLength={60}
                value={role.name}
                onChange={(event) =>
                  setRoles(
                    roles.map((r) =>
                      r === role ? { ...r, name: event.target.value } : r,
                    ),
                  )
                }
              />
              {role.kind === "approver" && <span>Approver</span>}
              {roles.length > 1 && (
                <div className="flex">
                  <button
                    type="button"
                    className="btn-quiet px-2 disabled:opacity-30"
                    title={"Move " + role.name + " earlier"}
                    aria-label={"Move role " + (index + 1) + " up"}
                    disabled={!!removing || index === 0}
                    onClick={() => moveRole(index, -1)}
                  >
                    <ArrowUp className="size-4" />
                  </button>
                  <button
                    type="button"
                    className="btn-quiet px-2 disabled:opacity-30"
                    title={"Move " + role.name + " later"}
                    aria-label={"Move role " + (index + 1) + " down"}
                    disabled={!!removing || index === roles.length - 1}
                    onClick={() => moveRole(index, 1)}
                  >
                    <ArrowDown className="size-4" />
                  </button>
                </div>
              )}
              {roles.length > 1 && (
                <button
                  type="button"
                  title={"Remove " + role.name}
                  aria-label={"Remove role " + (index + 1)}
                  className="btn-quiet px-2"
                  disabled={!!removing}
                  onClick={() => {
                    const next = roles.find(
                      (r) => r !== role && r.kind !== "approver",
                    );
                    if (
                      !next ||
                      !workingFields.some(
                        (f) => f.signerId === role.id && !f.prefillKey,
                      )
                    ) {
                      removeRole(role.id, next?.id ?? "");
                      return;
                    }
                    setRemoving(role.id);
                    setDestination(next.id);
                    setError("");
                  }}
                >
                  <Trash2 className="size-4" />
                </button>
              )}
            </div>
          ))}
          {removing && (
            <div className="space-y-3 rounded-xl bg-(--page) p-4">
              <strong>
                Remove {roles.find((r) => r.id === removing)?.name}?
              </strong>
              <label className="block text-sm">
                Assigned fields ({affected.length})
                <select
                  className="field-input mt-2"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                >
                  {remaining.map((r) => (
                    <option key={r.id} value={r.id}>
                      Move to {r.name}
                    </option>
                  ))}
                  <option value="">Delete these fields</option>
                </select>
              </label>
              <p className="text-sm">Sender prefills will be kept.</p>
              <button
                type="button"
                className="btn-quiet"
                onClick={() => setRemoving(undefined)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-quiet ml-2"
                onClick={() => removeRole(removing, destination)}
              >
                Remove role
              </button>
            </div>
          )}
          {!removing && roles.length < maxRoles && (
            <button
              type="button"
              className="btn-quiet"
              onClick={() =>
                setRoles(
                  sequence([
                    ...roles,
                    {
                      id: crypto.randomUUID(),
                      name: "Signer " + (roles.length + 1),
                      kind: "signer",
                    },
                  ]),
                )
              }
            >
              <Plus className="size-4" />
              Add signer role
            </button>
          )}
        </fieldset>
        {error && (
          <p className="notice notice-danger" role="alert">
            {error}
          </p>
        )}
        <ShellButton
          type="submit"
          disabled={!!removing || !name.trim() || (!existing && !file)}
        >
          {existing ? "Review fields →" : "Add fields →"}
        </ShellButton>
      </form>
    </main>
  );
}
