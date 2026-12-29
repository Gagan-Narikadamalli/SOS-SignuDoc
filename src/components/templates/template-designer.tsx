"use client";

import { mergeWordFields, type WordBox } from "@/lib/word-prefills";
import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import type { TextSample } from "@/lib/nearby-text";
import dynamic from "next/dynamic";
import {
  normalizeSigningSteps,
  changeSigningStepBoundary,
} from "@/lib/signing-steps";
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
import { EditorBrandMark } from "@/components/layout/brand";
import { PrepareLiveShell } from "@/components/envelopes/prepare-live-shell";
import { ShellButton } from "@/components/shared/form-shell";
import { loadPdfJsModule } from "@/lib/pdfjs-client";
import { type TemplateRole, templateRolesSchema } from "@/lib/schemas/template";
import { type FieldPlacement } from "@/lib/schemas/field";
import { type PrepareEnvelopeData } from "@/lib/envelopes";
import { type getTemplateDesign } from "@/lib/templates";
import { MAX_UPLOAD_SIZE_BYTES, MAX_PDF_PAGES } from "@/lib/types/domain";
import {
  MAX_TEMPLATE_PACKAGE_LENGTH,
  parseTemplatePackage,
} from "@/lib/template-package";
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
  startWriting?: boolean;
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
  startWriting,
}: Props) {
  const router = useRouter();
  const [name, setName] = useState(existing?.name ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [packageText, setPackageText] = useState("");
  const [roles, setRoles] = useState<TemplateRole[]>(
    existing?.roles ?? [{ id: "role-1", name: "Employee", kind: "signer" }],
  );
  const [record, setRecord] = useState<PrepareEnvelopeData>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(Boolean(existing));
  const [documentSource, setDocumentSource] = useState(
    existing?.documentSource ?? "",
  );
  const [textPages, setTextPages] = useState<TextSample[][]>();
  const pageCount = record?.pageCount;
  useEffect(() => {
    if (!editing || !documentSource || !pageCount || textPages) return;
    const controller = new AbortController();
    import("./word-processor")
      .then((module) =>
        module.savedWordTextPages(documentSource, pageCount, controller.signal),
      )
      .then((pages) => {
        if (!controller.signal.aborted) setTextPages(pages);
      })
      .catch(() => {
        if (!controller.signal.aborted) setTextPages([]);
      });
    return () => controller.abort();
  }, [editing, documentSource, pageCount, textPages]);
  const [writing, setWriting] = useState<
    "new" | "edit" | "pdf" | File | undefined
  >(startWriting && !existing ? "new" : undefined);
  const [original, setOriginal] = useState<File>();
  const [conversion, setConversion] =
    useState<Awaited<ReturnType<typeof import("./import-pdf").importPdf>>>();
  const [progress, setProgress] = useState("");
  const conversionRef = useRef<AbortController | null>(null);
  useEffect(() => () => conversionRef.current?.abort(), []);
  function keepPdf(pdf: File) {
    conversionRef.current?.abort();
    setProgress("");
    setWriting(undefined);
    if (existing) {
      setOriginal(undefined);
      setConversion(undefined);
      setError("");
      return;
    }
    setFile(pdf);
    setOriginal(pdf);
    setDocumentSource("");
    setTextPages(undefined);
    setConversion(undefined);
    if (pdf !== file) setWorkingFields([]);
    setError("");
    setName((current) => current.trim() || pdf.name.slice(0, -4).slice(0, 160));
  }
  async function openSavedPdf() {
    if (!existing) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/templates/" + existing.id, {
        cache: "no-store",
      });
      if (!response.ok) throw Error();
      const pdf = new File([await response.blob()], existing.name + ".pdf", {
        type: "application/pdf",
      });
      if (pdf.size > MAX_UPLOAD_SIZE_BYTES) throw Error();
      await convertPdf(pdf);
    } catch {
      setError(
        "Couldn't open the saved PDF. Reload the template and try again.",
      );
    } finally {
      setLoading(false);
    }
  }
  async function convertPdf(pdf: File) {
    conversionRef.current?.abort();
    const controller = new AbortController();
    conversionRef.current = controller;
    setOriginal(pdf);
    setConversion(undefined);
    setError("");
    setProgress("Opening PDF…");
    try {
      const { importPdf } = await import("./import-pdf");
      if (controller.signal.aborted) return;
      const result = await importPdf(pdf, controller.signal, setProgress);
      if (controller.signal.aborted) return;
      setConversion(result);
      setWriting("pdf");
    } catch (reason) {
      if (controller.signal.aborted) return;
      const problem = reason instanceof Error ? reason.message : "";
      setError(
        problem.includes("original") || problem.includes("selectable")
          ? problem
          : "Unable to convert this PDF. Try an unlocked PDF or use its original layout.",
      );
    } finally {
      if (!controller.signal.aborted) setProgress("");
    }
  }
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
  function changeRoleKind(id: string, kind: "signer" | "approver") {
    const role = roles.find((r) => r.id === id);
    if (!role || role.kind === kind) return;
    if (kind === "approver") {
      const target = roles.find((r) => r.id !== id && r.kind !== "approver");
      if (
        !target ||
        workingFields.some((f) => f.signerId === id && !f.prefillKey)
      ) {
        setError(
          "Keep at least one signer and reassign this role’s signer fields before changing it to an approver.",
        );
        return;
      }
      setWorkingFields((previous) =>
        previous.map((f) =>
          f.signerId === id ? { ...f, signerId: target.id } : f,
        ),
      );
    }
    setRoles((previous) =>
      previous.map((r) => (r.id === id ? { ...r, kind } : r)),
    );
    setError("");
  }
  function changeRoleTiming(index: number, joinPrevious: boolean) {
    setRoles((previous) => {
      const ordered = sequence(previous);
      const steps = changeSigningStepBoundary(
        ordered.map((r) => r.step!),
        index,
        joinPrevious,
      );
      return ordered.map((r, i) => ({ ...r, step: steps[i] }));
    });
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
  async function importPackage(source: string) {
    if (existing || loading) return;
    if (
      (file || workingFields.length) &&
      !confirm("Replace this unsaved template with the imported package?")
    )
      return;
    setError("");
    setLoading(true);
    try {
      const parsed = parseTemplatePackage(source, maxRoles);
      const pages = await measurePdf(parsed.file);
      if (pages.length !== parsed.pages)
        throw new Error(
          "The PDF page count does not match the template package.",
        );
      setName(parsed.name);
      setFile(parsed.file);
      setOriginal(parsed.file);
      setRoles(sequence(parsed.roles));
      setWorkingFields(parsed.fields);
      setDocumentSource("");
      setTextPages(undefined);
      setPackageText("");
      setInitialPreview(false);
      setRecord(undefined);
      setEditing(true);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to import the template package.",
      );
    } finally {
      setLoading(false);
    }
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

  async function save(fields: FieldPlacement[], useAfter = false) {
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
    router.replace(
      useAfter
        ? "/templates/" + encodeURIComponent(result.id) + "/use"
        : "/templates",
    );
    router.refresh();
  }

  if (progress && original)
    return (
      <main className="mx-auto mt-24 max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-8">
        <h1 className="text-xl font-bold">PDF to Word</h1>
        <p className="truncate">{original.name}</p>
        <p role="status">{progress}</p>
        <button
          type="button"
          className="btn-quiet"
          onClick={() => keepPdf(original)}
        >
          Use original PDF instead
        </button>
        <button
          type="button"
          className="btn-quiet"
          onClick={() => {
            conversionRef.current?.abort();
            setProgress("");
            setOriginal(undefined);
          }}
        >
          Cancel
        </button>
      </main>
    );
  if (writing)
    return (
      <WordProcessor
        initial={
          writing === "edit"
            ? documentSource
            : writing === "pdf"
              ? conversion?.source
              : undefined
        }
        conversion={
          writing === "pdf" && original && conversion
            ? {
                file: original,
                fonts: conversion.fonts,
                pages: conversion.pages,
                scanned: conversion.scanned,
                useOriginal: () => keepPdf(original),
              }
            : undefined
        }
        upload={writing instanceof File ? writing : undefined}
        title={
          writing instanceof File
            ? writing.name.replace(/\.docx$/i, "").slice(0, 160)
            : writing === "pdf" && !name.trim()
              ? original!.name.slice(0, -4).slice(0, 160)
              : name
        }
        cancel={() => setWriting(undefined)}
        done={(pdf, source, title, pages, boxes, styles) => {
          const reset =
            writing !== "edit" &&
            !(writing === "pdf" && (existing || original === file)) &&
            workingFields.length > 0;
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
          const prior: WordBox[] =
            writing === "edit" && documentSource
              ? (JSON.parse(documentSource).wordBoxes ?? [])
              : [];
          const signer = roles.find((r) => r.kind !== "approver");
          if (!signer && boxes.length)
            throw Error("Add a signer role before placing sender fields.");
          const updated = mergeWordFields(
            reset
              ? []
              : workingFields.filter((f) => f.wordAnchor || f.page <= pages),
            boxes,
            signer?.id ?? "",
            prior,
          );
          setWorkingFields(renumberPrefills(updated));
          setOriginal(undefined);
          setConversion(undefined);
          setFile(pdf);
          setDocumentSource(source);
          setTextPages(styles);
          setName(title);
          setWriting(undefined);
          // Continue directly to field placement. Settings remains available
          // from the field editor for changing the title and recipients.
          setInitialPreview(false);
          setRecord(undefined);
          const checked = templateRolesSchema.safeParse(roles);
          if (!checked.success || removing) {
            setError(
              removing
                ? "Finish removing the role before adding fields."
                : (checked.error?.issues[0]?.message ?? "Check role names."),
            );
            return;
          }
          setRoles(checked.data);
          setError("");
          setEditing(true);
        }}
      />
    );

  if (!existing && original && original !== file)
    return (
      <main className="mx-auto mt-14 max-w-2xl space-y-5 rounded-2xl border border-(--border-strong) bg-white p-7 shadow-sm">
        <p className="section-eyebrow">1 of 3 · Document</p>
        <h1 className="text-2xl font-extrabold">
          How would you like to open this PDF?
        </h1>
        <p className="break-words text-sm text-(--secondary)">
          {original.name}
        </p>
        {error && (
          <p
            role="alert"
            className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
          >
            {error}
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            aria-label="Keep as PDF"
            className="cursor-pointer space-y-2 rounded-xl border border-(--border-strong) p-5 text-left hover:border-(--accent) hover:bg-(--accent-softer)"
            onClick={() => keepPdf(original)}
          >
            <FileUp className="text-(--accent)" />
            <strong className="block">Keep as PDF</strong>
            <span className="block text-sm">
              Preserve every page exactly. Add sender text, signatures, dates
              and other fields over the original.
            </span>
          </button>
          <button
            type="button"
            aria-label="Open as Word"
            className="cursor-pointer space-y-2 rounded-xl border border-(--border-strong) p-5 text-left hover:border-(--accent) hover:bg-(--accent-softer)"
            onClick={() =>
              conversion ? setWriting("pdf") : void convertPdf(original)
            }
          >
            <FilePenLine className="text-(--accent)" />
            <strong className="block">Open as Word</strong>
            <span className="block text-sm">
              Edit selectable text and insert reusable fields. Fonts and spacing
              may change. Compare before saving.
            </span>
          </button>
        </div>
        <button
          className="btn-quiet"
          type="button"
          onClick={() => {
            setOriginal(undefined);
            setConversion(undefined);
            setError("");
          }}
        >
          Cancel
        </button>
      </main>
    );
  if (editing && record && (!documentSource || textPages))
    return (
      <PrepareLiveShell
        envelopeId={record.envelopeId}
        record={record}
        template={{
          preview: initialPreview,
          textPages,
          word: !!documentSource,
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
        {editing && documentSource
          ? "Opening PDF for field placement…"
          : "Opening document…"}
      </main>
    );

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-10">
      <div className="flex items-center justify-between gap-4">
        <Link href="/templates" className="btn-quiet">
          ← Templates
        </Link>
        <EditorBrandMark />
      </div>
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
                <br />
                Keep the PDF layout or edit the text in Word.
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
                  setOriginal(next);
                  setError("");
                  setConversion(undefined);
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
        {!existing && (
          <details className="rounded-xl border border-(--border) p-4">
            <summary className="cursor-pointer text-sm font-semibold">
              Import prepared template
            </summary>
            <div className="mt-4 space-y-3">
              <p className="text-sm text-(--secondary)">
                Open a template package with its PDF, field positions and
                recipient roles. Review the fields before saving.
              </p>
              <label className="block text-sm font-semibold">
                Template package file
                <input
                  type="file"
                  accept=".json,application/json"
                  className="field-input mt-2"
                  onChange={async (event) => {
                    const selected = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (!selected) return;
                    if (selected.size > MAX_TEMPLATE_PACKAGE_LENGTH) {
                      setError("The template package is too large.");
                      return;
                    }
                    try {
                      await importPackage(await selected.text());
                    } catch {
                      setError("Unable to read this template package.");
                    }
                  }}
                />
              </label>
              <label className="block text-sm font-semibold">
                Or paste template package
                <textarea
                  className="field-input mt-2 resize-y"
                  rows={3}
                  value={packageText}
                  aria-label="Paste template package"
                  maxLength={MAX_TEMPLATE_PACKAGE_LENGTH}
                  onChange={(event) => setPackageText(event.target.value)}
                />
              </label>
              <button
                type="button"
                className="btn-quiet"
                disabled={!packageText.trim() || loading}
                onClick={() => void importPackage(packageText)}
              >
                Import and review fields
              </button>
            </div>
          </details>
        )}
        {(file || existing) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-(--page) p-3">
            <span className="truncate text-sm font-semibold">
              {documentSource
                ? (name.trim() || "Untitled document") + " · Editable"
                : (file?.name ?? existing?.name)}
            </span>
            {!documentSource && (file || existing) && (
              <button
                className="btn-quiet"
                type="button"
                onClick={() =>
                  file ? void convertPdf(file) : void openSavedPdf()
                }
              >
                Open as Word
              </button>
            )}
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
          <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
            <strong>Sender / Manager (you)</strong>
            <p className="mt-1 text-xs">
              This preparation role fills sender values before inviting
              recipients. It does not require a separate signing invitation.
            </p>
          </div>
          <p className="text-sm text-(--secondary)">
            Use a role like Employee or Manager for people who must sign. You’ll
            enter names and email addresses when you use the template.
          </p>
          {roles.map((role, index) => (
            <div
              className="space-y-3 rounded-xl border border-(--border) bg-(--paper) p-3"
              key={role.id}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-(--accent-ink)">
                  Recipient {index + 1}
                </span>
                <span className="text-(--secondary)">
                  {
                    workingFields.filter(
                      (f) => f.signerId === role.id && !f.prefillKey,
                    ).length
                  }{" "}
                  assigned fields
                </span>
              </div>
              <div className="flex items-center gap-2">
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
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-semibold">
                  Role type
                  <select
                    className="field-input"
                    aria-label={"Role type " + (index + 1)}
                    value={role.kind ?? "signer"}
                    disabled={!!removing}
                    onChange={(e) =>
                      changeRoleKind(
                        role.id,
                        e.target.value === "approver" ? "approver" : "signer",
                      )
                    }
                  >
                    <option value="signer">Signer</option>
                    <option
                      value="approver"
                      disabled={
                        role.kind !== "approver" &&
                        (!roles.some(
                          (r) => r.id !== role.id && r.kind !== "approver",
                        ) ||
                          workingFields.some(
                            (f) => f.signerId === role.id && !f.prefillKey,
                          ))
                      }
                    >
                      Approver
                    </option>
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-semibold">
                  Signing order
                  <select
                    className="field-input"
                    aria-label={"Signing order " + (index + 1)}
                    disabled={index === 0 || !!removing}
                    value={
                      index > 0 &&
                      sequence(roles)[index]?.step ===
                        sequence(roles)[index - 1]?.step
                        ? "together"
                        : "after"
                    }
                    onChange={(e) =>
                      changeRoleTiming(index, e.target.value === "together")
                    }
                  >
                    <option value="after">
                      {index === 0 ? "First recipient" : "After previous step"}
                    </option>
                    {index > 0 && (
                      <option value="together">With previous recipient</option>
                    )}
                  </select>
                </label>
              </div>
              {role.kind === "approver" && (
                <p className="text-xs text-(--secondary)">
                  Approves the document without filling fields.
                </p>
              )}
              {role.kind !== "approver" &&
                workingFields.some(
                  (f) => f.signerId === role.id && !f.prefillKey,
                ) && (
                  <p className="text-xs text-(--secondary)">
                    Reassign this role’s fields before changing it to an
                    approver.
                  </p>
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
