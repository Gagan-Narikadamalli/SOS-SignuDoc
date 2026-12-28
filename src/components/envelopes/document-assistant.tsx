"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bot,
  ChevronDown,
  Paperclip,
  Send,
  Square,
  X,
  Check,
  FileText,
} from "lucide-react";
import {
  loadPdfJsModule,
  PDF_JS_STANDARD_FONT_DATA_URL,
} from "@/lib/pdfjs-client";
import {
  automationVariables,
  explicitFieldProposal,
  fieldUpdateMessage,
  namedFieldProposal,
  proposalIsCurrent,
  type AssistantChange,
  type AssistantProposal,
} from "@/lib/document-assistant";
import { resumeFieldProposal } from "@/lib/resume-extraction";
import type { SenderVariableField } from "@/lib/sender-variables";

type Message = { role: "user" | "assistant"; content: string };
type Reference = { name: string; text: string };

async function readReferencePdf(file: File): Promise<Reference> {
  if (!/\.pdf$/i.test(file.name) || file.size > 20 * 1024 * 1024)
    throw Error("Choose a PDF up to 20 MB.");
  const pdfjs = await loadPdfJsModule();
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    standardFontDataUrl: PDF_JS_STANDARD_FONT_DATA_URL,
    isEvalSupported: false,
  });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 25)
      throw Error("Use a resume or reference PDF with 25 pages or fewer.");
    const pages: string[] = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      try {
        const content = await page.getTextContent();
        pages.push(
          content.items
            .map((item: { str?: string; hasEOL?: boolean }) =>
              "str" in item
                ? (item.str ?? "") + (item.hasEOL ? "\n" : " ")
                : "",
            )
            .join(""),
        );
      } finally {
        page.cleanup();
      }
    }
    const text = pages.join("\n\n").trim();
    if (!text)
      throw Error(
        "This PDF has no selectable text. Provide a text-based PDF or type the details in chat.",
      );
    if (text.length > 60000)
      throw Error(
        "This PDF contains too much text. Upload a shorter reference or paste the necessary details.",
      );
    return { name: file.name, text };
  } finally {
    await task.destroy();
  }
}

/** Read text-only DOCX without extracting other embedded files. Stream with a
 * fixed output bound so a highly compressed archive cannot exhaust memory. */
async function readReferenceDocx(file: File): Promise<Reference> {
  if (file.size > 5 * 1024 * 1024)
    throw Error("Choose a Word document up to 5 MB.");
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const item = zip.file("word/document.xml");
  if (!item) throw Error("This Word document could not be read.");
  // JSZip's browser stream helper is implemented but omitted from the
  // package's JSZipObject TypeScript declaration.
  type ByteStream = {
    on(event: "data", callback: (chunk: Uint8Array) => void): ByteStream;
    on(event: "error", callback: (error: Error) => void): ByteStream;
    on(event: "end", callback: () => void): ByteStream;
    resume(): ByteStream;
    pause(): ByteStream;
  };
  const stream = (
    item as unknown as { internalStream(type: "uint8array"): ByteStream }
  ).internalStream("uint8array");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  await new Promise<void>((resolve, reject) => {
    stream
      .on("data", (chunk) => {
        bytes += chunk.length;
        if (bytes > 1024 * 1024) {
          stream.pause();
          reject(
            Error("This Word document is too large. Use a shorter reference."),
          );
          return;
        }
        chunks.push(chunk);
      })
      .on("error", reject)
      .on("end", resolve)
      .resume();
  });
  const xml = new TextDecoder().decode(
    new Uint8Array(
      await new Blob(chunks.map((c) => new Uint8Array(c))).arrayBuffer(),
    ),
  );
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length)
    throw Error("This Word document could not be read.");
  const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const text = Array.from(doc.getElementsByTagNameNS(ns, "p"))
    .map((p) =>
      Array.from(p.getElementsByTagNameNS(ns, "t"))
        .map((t) => t.textContent ?? "")
        .join(""),
    )
    .join("\n")
    .trim();
  if (!text || text.length > 60000)
    throw Error("Use a shorter Word document with selectable text.");
  return { name: file.name, text };
}

