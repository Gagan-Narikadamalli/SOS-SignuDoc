"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { getSignerPalette } from "@/components/envelopes/signer-palette";
import { ShellButton } from "@/components/shared/form-shell";
import { PageHeader } from "@/components/shared/page-header";
import { StatusPanel } from "@/components/shared/status-panel";
import {
  describeEmailProblem,
  describeNameProblem,
} from "@/lib/recipient-validation";
import {
  duplicateSignerEmailMessage,
  signerIdentityKey,
} from "@/lib/schemas/signer";
import type { PersonalTemplateData } from "@/lib/templates";

import {
  PdfPageCanvas,
  type PdfDocumentProxy,
} from "@/components/envelopes/pdf-page-canvas";
import { PageRail, type Paper } from "@/components/envelopes/page-rail";
import { SenderFieldList } from "@/components/envelopes/sender-field-list";
import { DocumentAssistant } from "@/components/envelopes/document-assistant";
import { BoxText, initialStyle } from "@/components/envelopes/field-appearance";
import { PreviewLayer } from "@/components/envelopes/preview-layer";
import { senderVariables, senderVariableKey } from "@/lib/sender-variables";
import { numberedFields } from "@/lib/field-design";
import type { FieldPlacement } from "@/lib/schemas/field";
import { fitPrefill } from "@/lib/prefill-size";
import { documentFontCss } from "@/lib/document-fonts";

type UseTemplateShellProps = {
  /** Shown in place of the form when the template cannot be used. */
  errorMessage?: string;
  template?: PersonalTemplateData;
};

type Person = {
  email: string;
  name: string;
};

type PersonErrors = {
  email?: string;
  name?: string;
};

const genericError = "Something went wrong. Please try again.";

function findErrors(
  people: readonly Person[],
  roles: readonly { name: string; step?: number }[],
): PersonErrors[] {
  // The roles' steps of the signing order. A template saved before steps
  // existed has none, and its people sign one after the other.
  const steps = roles.every((role) => role.step !== undefined)
    ? roles.map((role) => role.step)
    : people.map((_, index) => index + 1);

  // Two people may share an address when their names differ.
  const personCounts = new Map<string, number>();

  for (const person of people) {
    if (person.email.trim()) {
      const key = signerIdentityKey(person);

      personCounts.set(key, (personCounts.get(key) ?? 0) + 1);
    }
  }

  return people.map((person, index) => {
    const errors: PersonErrors = {};
    const email = person.email.trim().toLowerCase();
    // People who share an address sign one after the other, so each gets
    // their own email in turn: never in the same step.
    const sameStepIndex = people.findIndex(
      (other, otherIndex) =>
        otherIndex < index &&
        steps[otherIndex] === steps[index] &&
        other.email.trim().toLowerCase() === email,
    );

    const nameProblem = describeNameProblem(person.name);
    const emailProblem = describeEmailProblem(person.email);

    if (nameProblem) {
      errors.name = nameProblem;
    }

    if (emailProblem) {
      errors.email = emailProblem;
    } else if ((personCounts.get(signerIdentityKey(person)) ?? 0) > 1) {
      errors.email = duplicateSignerEmailMessage;
    } else if (email.length > 0 && sameStepIndex >= 0) {
      errors.email = `${roles[sameStepIndex]?.name ?? "Another signer"} has this address too and signs at the same time. People who share an address sign one after the other, so use a different address here.`;
    }

    return errors;
  });
}

