"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { FileUp, Plus, X } from "lucide-react";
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
  const [editing, setEditing] = useState(Boolean(existing));
  const [initialPreview, setInitialPreview] = useState(preview);
  const [workingFields, setWorkingFields] = useState<FieldPlacement[]>(
    existing?.fields ?? [],
  );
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
    const design = { roles, fields };
    let response: Response;
    if (existing) {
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
          <label className="relative flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-(--border-strong) bg-(--page) p-7 text-center focus-within:ring-2">
            <FileUp className="size-8 text-(--accent)" />
            <strong>{file?.name ?? "Upload PDF"}</strong>
            <span className="text-sm text-(--secondary)">
              Drop a file or click to choose · Up to 20 MB
            </span>
            <input
              type="file"
              aria-label="Upload PDF"
              accept=".pdf,application/pdf"
              className="absolute inset-0 size-full cursor-pointer opacity-0"
              onChange={(event) => {
                const next = event.target.files?.[0];
                if (!next) return;
                event.target.value = "";
                if (
                  next.size > MAX_UPLOAD_SIZE_BYTES ||
                  !next.name.toLowerCase().endsWith(".pdf")
                ) {
                  setError("Choose a PDF up to 20 MB.");
                  return;
                }
                if (
                  workingFields.length &&
                  !confirm("Changing the PDF will clear the fields. Continue?")
                )
                  return;
                setWorkingFields([]);
                setError("");
                setFile(next);
                if (!name.trim()) setName(next.name.slice(0, -4).slice(0, 160));
              }}
            />
          </label>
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
                className="field-input"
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
              {!existing && roles.length > 1 && (
                <button
                  type="button"
                  aria-label={"Remove role " + (index + 1)}
                  className="btn-quiet px-2"
                  onClick={() => {
                    if (
                      workingFields.some((field) => field.signerId === role.id)
                    ) {
                      setError(
                        "Reassign or remove the fields for this role first.",
                      );
                      return;
                    }
                    setRoles(roles.filter((r) => r !== role));
                  }}
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          ))}
          {!existing && roles.length < maxRoles && (
            <button
              type="button"
              className="btn-quiet"
              onClick={() =>
                setRoles([
                  ...roles,
                  {
                    id: crypto.randomUUID(),
                    name: "Signer " + (roles.length + 1),
                    kind: "signer",
                  },
                ])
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
          disabled={!name.trim() || (!existing && !file)}
        >
          Add fields →
        </ShellButton>
      </form>
    </main>
  );
}