export function DocumentAssistant({
  fields,
  scope,
  revision,
  disabled,
  onApply,
  open,
  onOpenChange: setOpen,
  docked = true,
}: {
  fields: readonly SenderVariableField[];
  scope: { kind: "template" | "draft"; id: string };
  revision?: number;
  disabled?: boolean;
  onApply: (changes: readonly AssistantChange[]) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  docked?: boolean;
}) {
  const variables = automationVariables(fields);
  const [mode, setMode] = useState<"fields" | "chat">("fields");
  const [entries, setEntries] = useState<Map<string, string>>(() => new Map());
  const [message, setMessage] = useState("");
  const fieldInputs = useRef(new Map<string, HTMLTextAreaElement>());
  const [history, setHistory] = useState<Message[]>([]);
  const [proposal, setProposal] = useState<AssistantProposal | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reference, setReference] = useState<Reference | null>(null);
  const [shareReference, setShareReference] = useState(false);
  const latestFields = useRef(fields);
  useEffect(() => {
    latestFields.current = fields;
  }, [fields]);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState("");
  const requestRef = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const messages = useRef<HTMLDivElement>(null);

  useEffect(() => () => requestRef.current?.abort(), []);
  useEffect(() => {
    if (open)
      messages.current?.scrollTo({ top: messages.current.scrollHeight });
  }, [open, history, proposal, busy, problem]);

  const filledEntries = variables
    .map((v) => [v.key, entries.get(v.key) ?? ""] as const)
    .filter(([, value]) => value.trim());

  function applyDirect(result: AssistantProposal, prompt: string) {
    if (result.changes.length) onApply(result.changes);
    setEntries(new Map());
    setMessage("");
    setProposal(null);
    setSelected(new Set());
    setProblem("");
    setHistory((previous) => [
      ...previous.slice(-18),
      { role: "user", content: prompt },
      {
        role: "assistant",
        content: fieldUpdateMessage(result.changes),
      },
    ]);
  }

  function sendFields() {
    if (disabled || busy || reading || !filledEntries.length) return;
    try {
      const result = namedFieldProposal(filledEntries, variables);
      applyDirect(
        result,
        variables
          .filter((v) => entries.get(v.key)?.trim())
          .map((v) => v.name + ": " + entries.get(v.key)!.trim())
          .join("\n"),
      );
    } catch {
      setProblem("Check the field values and try again.");
    }
  }

  async function send(
    text: string,
    attachment = shareReference ? reference : null,
    displayText = text,
  ) {
    const prompt = text.trim();
    if (!prompt || requestRef.current || disabled || !variables.length) return;
    // Exact assignments are handled in this editor, without an AI or network request.
    const direct = explicitFieldProposal(prompt, variables);
    if (direct) {
      applyDirect(direct, prompt);
      return;
    }
    const controller = new AbortController();
    requestRef.current = controller;
    setBusy(true);
    setMessage("");
    setProblem("");
    setProposal(null);
    setSelected(new Set());
    const prior = history
      .slice(-10)
      .filter((item) => item.content.length <= 8000);
    setHistory((previous) => [
      ...previous.slice(-19),
      { role: "user", content: displayText.trim() },
    ]);
    try {
      const response = await fetch("/api/document-assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          scope,
          revision,
          values: variables.map(({ key, value }) => ({ key, value })),
          history: prior,
          prompt,
          referenceText: attachment?.text,
        }),
      });
      const data = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok || !data?.message || !Array.isArray(data.changes))
        throw Error(data?.error ?? "The assistant did not respond. Try again.");
      setHistory((previous) => [
        ...previous.slice(-19),
        { role: "assistant", content: data.message },
      ]);
      setProposal(data);
      setSelected(
        new Set(data.changes.map((change: AssistantChange) => change.key)),
      );
    } catch (error) {
      if (!controller.signal.aborted) {
        setProblem(
          error instanceof Error
            ? error.message
            : "Unable to reach the assistant.",
        );
        setMessage(displayText === text ? prompt : "");
      }
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setBusy(false);
      }
    }
  }

  async function attach(file: File) {
    setReading(true);
    setProblem("");
    try {
      const next = /\.docx$/i.test(file.name)
        ? await readReferenceDocx(file)
        : await readReferencePdf(file);
      setReference(next);
      setShareReference(false);
      setMode("fields");
      const result = resumeFieldProposal(
        next.text,
        automationVariables(latestFields.current),
      );
      applyDirect(result.proposal, "Attached: " + next.name);
      if (result.missing.length) {
        const remaining = result.missing.slice(0, 5).join(", ");
        setHistory((previous) => [
          ...previous.slice(-19),
          {
            role: "assistant",
            content:
              "Please enter: " +
              remaining +
              (result.missing.length > 5
                ? " and " + (result.missing.length - 5) + " more."
                : "."),
          },
        ]);
      }
    } catch (error) {
      setProblem(
        error instanceof Error
          ? error.message
          : "Could not read this reference.",
      );
    } finally {
      setReading(false);
    }
  }

  function apply() {
    const changes =
      proposal?.changes.filter((change) => selected.has(change.key)) ?? [];
    if (!changes.length || disabled || busy) return;
    if (!proposalIsCurrent(changes, fields)) {
      setProblem("Fields have changed. Request a new suggestion.");
      return;
    }
    onApply(changes);
    setHistory((prior) => [
      ...prior.slice(-19),
      {
        role: "assistant",
        content: fieldUpdateMessage(changes),
      },
    ]);
    setProposal(null);
    setSelected(new Set());
    setProblem("");
  }

  return (
    <div
      className={
        "fixed right-3 bottom-4 z-40 sm:right-6 sm:bottom-6" +
        (docked
          ? " lg:static lg:z-auto lg:min-w-0 lg:w-full" +
            (open ? " lg:flex lg:min-h-0 lg:flex-1" : " lg:shrink-0")
          : "")
      }
    >
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={
            "flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-(--accent) px-5 py-3 text-sm font-bold text-white shadow-lg transition hover:brightness-110" +
            (docked
              ? " lg:w-full lg:rounded-lg lg:px-2 lg:py-2 lg:text-xs lg:shadow-none"
              : "")
          }
          aria-label="Open document assistant"
        >
          <Bot className="size-5 shrink-0" />
          <span className={docked ? "lg:hidden" : undefined}>
            Document assistant
          </span>
          {docked && <span className="hidden lg:inline">Assistant</span>}
        </button>
      ) : (
        <section
          aria-label="Document assistant"
          className={
            "flex max-h-[min(76dvh,680px)] w-[min(390px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-xl border border-(--border-strong) bg-white text-(--fg) shadow-lg" +
            (docked
              ? " lg:min-h-0 lg:h-full lg:max-h-full lg:w-full lg:shadow-none"
              : "")
          }
        >
          <header className="flex items-center gap-3 border-b border-(--border-strong) bg-white px-3 py-2.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-(--accent-softer) text-(--accent-ink)">
              <Bot className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-extrabold">Document assistant</h2>
              <p className="text-xs text-(--secondary)">
                {variables.length} saved{" "}
                {variables.length === 1 ? "field" : "fields"}
              </p>
            </div>
            <button
              aria-label="Minimize assistant"
              title="Minimize"
              type="button"
              onClick={() => setOpen(false)}
              className="btn-quiet"
            >
              <ChevronDown className="size-5" />
            </button>
          </header>
          <div
            ref={messages}
            className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3"
            aria-live="polite"
          >
            {!variables.length ? (
              <div className="rounded-xl bg-(--page) p-3 text-sm leading-5">
                Add a sender prefill and save its field name to get started.
              </div>
            ) : !history.length ? (
              <p className="text-sm text-(--secondary)">
                What would you like to update?
              </p>
            ) : null}
            {!!variables.length && (
              <details
                className="rounded-xl border border-(--border-strong) p-3"
                open={history.length === 0 ? true : undefined}
              >
                <summary className="cursor-pointer text-xs font-bold">
                  Current values
                </summary>
                <ul className="mt-2 max-h-52 divide-y divide-slate-100 overflow-y-auto">
                  {variables.map((v) => (
                    <li key={v.key} className="py-2 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setMode("fields");
                          requestAnimationFrame(() =>
                            fieldInputs.current.get(v.key)?.focus(),
                          );
                        }}
                        className="w-full cursor-pointer text-left"
                        disabled={busy || disabled}
                      >
                        <span className="font-bold text-(--accent-ink)">
                          {v.name}
                        </span>
                        <span className="ml-1 text-(--secondary)">
                          {v.count > 1 ? "· " + v.count + " linked" : ""}
                        </span>
                        <span className="mt-1 block max-h-14 overflow-hidden whitespace-pre-wrap break-words text-(--secondary)">
                          {v.value || "Not filled"}{" "}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {history.map((item, index) => (
              <div
                key={index}
                className={
                  "whitespace-pre-wrap break-words rounded-xl px-3 py-2.5 text-sm leading-5 " +
                  (item.role === "user"
                    ? "ml-8 bg-(--accent-softer)"
                    : "mr-4 bg-slate-100")
                }
              >
                {item.content}
              </div>
            ))}
            {busy && (
              <p
                className="text-xs font-semibold text-(--secondary)"
                role="status"
              >
                Working…
              </p>
            )}
            {!!proposal?.changes.length && (
              <section
                aria-label="Review proposed field changes"
                className="space-y-2 rounded-xl border border-(--border-strong) p-3"
              >
                <h3 className="text-sm font-bold">Review proposed changes</h3>
                {proposal.changes.map((change) => (
                  <label
                    key={change.key}
                    className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 p-2.5 text-xs"
                  >
                    <input
                      type="checkbox"
                      className="mt-1 accent-(--accent)"
                      checked={selected.has(change.key)}
                      onChange={(event) =>
                        setSelected((prior) => {
                          const next = new Set(prior);
                          if (event.target.checked) next.add(change.key);
                          else next.delete(change.key);
                          return next;
                        })
                      }
                    />
                    <span className="min-w-0 flex-1 space-y-1">
                      <strong className="block">{change.name}</strong>
                      <span className="block whitespace-pre-wrap break-words text-(--secondary)">
                        Current: {change.previous || "(blank)"}
                      </span>
                      <span className="block whitespace-pre-wrap break-words font-semibold text-emerald-800">
                        New: {change.value || "(blank)"}
                      </span>
                      <span className="block text-(--secondary)">
                        {change.reason}
                      </span>
                    </span>
                  </label>
                ))}
                <div className="flex flex-wrap gap-2">
                  <button
                    className="btn-quiet text-xs"
                    type="button"
                    onClick={() => {
                      setProposal(null);
                      setSelected(new Set());
                    }}
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    className="ml-auto flex cursor-pointer items-center gap-1 rounded-lg bg-(--accent) px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
                    disabled={!selected.size || !!disabled || busy}
                    onClick={apply}
                  >
                    <Check className="size-4" /> Apply {selected.size}{" "}
                    {selected.size === 1 ? "change" : "changes"}
                  </button>
                </div>
              </section>
            )}
            {problem && (
              <p
                className="notice notice-danger whitespace-pre-wrap text-xs"
                role="alert"
              >
                {problem}
              </p>
            )}
          </div>
          {!!variables.length && (
            <footer className="shrink-0 space-y-2 border-t border-(--border-strong) p-3">
              {disabled && (
                <p className="text-xs text-(--secondary)">Saving document…</p>
              )}
              {reference && (
                <div className="flex items-center gap-2 rounded-lg bg-(--page) p-2 text-xs">
                  <FileText className="size-4 shrink-0" />
                  <span
                    className="min-w-0 flex-1 truncate"
                    title={reference.name}
                  >
                    {reference.name}
                  </span>
                  <button
                    type="button"
                    aria-label="Remove reference"
                    disabled={busy || reading}
                    className="btn-quiet"
                    onClick={() => {
                      setReference(null);
                      setShareReference(false);
                    }}
                  >
                    <X className="size-4" />
                  </button>
                </div>
              )}
              {reference && mode === "chat" && (
                <label className="flex items-start gap-2 text-xs text-(--secondary)">
                  <input
                    type="checkbox"
                    checked={shareReference}
                    onChange={(e) => setShareReference(e.target.checked)}
                    disabled={busy || reading}
                  />
                  Include the uploaded text in the next AI request.
                </label>
              )}
              {!!variables.length && (
                <div
                  className="flex items-center gap-1 rounded-lg bg-(--page) p-1"
                  aria-label="Assistant input mode"
                >
                  <button
                    type="button"
                    aria-pressed={mode === "fields"}
                    disabled={busy || reading}
                    onClick={() => setMode("fields")}
                    className={
                      "flex-1 rounded-md px-2 py-1.5 text-xs font-semibold " +
                      (mode === "fields"
                        ? "bg-white text-(--accent-ink) shadow-sm"
                        : "text-(--secondary)")
                    }
                  >
                    Saved fields
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === "chat"}
                    disabled={busy || reading}
                    onClick={() => setMode("chat")}
                    className={
                      "flex-1 rounded-md px-2 py-1.5 text-xs font-semibold " +
                      (mode === "chat"
                        ? "bg-white text-(--accent-ink) shadow-sm"
                        : "text-(--secondary)")
                    }
                  >
                    Chat
                  </button>
                </div>
              )}
              {mode === "fields" ? (
                <div
                  className="max-h-[min(29dvh,224px)] space-y-1.5 overflow-y-auto rounded-xl border border-(--border-strong) p-2"
                  aria-label="Saved field values"
                >
                  {variables.map((v) => (
                    <label key={v.key} className="flex items-start gap-2">
                      <span className="w-[38%] shrink-0 break-words pt-2 text-sm font-semibold text-(--fg)">
                        {v.name}:
                      </span>
                      <textarea
                        ref={(node) => {
                          if (node) fieldInputs.current.set(v.key, node);
                          else fieldInputs.current.delete(v.key);
                        }}
                        aria-label={v.name}
                        rows={1}
                        maxLength={5000}
                        placeholder="Leave unchanged"
                        className="field-input min-w-0 flex-1 resize-y text-sm"
                        value={entries.get(v.key) ?? ""}
                        onChange={(event) => {
                          const value = event.target.value;
                          setEntries((previous) =>
                            new Map(previous).set(v.key, value),
                          );
                        }}
                        disabled={disabled || busy || reading}
                        onKeyDown={(event) => {
                          if (
                            event.key === "Enter" &&
                            !event.shiftKey &&
                            !event.nativeEvent.isComposing
                          ) {
                            event.preventDefault();
                            sendFields();
                          }
                        }}
                      />
                    </label>
                  ))}
                </div>
              ) : (
                <textarea
                  rows={3}
                  maxLength={8000}
                  className="field-input w-full resize-none text-sm"
                  aria-label="Message document assistant"
                  placeholder="Enter a field name and value…"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  disabled={!variables.length || disabled || busy || reading}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      void send(message);
                    }
                  }}
                />
              )}
              <div className="flex items-center justify-between gap-2">
                <input
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="sr-only"
                  ref={fileInput}
                  aria-label="Attach resume or reference"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void attach(file);
                  }}
                />
                <button
                  type="button"
                  className="btn-quiet flex items-center gap-1 text-xs"
                  disabled={!variables.length || busy || reading || disabled}
                  onClick={() => fileInput.current?.click()}
                >
                  <Paperclip className="size-4" />
                  {reading ? "Reading…" : "Attach resume"}
                </button>
                {busy ? (
                  <button
                    type="button"
                    className="btn-quiet flex items-center gap-1 text-xs"
                    onClick={() => {
                      requestRef.current?.abort();
                      setProblem("Stopped. No fields were changed.");
                    }}
                  >
                    <Square className="size-3" /> Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    className="flex cursor-pointer items-center gap-1 rounded-lg bg-(--accent) px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
                    disabled={
                      (mode === "fields"
                        ? !filledEntries.length
                        : !message.trim()) ||
                      !variables.length ||
                      disabled ||
                      reading
                    }
                    onClick={() =>
                      mode === "fields" ? sendFields() : void send(message)
                    }
                  >
                    <Send className="size-4" /> Send
                  </button>
                )}
              </div>
              {mode === "fields" && (
                <p className="text-[11px] leading-4 text-(--secondary)">
                  Leave fields blank to keep their current values.
                </p>
              )}
            </footer>
          )}
        </section>
      )}
    </div>
  );
}