/** Names a person for each role of a template and starts a draft from it. */
export function UseTemplateShell({
  errorMessage,
  template,
}: UseTemplateShellProps) {
  const [title, setTitle] = useState(template?.name ?? "");
  const [people, setPeople] = useState<Person[]>(() =>
    (template?.roles ?? []).map(() => ({ email: "", name: "" })),
  );
  const [showErrors, setShowErrors] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [pdf, setPdf] = useState<PdfDocumentProxy | null>(null);
  const [pages, setPages] = useState<Paper[]>([]);
  const [active, setActive] = useState(1);
  const [selected, setSelected] = useState<string>();
  const [final, setFinal] = useState(false);
  const [valueHistory, setValueHistory] = useState(() => ({
    values: new Map<string, string>(),
    past: [] as Map<string, string>[],
    future: [] as Map<string, string>[],
  }));
  const { values } = valueHistory;
  function commitValues(
    update: (previous: Map<string, string>) => Map<string, string>,
  ) {
    setValueHistory((previous) => ({
      values: update(previous.values),
      past: [...previous.past.slice(-49), previous.values],
      future: [],
    }));
  }
  function changeHistory(undo: boolean) {
    setFinal(false);
    setValueHistory((previous) => {
      const target = undo ? previous.past.at(-1) : previous.future[0];
      if (!target) return previous;
      return {
        values: target,
        past: undo
          ? previous.past.slice(0, -1)
          : [...previous.past, previous.values],
        future: undo
          ? [previous.values, ...previous.future]
          : previous.future.slice(1),
      };
    });
  }
  const [zoom, setZoom] = useState(100);
  const viewport = useRef<HTMLDivElement>(null);
  const formLeft = useRef<HTMLDivElement>(null);
  const [loadProblem, setLoadProblem] = useState(false);
  useEffect(() => {
    if (!pdf || !template) return;
    let stopped = false;
    async function read(doc: PdfDocumentProxy, model: PersonalTemplateData) {
      const list: Paper[] = [];
      const fonts = new Set(
        model.fields.flatMap((f) =>
          f.prefillKey && f.textStyle
            ? [
                (f.textStyle.italic ? "italic " : "") +
                  (f.textStyle.bold ? "700 " : "400 ") +
                  "16px " +
                  documentFontCss(f.textStyle.font),
              ]
            : [],
        ),
      );
      const loading = Promise.allSettled(
        [...fonts].map((f) => document.fonts.load(f)),
      );
      for (let i = 1; i <= doc.numPages; i++) {
        if (stopped) return;
        const pg = await doc.getPage(i);
        const size = pg.getViewport({ scale: 1 });
        list.push({
          pageNumber: i,
          widthPt: size.width,
          heightPt: size.height,
        });
      }
      await loading;
      if (!stopped) setPages(list);
    }
    void read(pdf, template).catch(() => {
      if (!stopped) setLoadProblem(true);
    });
    return () => {
      stopped = true;
    };
  }, [pdf, template]);

  if (!template) {
    return (
      <div className="space-y-5">
        <PageHeader title="Use a template" />
        <StatusPanel
          action={{ href: "/templates", label: "Back to templates" }}
          description={
            errorMessage ??
            "We couldn't load this template. Try again in a moment."
          }
          title="This template can't be used"
          tone="error"
        />
      </div>
    );
  }

  const papers = pages.length
    ? pages
    : Array.from({ length: template.pageCount }, (_, i) => ({
        pageNumber: i + 1,
        widthPt: 612,
        heightPt: 792,
      }));
  const page = papers[active - 1]!;
  const original = template.fields.map((f, i) => ({
    ...f,
    id: "template-" + i,
  }));
  const fields = original.map((f) => {
    const value = f.prefillKey
      ? values.get(senderVariableKey(f.prefillKey))
      : undefined;
    return value === undefined
      ? f
      : fitPrefill(
          { ...f, prefillValue: value },
          original,
          papers[f.page - 1] ?? page,
        );
  });
  const variables = senderVariables(fields);
  const pageFields = fields.filter((f) => f.page === active);
  const signerFields = numberedFields(fields.filter((f) => !f.prefillKey));
  const selectedField = fields.find((f) => f.id === selected);
  function go(n: number) {
    setActive(n);
    setSelected(undefined);
    viewport.current?.scrollTo({ top: 0, left: 0 });
  }
  function jump(f: FieldPlacement) {
    setActive(f.page);
    setSelected(f.id);
    setFinal(false);
    requestAnimationFrame(() => {
      const panel = viewport.current;
      const target = panel?.querySelector<HTMLElement>(
        '[data-box="' + f.id + '"]',
      );
      if (!target || !panel) return;
      const r = target.getBoundingClientRect(),
        p = panel.getBoundingClientRect();
      panel.scrollBy({
        top: r.top - p.top - panel.clientHeight * 0.4,
        left: r.left - p.left - panel.clientWidth * 0.35,
      });
    });
  }
  function edit(f: FieldPlacement) {
    jump(f);
    const input = Array.from(
      formLeft.current?.querySelectorAll("textarea") ?? [],
    ).find((el) => el.dataset.senderKey === senderVariableKey(f.prefillKey!));
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ block: "nearest" });
  }

  const errors = findErrors(people, template.roles);
  const titleError =
    title.trim().length === 0 ? "Give the envelope a title" : undefined;
  const canSubmit =
    !titleError && errors.every((error) => !error.name && !error.email);

  function updatePerson(index: number, patch: Partial<Person>) {
    setSubmitError(null);
    setPeople((current) =>
      current.map((person, personIndex) =>
        personIndex === index ? { ...person, ...patch } : person,
      ),
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setShowErrors(true);

    if (!canSubmit) formLeft.current?.scrollTo({ top: 0 });
    if (!template || !canSubmit || isSubmitting) {
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const response = await fetch(`/api/templates/${template.id}/use`, {
        body: JSON.stringify({
          signers: people,
          title,
          personalization: {
            revision: template.revision,
            values: variables
              .filter((v) => values.has(v.key))
              .map((v) => ({ name: v.name, value: v.value })),
            sizes: fields.flatMap((f, index) =>
              f !== original[index] &&
              (f.width !== original[index]!.width ||
                f.height !== original[index]!.height)
                ? [{ index, width: f.width, height: f.height }]
                : [],
            ),
          },
        }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        redirectPath?: string;
      } | null;

      if (!response.ok || !payload?.redirectPath) {
        setSubmitError(payload?.error ?? genericError);
        setIsSubmitting(false);
        return;
      }

      // The button stays busy until the next page takes over.
      window.location.assign(payload.redirectPath);
    } catch {
      setSubmitError(genericError);
      setIsSubmitting(false);
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="section-eyebrow">
            Prepare document · {template.pageCountLabel} ·{" "}
            {template.fieldCountLabel}
          </p>
          <h1 className="mt-1 truncate text-xl font-extrabold">
            {template.name}
          </h1>
          <p className="mt-1 text-xs text-(--secondary)">
            Personalize a separate document, add recipients, then review and
            send.
          </p>
        </div>
        <div className="flex gap-2">
          <ShellButton
            disabled={isSubmitting}
            href="/templates"
            variant="secondary"
          >
            Cancel
          </ShellButton>
          <ShellButton loading={isSubmitting} type="submit">
            {isSubmitting ? "Creating..." : "Create draft"}
          </ShellButton>
        </div>
      </div>
      {submitError && (
        <p className="notice notice-danger" role="alert">
          {submitError}
        </p>
      )}
      <div className="grid min-w-0 gap-3 lg:h-[calc(100dvh-10.5rem)] lg:min-h-[480px] lg:grid-cols-[290px_minmax(0,1fr)_166px]">
        <div
          ref={formLeft}
          className="panel min-h-0 min-w-0 space-y-4 overflow-auto p-4"
        >
          <label className="grid max-w-xl gap-1.5">
            <span className="text-[0.8125rem] font-semibold text-(--secondary)">
              Document copy name
            </span>
            <input
              aria-label="Envelope title / document copy name"
              aria-invalid={showErrors && titleError ? true : undefined}
              className="field-input"
              disabled={isSubmitting}
              maxLength={160}
              onChange={(event) => {
                setSubmitError(null);
                setTitle(event.target.value);
              }}
              type="text"
              value={title}
            />
            {showErrors && titleError ? (
              <span
                className="text-xs font-semibold text-(--danger)"
                role="alert"
              >
                {titleError}
              </span>
            ) : null}
          </label>

          <div className="rounded-lg bg-(--page) px-3 py-2 text-xs">
            <strong>Prepare as sender</strong>
            <p className="mt-1 text-(--secondary)">
              Manager / employer values are editable only by you. Recipient
              fields are completed during signing.
            </p>
          </div>
          <div className="flex flex-wrap gap-1 border-b border-slate-200 pb-2">
            <button
              type="button"
              className="btn-quiet text-xs"
              disabled={!valueHistory.past.length || isSubmitting}
              onClick={() => changeHistory(true)}
            >
              Undo
            </button>
            <button
              type="button"
              className="btn-quiet text-xs"
              disabled={!valueHistory.future.length || isSubmitting}
              onClick={() => changeHistory(false)}
            >
              Redo
            </button>
          </div>
          <SenderFieldList
            fields={fields}
            disabled={isSubmitting}
            onJump={jump}
            activeKey={
              selectedField?.prefillKey
                ? senderVariableKey(selectedField.prefillKey)
                : undefined
            }
            recipientName={
              people.length === 1 ? people[0]?.name.trim() : undefined
            }
            onValue={(key, value) => {
              setFinal(false);
              commitValues((prev) => new Map(prev).set(key, value));
            }}
          />
          {values.size > 0 && (
            <button
              type="button"
              className="btn-quiet w-full text-xs"
              onClick={() => commitValues(() => new Map())}
            >
              Restore template values
            </button>
          )}
          <div className="space-y-3">
            <div className="space-y-1">
              <h2 className="text-lg font-extrabold text-(--fg)">Recipients</h2>
              <p className="text-sm leading-6 text-(--secondary)">
                They receive the document in this order. The fields are already
                placed for each of them.
              </p>
            </div>

            <ol className="space-y-3">
              {template.roles.map((role, index) => {
                const palette = getSignerPalette(index);
                const person = people[index] ?? { email: "", name: "" };
                const nameError = showErrors ? errors[index]?.name : undefined;
                const emailError = showErrors
                  ? errors[index]?.email
                  : undefined;

                return (
                  <li className="well p-3" key={role.id}>
                    <span
                      className="pill"
                      style={{
                        backgroundColor: palette.tint,
                        color: palette.color,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="size-2 rounded-full"
                        style={{ backgroundColor: palette.color }}
                      />
                      {role.step ?? index + 1}. {role.name}
                    </span>
                    {index > 0 &&
                    role.step !== undefined &&
                    template.roles[index - 1]?.step === role.step ? (
                      <p className="mt-2 text-[0.8125rem] leading-5 text-(--secondary)">
                        Signs at the same time as{" "}
                        {template.roles[index - 1]?.name}.
                      </p>
                    ) : null}
                    {role.kind === "approver" ? (
                      <p className="mt-2 text-[0.8125rem] leading-5 text-(--secondary)">
                        Approves or rejects the document, with no fields.
                      </p>
                    ) : null}

                    <div className="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-1">
                      <label className="grid auto-rows-min gap-1.5">
                        <span className="text-[0.8125rem] font-semibold text-(--secondary)">
                          Name
                        </span>
                        <input
                          aria-invalid={nameError ? true : undefined}
                          aria-label={`${role.name} name`}
                          className="field-input"
                          disabled={isSubmitting}
                          maxLength={120}
                          onChange={(event) =>
                            updatePerson(index, { name: event.target.value })
                          }
                          placeholder="Jane Smith"
                          type="text"
                          value={person.name}
                        />
                        {nameError ? (
                          <span
                            className="text-xs font-semibold text-(--danger)"
                            role="alert"
                          >
                            {nameError}
                          </span>
                        ) : null}
                      </label>

                      <label className="grid auto-rows-min gap-1.5">
                        <span className="text-[0.8125rem] font-semibold text-(--secondary)">
                          Email
                        </span>
                        <input
                          aria-invalid={emailError ? true : undefined}
                          aria-label={`${role.name} email`}
                          className="field-input"
                          disabled={isSubmitting}
                          maxLength={320}
                          onChange={(event) =>
                            updatePerson(index, { email: event.target.value })
                          }
                          placeholder="jane@company.com"
                          type="email"
                          value={person.email}
                        />
                        {emailError ? (
                          <span
                            className="text-xs font-semibold text-(--danger)"
                            role="alert"
                          >
                            {emailError}
                          </span>
                        ) : null}
                      </label>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          {signerFields.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm font-bold">
                Signer fields ({signerFields.length})
              </summary>
              <p className="my-2 text-xs text-(--secondary)">
                Recipients complete these fields when they sign.
              </p>
              {signerFields.map(({ field, name }) => (
                <button
                  type="button"
                  key={field.id}
                  className="flex w-full cursor-pointer justify-between gap-2 rounded-lg p-2 text-left text-xs hover:bg-slate-100"
                  onClick={() => jump(field)}
                >
                  <span>
                    {field.label || name} ·{" "}
                    {template.roles.find((r) => r.id === field.signerId)?.name}
                  </span>
                  <span>P. {field.page}</span>
                </button>
              ))}
            </details>
          )}
          <p className="text-xs leading-5 text-(--secondary)">
            Create draft saves a separate copy. You can still review it before
            sending.
          </p>
        </div>
        <section className="flex min-h-0 min-w-0 flex-col rounded-2xl bg-slate-200/60 p-2">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1 rounded-xl bg-white p-2 text-xs font-semibold">
            <div className="flex items-center">
              <button
                type="button"
                className="btn-quiet"
                aria-label="Previous page"
                disabled={active === 1}
                onClick={() => go(active - 1)}
              >
                ‹
              </button>{" "}
              {active} / {papers.length}{" "}
              <button
                className="btn-quiet"
                type="button"
                aria-label="Next page"
                disabled={active === papers.length}
                onClick={() => go(active + 1)}
              >
                ›
              </button>
            </div>
            <div className="flex items-center">
              <button
                type="button"
                className="btn-quiet"
                aria-label="Zoom out"
                disabled={zoom <= 75}
                onClick={() => setZoom(zoom - 25)}
              >
                −
              </button>
              <button
                className="cursor-pointer"
                type="button"
                onClick={() => setZoom(100)}
              >
                {zoom}%
              </button>
              <button
                type="button"
                className="btn-quiet"
                aria-label="Zoom in"
                disabled={zoom >= 225}
                onClick={() => setZoom(zoom + 25)}
              >
                +
              </button>
            </div>
            <button
              className="btn-quiet text-xs"
              type="button"
              onClick={() => setFinal(!final)}
            >
              {final ? "Show fields" : "Final preview"}
            </button>
          </div>
          {loadProblem && (
            <p role="alert">
              Could not load page sizes. Check the layout in the draft.
            </p>
          )}
          <div
            ref={viewport}
            className="max-h-[70dvh] min-h-0 overflow-auto lg:max-h-none lg:flex-1"
          >
            <div
              data-field-viewport
              className="relative mx-auto overflow-hidden bg-white shadow-sm"
              style={{
                width: zoom + "%",
                aspectRatio: page.widthPt + "/" + page.heightPt,
                containerType: "inline-size",
              }}
            >
              <PdfPageCanvas
                documentUrl={"/api/templates/" + template.id}
                pageNumber={active}
                onDocument={setPdf}
              />
              {final ? (
                <PreviewLayer
                  fields={pageFields}
                  page={page}
                  showGuides={false}
                />
              ) : (
                pageFields.map((f) => {
                  const label = f.prefillKey || f.label || f.type;
                  return (
                    <button
                      key={f.id}
                      data-box={f.id}
                      type="button"
                      className={
                        "absolute flex items-center overflow-hidden text-left outline-1 " +
                        (f.prefillKey
                          ? "cursor-pointer bg-white/90 outline-sky-600"
                          : "bg-amber-100/70 outline-amber-600") +
                        (selected === f.id
                          ? " ring-2 ring-sky-500 ring-offset-1"
                          : "")
                      }
                      aria-label={
                        f.prefillKey ? "Edit " + label : "Signer field " + label
                      }
                      onClick={() => (f.prefillKey ? edit(f) : jump(f))}
                      style={{
                        left: f.x * 100 + "%",
                        top: f.y * 100 + "%",
                        width: f.width * 100 + "%",
                        height: f.height * 100 + "%",
                      }}
                    >
                      <BoxText
                        style={f.textStyle ?? initialStyle(f.type)}
                        text={f.prefillValue || label}
                        pageWidth={page.widthPt}
                      />
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </section>
        <aside className="panel flex min-h-0 min-w-0 flex-col p-3">
          <PageRail
            pdf={pdf}
            pages={papers}
            active={active}
            fields={fields}
            go={go}
          />
        </aside>
      </div>
      <DocumentAssistant
        fields={fields}
        scope={{ kind: "template", id: template.id }}
        revision={template.revision}
        disabled={isSubmitting}
        onApply={(changes) => {
          commitValues((previous) => {
            const updated = new Map(previous);
            for (const change of changes) updated.set(change.key, change.value);
            return updated;
          });
          setFinal(false);
          const first = fields.find(
            (field) =>
              field.prefillKey &&
              senderVariableKey(field.prefillKey) === changes[0]?.key,
          );
          if (first) jump(first);
        }}
      />
    </form>
  );
}
