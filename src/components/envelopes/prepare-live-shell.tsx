"use client";

import {
  numberedFields,
  renumberPrefills,
  nextPrefill,
} from "@/lib/field-design";
import {
  copyField,
  alignFields,
  operations,
  snapFieldToNearby,
} from "@/lib/field-operations";
import {
  applyNearbyStyle,
  automaticPrefill,
  nearbyText,
  matchStyle,
  type TextSample,
} from "@/lib/nearby-text";
import { FieldAppearance, initialStyle } from "./field-appearance";
import { PreviewLayer } from "./preview-layer";
import {
  senderVariables,
  senderVariableKey,
  setSenderVariableValue,
} from "@/lib/sender-variables";

import {
  CalendarIcon,
  CaseSensitiveIcon,
  CircleDotIcon,
  HashIcon,
  MessageCircleQuestionMarkIcon,
  SignatureIcon,
  SquareCheckIcon,
  SquareChevronDownIcon,
  TypeIcon,
  UserRoundIcon,
  type LucideIcon,
} from "lucide-react";
import {
  useEffect,
  useCallback,
  useId,
  useRef,
  useState,
  type Dispatch,
  type PointerEvent as ReactPointerEvent,
  type MutableRefObject,
  type RefObject,
  type MouseEvent,
  type SetStateAction,
} from "react";

import { type PrepareEnvelopeData } from "@/lib/envelopes";
import {
  describeChoiceFieldProblem,
  describeSelectionRule,
  findChoiceFieldProblem,
  isGroupedCheckbox,
  labelTextToShow,
  MAX_CHECKBOX_GROUP_BOXES,
  MAX_FIELD_OPTIONS,
  MAX_FIELD_OPTION_LENGTH,
  MAX_RADIO_GROUP_BUTTONS,
  optionsTextToShow,
  parseOptionLines,
  selectionBounds,
  selectionRuleNeedsAnswer,
  type SelectionRule,
} from "@/lib/field-choices";
import { getInitials } from "@/lib/initials";
import {
  releaseStaleFocusForCanvas,
  shouldDeleteSelectedFieldOnKeydown,
} from "@/lib/prepare-shortcuts";
import {
  type DateFormat,
  dateFormatLabels,
  dateFormats,
  formatSigningDate,
} from "@/lib/signing-date";
import { toWellFormedText } from "@/lib/whole-characters";
import { placeNoButton } from "@/lib/yes-no-question";
import {
  type FieldPlacement,
  type ReplaceFieldsResponse,
} from "@/lib/schemas/field";
import { CanvasShell } from "@/components/layout/canvas-shell";
import { Button } from "@/components/ui/button";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@/components/layout/nav-items";
import {
  beginDocumentPanGesture,
  clampDocumentZoomLevel,
  DEFAULT_DOCUMENT_ZOOM_LEVEL,
  DocumentZoomControls,
  endDocumentPanGesture,
  moveDocumentPanGesture,
  type DocumentPanGesture,
  DOCUMENT_ZOOM_STEP,
} from "@/components/shared/document-viewport";
import { getCachedDraftPdfBlob } from "@/lib/draft-pdf-cache";
import {
  moveFieldRect,
  placeFieldAtViewportPoint,
  resizeFieldRectFromHandle,
  type FieldResizeHandle,
} from "@/lib/utils/pdf-coords";
import { InteractivePlacedField } from "./interactive-placed-field";
import { PageRail } from "./page-rail";
import {
  FieldGuide,
  FieldGuideMarker,
  useGuidedFieldFocus,
  type GuideTarget,
} from "@/components/shared/field-guide";
import { pendingSenderFields, nextPendingField } from "@/lib/guided-fields";
import { SenderFieldList } from "./sender-field-list";
import { DocumentAssistant } from "./document-assistant";
import { isNamedSenderVariable } from "@/lib/document-assistant";
import { validationKinds } from "@/lib/text-rules";
import { fitPrefill } from "@/lib/prefill-size";
import { PdfPageCanvas, type PdfDocumentProxy } from "./pdf-page-canvas";
import { getSignerPalette } from "./signer-palette";
import { ENVELOPE_STEPS } from "@/lib/envelope-workflow";
import { StepIndicator } from "@/components/shared/step-indicator";

type PrepareFieldType = FieldPlacement["type"];

/**
 * What the sender can place: one of the field types, or a Yes/No question,
 * which places a ready-made group of two radio buttons.
 */
type FieldToolId = PrepareFieldType | "yes-no" | "sender-prefill";

type TemplateControls = {
  word?: boolean;
  textPages?: TextSample[][];
  preview?: boolean;
  save: (fields: FieldPlacement[], useAfter?: boolean) => Promise<void>;
  setup: (fields: FieldPlacement[]) => void;
};
type PrepareLiveShellProps = {
  template?: TemplateControls;
  envelopeId: string;
  initialState?: "error";
  record?: PrepareEnvelopeData;
};

type PrepareField = FieldPlacement & {
  pendingMatch?: "place" | "edit";
  id: string;
};

type LiveFieldSource = Array<{
  wordAnchor?: string;
  textStyle?: FieldPlacement["textStyle"];
  prefillKey?: string;
  prefillValue?: string;
  dateFormat?: DateFormat;
  groupId?: string;
  height: number;
  id: string;
  label?: string;
  options?: string[];
  page: number;
  required: boolean;
  selectionCount?: number;
  selectionRule?: SelectionRule;
  signerId: string;
  type: PrepareFieldType;
  width: number;
  x: number;
  y: number;
}>;

type PrepareShellSigner = {
  color: string;
  email: string;
  id: string;
  name: string;
  order: number;
  tint: string;
};

type FieldTool = {
  defaultHeight: number;
  defaultWidth: number;
  id: FieldToolId;
  label: string;
  minHeight: number;
  minWidth: number;
  placeholderLabel: string;
  type: PrepareFieldType;
};

type SignerCardProps = {
  fieldCount: number;
  hasSignatureField: boolean;
  isActive: boolean;
  onSelect: () => void;
  signer: PrepareShellSigner;
};

type FieldToolButtonProps = {
  isActive: boolean;
  onSelect: () => void;
  tool: FieldTool;
};

type FieldEditorProps = {
  nearby?: TextSample;
  readingStyles: boolean;
  fieldName: string;
  page: { widthPt: number; heightPt: number };
  onFormat: (
    patch: Pick<
      Partial<FieldPlacement>,
      "x" | "y" | "width" | "height" | "textStyle"
    >,
  ) => void;
  onValue: (value: string) => void;
  isTemplate: boolean;
  field: PrepareField;
  /**
   * How many radio buttons or checkboxes share this field's group, itself
   * included.
   */
  groupSize: number;
  onAddCheckbox: () => void;
  onAddRadioButton: () => void;
  onDelete: () => void;
  onSetDateFormat: (dateFormat: DateFormat) => void;
  onSetLabel: (label: string | undefined) => void;
  onSetPrefillKey: (name: string) => void;
  onConvertPrefill: (enabled: boolean) => void;
  variableNames: readonly string[];
  onSetOptions: (options: string[]) => void;
  onSetRequired: (required: boolean) => void;
  onSetSelection: (rule: SelectionRule, count: number) => void;
  onSignerChange: (signerId: string) => void;
  signers: readonly PrepareShellSigner[];
};

type SaveState = "error" | "saved" | "saving";
type PersistFieldsResult = {
  ok: boolean;
  redirectPath: string | null;
};
const fieldTools: readonly FieldTool[] = [
  {
    defaultHeight: 0.028,
    defaultWidth: 0.24,
    id: "sender-prefill",
    label: "Sender prefill",
    minHeight: 0.0045,
    minWidth: 0.006,
    placeholderLabel: "Sender prefill",
    type: "text",
  },
  {
    defaultHeight: 0.07,
    defaultWidth: 0.24,
    id: "signature",
    label: "Signature",
    minHeight: 0.0045,
    minWidth: 0.006,
    placeholderLabel: "Sign",
    type: "signature",
  },
  {
    defaultHeight: 0.055,
    defaultWidth: 0.14,
    id: "initials",
    label: "Initials",
    minHeight: 0.0045,
    minWidth: 0.006,
    placeholderLabel: "Initials",
    type: "initials",
  },
  {
    defaultHeight: 0.045,
    defaultWidth: 0.2,
    id: "date",
    label: "Date",
    minHeight: 0.0045,
    minWidth: 0.006,
    placeholderLabel: "Date",
    type: "date",
  },
  {
    defaultHeight: 0.045,
    defaultWidth: 0.2,
    id: "name",
    label: "Name",
    minHeight: 0.0045,
    minWidth: 0.006,
    placeholderLabel: "Name",
    type: "name",
  },
  {
    defaultHeight: 0.055,
    defaultWidth: 0.18,
    id: "text",
    label: "Text",
    minHeight: 0.0045,
    minWidth: 0.006,
    placeholderLabel: "Text",
    type: "text",
  },
  {
    defaultHeight: 0.023,
    defaultWidth: 0.03,
    id: "checkbox",
    label: "Checkbox",
    minHeight: 0.0045,
    minWidth: 0.006,
    placeholderLabel: "Checkbox",
    type: "checkbox",
  },
  {
    defaultHeight: 0.045,
    defaultWidth: 0.16,
    id: "number",
    label: "Number",
    minHeight: 0.0045,
    minWidth: 0.006,
    placeholderLabel: "Number",
    type: "number",
  },
  {
    defaultHeight: 0.045,
    defaultWidth: 0.22,
    id: "dropdown",
    label: "Dropdown",
    minHeight: 0.0045,
    minWidth: 0.006,
    placeholderLabel: "Dropdown",
    type: "dropdown",
  },
  {
    defaultHeight: 0.023,
    defaultWidth: 0.03,
    id: "radio",
    label: "Radio button",
    minHeight: 0.0045,
    minWidth: 0.006,
    placeholderLabel: "Radio button",
    type: "radio",
  },
  {
    defaultHeight: 0.023,
    defaultWidth: 0.03,
    id: "yes-no",
    label: "Yes/No",
    minHeight: 0.0045,
    minWidth: 0.006,
    placeholderLabel: "Radio button",
    type: "radio",
  },
] as const;

// Fields the sender may leave optional. A signature, initials, the date and
// the name are always needed.
function canBeOptional(type: PrepareFieldType) {
  return (
    type === "text" ||
    type === "checkbox" ||
    type === "number" ||
    type === "dropdown" ||
    type === "radio"
  );
}

/**
 * The fields that change together with this one: its radio button or
 * checkbox group, or itself.
 */
function isSameChoice(field: PrepareField, other: PrepareField) {
  return (
    field.id === other.id ||
    ((field.type === "radio" || field.type === "checkbox") &&
      other.type === field.type &&
      field.groupId !== undefined &&
      field.groupId === other.groupId)
  );
}

/** An id for a radio or checkbox group, or for a field added to one. */
function newLocalId() {
  return typeof window !== "undefined" &&
    "crypto" in window &&
    typeof window.crypto.randomUUID === "function"
    ? window.crypto.randomUUID()
    : `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const genericSubmitError = "Something went wrong. Please try again.";
const autosaveDelayMs = 450;

function buildLiveSigners(
  signers: PrepareEnvelopeData["signers"],
): PrepareShellSigner[] {
  return (
    signers
      // Approvers approve or reject the document and have no fields.
      .filter((signer) => signer.role !== "approver")
      .sort((left, right) => left.order - right.order)
      .map((signer, index) => ({
        ...getSignerPalette(index),
        email: signer.email,
        id: signer.id,
        name: signer.name,
        order: signer.order,
      }))
  );
}

function buildLiveFields(
  fields: LiveFieldSource | PrepareEnvelopeData["fields"],
) {
  return fields.map((field, index) => ({
    dateFormat: field.dateFormat,
    groupId: field.groupId,
    height: field.height,
    id: field.id ?? `field-${index + 1}`,
    label: field.label,
    textStyle: field.textStyle,
    wordAnchor: field.wordAnchor,
    prefillKey: field.prefillKey,
    prefillValue: field.prefillValue,
    options: field.options ? [...field.options] : undefined,
    page: field.page,
    required: field.required,
    selectionCount: field.selectionCount,
    selectionRule: field.selectionRule,
    signerId: field.signerId,
    type: field.type,
    width: field.width,
    x: field.x,
    y: field.y,
  }));
}

/**
 * The tool a placed field is shown as. The buttons of a Yes/No question are
 * radio buttons, so "Radio button" comes first in the list.
 */
function getFieldTool(type: PrepareFieldType) {
  return (
    fieldTools.find(
      (tool) => tool.type === type && tool.id !== "sender-prefill",
    ) ?? fieldTools[1]
  );
}

function getToolById(id: FieldToolId) {
  return fieldTools.find((tool) => tool.id === id) ?? fieldTools[0];
}

function roundNormalized(value: number) {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function clearSelectedFieldFromViewportClick(
  event: ReactPointerEvent<HTMLElement>,
  armedTool: FieldToolId | null,
  setSelectedFieldId: Dispatch<SetStateAction<string | null>>,
) {
  if (armedTool) {
    return;
  }

  const target = event.target;

  if (
    target instanceof HTMLElement &&
    target.closest("[data-placed-field='true']")
  ) {
    return;
  }

  setSelectedFieldId(null);
}

function buildFieldRequest(fields: readonly PrepareField[]) {
  return {
    fields: fields.map((field) => ({
      dateFormat: field.type === "date" ? field.dateFormat : undefined,
      groupId:
        field.type === "radio" || field.type === "checkbox"
          ? field.groupId
          : undefined,
      height: roundNormalized(field.height),
      id: field.id,
      label: field.label,
      textStyle: field.textStyle,
      wordAnchor: field.wordAnchor,
      prefillKey: field.prefillKey,
      prefillValue: field.prefillKey ? field.prefillValue : undefined,
      options: field.type === "dropdown" ? (field.options ?? []) : undefined,
      page: field.page,
      required: field.required,
      selectionCount: isGroupedCheckbox(field)
        ? field.selectionCount
        : undefined,
      selectionRule: isGroupedCheckbox(field) ? field.selectionRule : undefined,
      signerId: field.signerId,
      type: field.type,
      width: roundNormalized(field.width),
      x: roundNormalized(field.x),
      y: roundNormalized(field.y),
    })),
  };
}

function serializeFieldRequest(fields: readonly PrepareField[]) {
  return JSON.stringify(buildFieldRequest(fields));
}

async function parseJsonResponse<T>(
  response: Response,
): Promise<{ data: T | null; error: string | null }> {
  const payload = (await response.json().catch(() => null)) as
    { error?: string } | T | null;

  if (!response.ok) {
    return {
      data: null,
      error:
        payload &&
        typeof payload === "object" &&
        "error" in payload &&
        typeof payload.error === "string"
          ? payload.error
          : genericSubmitError,
    };
  }

  return {
    data: payload as T | null,
    error: null,
  };
}

export function PrepareLiveShell({
  template,
  envelopeId,
  initialState,
  record,
}: PrepareLiveShellProps) {
  if (initialState === "error" || !record) {
    return <PrepareLiveShellError envelopeId={envelopeId} />;
  }

  if (buildLiveSigners(record.signers).length === 0) {
    return <PrepareLiveShellNoSigners envelopeId={envelopeId} />;
  }

  return (
    <PrepareLiveShellContent
      template={template}
      envelopeId={envelopeId}
      record={record}
    />
  );
}

// Older drafts may not have a recipient role yet; add one without contacting anyone.
function PrepareLiveShellNoSigners({ envelopeId }: { envelopeId: string }) {
  return (
    <CanvasShell
      backHref={`/envelopes/${envelopeId}`}
      backLabel="Save & close"
      nextDisabled
      nextLabel="Continue to signers"
      stepLabel="Step 2 of 4 · Place or edit fields"
      title="Document"
    >
      <div className="flex min-h-[calc(100vh-73px)] items-center justify-center p-4">
        <section className="panel w-full max-w-[520px] p-8 space-y-4">
          <h1 className="text-xl font-bold">Add a recipient role</h1>
          <p className="text-sm text-(--secondary)">
            Place fields for a role now. You will enter the person&apos;s name
            and email in the next step.
          </p>
          <AddRecipientRole
            envelopeId={envelopeId}
            onAdded={() => window.location.reload()}
          />
        </section>
      </div>
    </CanvasShell>
  );
}

function AddRecipientRole({
  envelopeId,
  onAdded,
  disabled = false,
}: {
  envelopeId: string;
  onAdded: (role: PrepareEnvelopeData["signers"][number]) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function add() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/envelopes/${envelopeId}/roles`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const payload =
        await parseJsonResponse<PrepareEnvelopeData["signers"][number]>(
          response,
        );
      if (payload.error || !payload.data)
        throw new Error(payload.error ?? "Could not add role.");
      onAdded(payload.data);
      setOpen(false);
      setName("");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not add role.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      {!open ? (
        <Button
          className="w-full"
          disabled={disabled}
          variant="secondary"
          onClick={() => setOpen(true)}
        >
          + Add recipient role
        </Button>
      ) : (
        <>
          <label className="grid gap-1 text-xs font-semibold">
            Role name
            <input
              aria-label="Role name"
              className="field-input"
              placeholder="e.g., Employee, Supervisor"
              maxLength={120}
              value={name}
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void add()}
            >
              {busy ? "Adding..." : "Add role"}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={busy}
              variant="secondary"
              onClick={() => {
                setOpen(false);
                setError(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </>
      )}
      {error && (
        <p className="text-xs text-(--danger)" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function PrepareLiveShellError({ envelopeId }: { envelopeId: string }) {
  return (
    <CanvasShell
      backHref={`/envelopes/${envelopeId}`}
      backLabel="Back"
      nextDisabled
      nextLabel="Next →"
      stepLabel="Step 2 of 4 · Place or edit fields"
      title='"Document"'
    >
      <div className="flex min-h-[calc(100vh-73px)] items-center justify-center p-4 sm:p-6 lg:p-8">
        <section className="panel w-full max-w-[520px] p-8 text-center sm:p-10">
          <div className="mx-auto inline-flex size-14 items-center justify-center rounded-2xl bg-(--danger-soft) text-lg font-extrabold text-(--danger)">
            !
          </div>
          <h1 className="mt-5 text-2xl font-extrabold tracking-[-0.03em] text-(--fg)">
            Couldn&apos;t load this document
          </h1>
          <p className="mt-2 text-sm leading-6 text-(--secondary)">
            Something went wrong. Please try again.
          </p>
          <Button
            className="mt-7"
            onClick={() => window.location.reload()}
            type="button"
          >
            Retry
          </Button>
        </section>
      </div>
    </CanvasShell>
  );
}

function PrepareLiveShellContent({
  envelopeId,
  record,
  template,
}: {
  template?: TemplateControls;
  envelopeId: string;
  record: PrepareEnvelopeData;
}) {
  const isTemplate = Boolean(template);
  const [preview, setPreview] = useState(Boolean(template?.preview));
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [samples, setSamples] = useState<Map<string, string>>(() => new Map());
  const [showGuides, setShowGuides] = useState(true);
  const [recipientRoles, setRecipientRoles] = useState(record.signers);
  const signers = buildLiveSigners(recipientRoles);
  function onRoleAdded(role: PrepareEnvelopeData["signers"][number]) {
    setRecipientRoles((current) => [...current, role]);
    setSelectedSignerId(role.id);
  }
  const canAddRole = recipientRoles.length < (record.maxSigners ?? 25);
  const initialFields = renumberPrefills(buildLiveFields(record.fields));
  const [activePage, setActivePage] = useState(1);
  const [nativeText, setNativeText] = useState<{
    page: number;
    items: TextSample[];
  }>();
  const textSamples = template?.word
    ? template.textPages
      ? (template.textPages[activePage - 1] ?? [])
      : undefined
    : nativeText?.page === activePage
      ? nativeText.items
      : undefined;
  const activePageRecord =
    record.pages.find((page) => page.pageNumber === activePage) ??
    record.pages[0];
  const [selectedSignerId, setSelectedSignerId] = useState(
    signers[0]?.id ?? "",
  );
  const [selectedFieldId, selectField] = useState<string | null>(null);
  const [pdf, setPdf] = useState<PdfDocumentProxy | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [favorites, setFavorites] = useState<FieldToolId[]>([]);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [preset, setPreset] = useState<Partial<PrepareField>>();
  const [savedTools, setSavedTools] = useState<Partial<PrepareField>[]>([]);
  const [toolQuery, setToolQuery] = useState("");
  const [showPages, setShowPages] = useState(false);
  function setSelectedFieldId(value: SetStateAction<string | null>) {
    setShowPages(false);
    selectField(value);
    setMore([]);
  }
  const [armedTool, setArmedTool] = useState<FieldToolId | null>(null);
  const [history, setHistory] = useState({
    fields: initialFields as PrepareField[],
    past: [] as PrepareField[][],
    future: [] as PrepareField[][],
    dragging: false,
  });
  const { fields } = history;
  const [guideTarget, setGuideTarget] = useState<GuideTarget | null>(null);
  const pendingSender = pendingSenderFields(fields);
  const reviewGuideOpened = useRef(false);
  useEffect(() => {
    if (
      isTemplate ||
      reviewGuideOpened.current ||
      !new URLSearchParams(window.location.search).has("complete")
    )
      return;
    const target = pendingSenderFields(record.fields)[0];
    if (!target?.id) return;
    const frame = requestAnimationFrame(() => {
      reviewGuideOpened.current = true;
      setActivePage(target.page);
      selectField(target.id!);
      setSelectedSignerId(target.signerId);
      setGuideTarget({ id: target.id!, request: 1 });
    });
    return () => cancelAnimationFrame(frame);
  }, [isTemplate, record.fields]);
  useGuidedFieldFocus(
    guideTarget,
    !preview && guideTarget?.id === selectedFieldId,
  );
  const [more, setMore] = useState<string[]>([]);

  const [snap, setSnap] = useState(false);
  const [snapNearby, setSnapNearby] = useState(false);
  const [clipboardId, setClipboardId] = useState<string>();
  const [previewSigner, setPreviewSigner] = useState("");
  // Users can place or type while PDF.js is still reading this page.
  // Finish the pending match without making it a separate undo step.
  const receiveText = useCallback(
    (page: number, items: TextSample[]) => {
      setNativeText({ page, items });
      const bounds = record.pages.find((p) => p.pageNumber === page);
      if (!bounds) return;
      setHistory((prev) => {
        if (!prev.fields.some((f) => f.pendingMatch && f.page === page))
          return prev;
        return {
          ...prev,
          fields: prev.fields.map((f) => {
            if (!f.pendingMatch || f.page !== page) return f;
            const { pendingMatch, ...rest } = f;
            return automaticPrefill(rest)
              ? applyNearbyStyle(rest, items, bounds, pendingMatch === "place")
              : rest;
          }),
        };
      });
    },
    [record.pages],
  );
  function setFields(change: SetStateAction<PrepareField[]>) {
    setHistory((previous) => {
      const changed =
        typeof change === "function" ? change(previous.fields) : change;
      if (changed === previous.fields) return previous;
      const old = new Map(previous.fields.map((f) => [f.id, f]));
      const styled = changed.map((f) => {
        if (f.page !== activePage || !automaticPrefill(f)) return f;
        const before = old.get(f.id);
        if (before === f) return f;
        const placing = f.pendingMatch === "place";
        const moved = before && (f.x !== before.x || f.y !== before.y);
        const filling = before && before.prefillValue !== f.prefillValue;
        if (!placing && !moved && !filling && before?.prefillKey) return f;
        if (!textSamples)
          return { ...f, pendingMatch: f.pendingMatch ?? ("edit" as const) };
        const matched = applyNearbyStyle(
          f,
          textSamples,
          activePageRecord,
          placing,
        );
        return f.pendingMatch
          ? { ...matched, pendingMatch: undefined }
          : matched;
      });
      const next = styled.map((f) => {
        const before = old.get(f.id);
        if (
          !before ||
          !f.prefillKey ||
          (before.prefillValue === f.prefillValue &&
            before.textStyle === f.textStyle &&
            !(
              before.textStyle?.autoSize !== true &&
              f.textStyle?.autoSize === true
            ))
        )
          return f;
        const page = record.pages.find((p) => p.pageNumber === f.page);
        return page
          ? fitPrefill(
              f,
              styled,
              page,
              template?.textPages?.[f.page - 1] ??
                (f.page === activePage
                  ? (textSamples ?? undefined)
                  : undefined),
            )
          : f;
      });
      return {
        fields: next,
        past:
          isFieldInteracting && previous.dragging
            ? previous.past
            : [...previous.past.slice(-49), previous.fields],
        future: [],
        dragging: isFieldInteracting,
      };
    });
  }
  function stepHistory(undo: boolean) {
    setHistory((prev) => {
      const target = undo ? prev.past.at(-1) : prev.future[0];
      if (!target) return prev;
      return {
        fields: target,
        past: undo ? prev.past.slice(0, -1) : [...prev.past, prev.fields],
        future: undo ? [prev.fields, ...prev.future] : prev.future.slice(1),
        dragging: false,
      };
    });
    const target = undo ? history.past.at(-1) : history.future[0];
    if (target) {
      const ids = new Set(
        target.filter((f) => f.page === activePage).map((f) => f.id),
      );
      if (selectedFieldId && !ids.has(selectedFieldId)) selectField(null);
      setMore((current) => current.filter((id) => ids.has(id)));
    }
    setArmedTool(null);
  }
  const [isMobileToolsOpen, setIsMobileToolsOpen] = useState(false);
  const openMobileToolsRef = useRef<HTMLButtonElement>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isContinuing, setIsContinuing] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [isFieldInteracting, setIsFieldInteracting] = useState(false);
  const [isDocumentPanning, setIsDocumentPanning] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(DEFAULT_DOCUMENT_ZOOM_LEVEL);
  const [preferredDocumentUrl, setPreferredDocumentUrl] = useState<
    string | null
  >(null);
  const autosaveTimeoutRef = useRef<number | null>(null);
  // The saves already asked for; the next one waits for them.
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const pendingSavesRef = useRef(0);
  const paperGridRef = useRef<HTMLDivElement | null>(null);
  const documentPanGestureRef = useRef<DocumentPanGesture | null>(null);
  const currentFieldsRef = useRef(fields);
  const lastSavedSignatureRef = useRef(serializeFieldRequest(initialFields));
  // The field list's revision this editor last saw. Each save sends it, so
  // the server refuses a save made against an older list instead of
  // letting it overwrite a newer one (a save still on its way from a page
  // the sender left, landing after one made when they came back).
  const fieldsRevisionRef = useRef(record.fieldsRevision);
  const fieldCounterRef = useRef(initialFields.length);
  const persistFieldsRef = useRef<
    (nextFields: readonly PrepareField[]) => Promise<PersistFieldsResult>
  >(async () => ({
    ok: false,
    redirectPath: null,
  }));

  currentFieldsRef.current = fields;

  const backHref = isTemplate ? "/templates" : `/envelopes/${envelopeId}`;

  const pageCount = record.pages.length;
  const previewFields =
    preview && template
      ? fields.map((f) =>
          f.prefillKey && samples.has(senderVariableKey(f.prefillKey))
            ? fitPrefill(
                {
                  ...f,
                  prefillValue: samples.get(senderVariableKey(f.prefillKey)),
                },
                fields,
                record.pages[f.page - 1] ?? activePageRecord,
                template.textPages?.[f.page - 1],
              )
            : f,
        )
      : fields;
  const rail = (
    <PageRail
      pdf={pdf}
      pages={record.pages}
      active={activePage}
      fields={fields}
      go={(n) =>
        changePage(
          n,
          pageCount,
          setActivePage,
          setSelectedFieldId,
          setArmedTool,
        )
      }
    />
  );
  function jumpToField(f: FieldPlacement, guided = false) {
    if (!f.id) return;
    setActivePage(f.page);
    setArmedTool(null);
    setSelectedSignerId(f.signerId);
    setSelectedFieldId(f.id);
    if (!guided)
      requestAnimationFrame(() =>
        document
          .querySelector("[data-placed-field][aria-pressed=true]")
          ?.scrollIntoView({ block: "nearest" }),
      );
  }
  const pageFields = previewFields.filter((field) => field.page === activePage);
  const selectedField =
    fields.find(
      (field) => field.id === selectedFieldId && field.page === activePage,
    ) ?? null;
  function guideSender(backward = false, first = false) {
    const target = nextPendingField(
      pendingSender,
      first ? undefined : (selectedField ?? undefined),
      backward,
    );
    if (!target?.id) return;
    setPreview(false);
    jumpToField(target, true);
    setGuideTarget((previous) => ({
      id: target.id!,
      request: (previous?.request ?? 0) + 1,
    }));
  }
  const guidedSender =
    !preview && selectedField?.id === guideTarget?.id ? selectedField : null;
  const selectedSigner =
    signers.find((signer) => signer.id === selectedSignerId) ?? signers[0];
  const missingSignatureSigner = signers.find(
    (signer) =>
      !fields.some(
        (field) => field.signerId === signer.id && field.type === "signature",
      ),
  );
  // A dropdown without choices, or a radio button on its own, can be saved
  // in a draft but not sent.
  const choiceProblem = findChoiceFieldProblem(fields);
  const choiceProblemMessage = choiceProblem
    ? describeChoiceFieldProblem(
        choiceProblem,
        signers.find((signer) => signer.id === choiceProblem.signerId)?.name ??
          "a signer",
      )
    : null;
  const canContinue = missingSignatureSigner == null && choiceProblem == null;
  function duplicate(field: PrepareField, page: number) {
    const copy = copyField(field, page, newLocalId());
    setFields((current) => [...current, copy]);
    setSelectedFieldId(copy.id);
    setMore([]);
    setArmedTool(null);
    setActivePage(page);

    releaseStaleFocusForCanvas(document.activeElement);
  }
  const selectedGroupSize = selectedField
    ? fields.filter((field) => isSameChoice(selectedField, field)).length
    : 0;
  const numbered = numberedFields(fields);
  const fieldEditorActions = selectedField
    ? {
        fieldName: numbered.find((item) => item.field.id === selectedField.id)!
          .name,
        page: activePageRecord,
        nearby:
          textSamples &&
          nearbyText(textSamples, selectedField, activePageRecord),
        readingStyles: !textSamples,
        isTemplate,
        onValue: (value: string) =>
          setFields((current) =>
            setSenderVariableValue(current, selectedField.prefillKey!, value),
          ),
        onFormat: (
          patch: Pick<
            Partial<FieldPlacement>,
            "x" | "y" | "width" | "height" | "textStyle"
          >,
        ) => updateField(selectedField.id, patch, setFields),
        onAddCheckbox: () =>
          addCheckboxToGroup(selectedField.id, setFields, setSelectedFieldId),
        onAddRadioButton: () =>
          addRadioButton(selectedField.id, setFields, setSelectedFieldId),
        onDelete: () =>
          deleteField(selectedField.id, setFields, setSelectedFieldId),
        onSetDateFormat: (dateFormat: DateFormat) =>
          setDateFormat(selectedField.id, dateFormat, setFields),
        onSetLabel: (label: string | undefined) =>
          updateField(selectedField.id, { label }, setFields),
        variableNames: senderVariables(fields).map((variable) => variable.name),
        onSetPrefillKey: (name: string) =>
          setFields((current) => {
            const key = name.trim();
            if (!key) return current;
            const existing = current.find(
              (field) =>
                field.id !== selectedField.id &&
                field.prefillKey &&
                senderVariableKey(field.prefillKey) === senderVariableKey(key),
            );
            return renumberPrefills(
              current.map((field) =>
                field.id === selectedField.id
                  ? {
                      ...field,
                      prefillKey: existing?.prefillKey ?? key,
                      prefillValue: existing
                        ? (existing.prefillValue ?? "")
                        : (field.prefillValue ?? ""),
                    }
                  : field,
              ),
            );
          }),
        onConvertPrefill: (enabled: boolean) =>
          setFields((current) =>
            renumberPrefills(
              current.map((field) =>
                field.id === selectedField.id
                  ? {
                      ...field,
                      required: false,
                      wordAnchor: undefined,
                      prefillKey: enabled ? nextPrefill(current) : undefined,
                      prefillValue: enabled ? "" : undefined,
                      textStyle: field.textStyle ?? initialStyle("text"),
                    }
                  : field,
              ),
            ),
          ),
        onSetOptions: (options: string[]) =>
          updateField(selectedField.id, { options }, setFields),
        onSetRequired: (required: boolean) =>
          setFieldRequired(selectedField.id, required, setFields),
        onSetSelection: (rule: SelectionRule, count: number) =>
          setCheckboxSelection(selectedField.id, rule, count, setFields),
        onSignerChange: (signerId: string) => {
          setSelectedSignerId(signerId);
          reassignField(selectedField.id, signerId, setFields);
        },
      }
    : null;

  useEffect(() => {
    if (isTemplate) return;
    let isActive = true;
    let localDocumentUrl: string | null = null;

    setPreferredDocumentUrl(null);

    async function resolvePreferredDocumentUrl() {
      try {
        const cachedPdfBlob = await getCachedDraftPdfBlob(envelopeId);

        if (!isActive) {
          return;
        }

        if (cachedPdfBlob) {
          localDocumentUrl = URL.createObjectURL(cachedPdfBlob);
          setPreferredDocumentUrl(localDocumentUrl);
          return;
        }
      } catch (error) {
        console.error("Failed to restore the cached draft PDF preview.", error);
      }

      if (isActive) {
        setPreferredDocumentUrl(record.pdfUrl);
      }
    }

    void resolvePreferredDocumentUrl();

    return () => {
      isActive = false;

      if (localDocumentUrl) {
        URL.revokeObjectURL(localDocumentUrl);
      }
    };
  }, [envelopeId, record.pdfUrl, isTemplate]);

  useEffect(() => {
    if (isTemplate) return;
    // Leaving the page before the autosave ran would drop the last change.
    // Send it on the way out; keepalive lets the request finish after the
    // page has gone.
    function flushUnsavedFields() {
      if (autosaveTimeoutRef.current) {
        window.clearTimeout(autosaveTimeoutRef.current);
        autosaveTimeoutRef.current = null;
      }

      const unsaved = currentFieldsRef.current;

      // A save still on its way may hold an edit since undone, back to the
      // saved list: then the list on screen is sent after it, so it lands
      // last.
      if (
        serializeFieldRequest(unsaved) === lastSavedSignatureRef.current &&
        pendingSavesRef.current === 0
      ) {
        return;
      }

      const signature = serializeFieldRequest(unsaved);

      // After any save still on its way, so this one lands last, and in the
      // chain itself: a page the browser keeps and later shows again (Back
      // after leaving) picks up the revision this save made before it
      // saves again, instead of having its next save refused.
      saveChainRef.current = saveChainRef.current.then(async () => {
        try {
          const response = await fetch(`/api/envelopes/${envelopeId}/fields`, {
            body: JSON.stringify({
              ...buildFieldRequest(unsaved),
              expectedRevision: fieldsRevisionRef.current,
            }),
            headers: { "content-type": "application/json" },
            keepalive: true,
            method: "PUT",
          });

          if (!response.ok) {
            return;
          }

          const saved = (await response.json()) as ReplaceFieldsResponse;

          fieldsRevisionRef.current = saved.fieldsRevision;
          lastSavedSignatureRef.current = signature;

          // A page shown again from the browser's cache may have been
          // changed while this save was on its way, even back to the list
          // saved before it, which autosave would have skipped. Save what
          // is on screen so the server does not keep this older list.
          if (serializeFieldRequest(currentFieldsRef.current) !== signature) {
            void persistFieldsRef.current(currentFieldsRef.current);
          }
        } catch {
          // The page has gone, or the save did not arrive: nothing to do.
        }
      });
    }

    // A full page exit (closing the tab, reloading, typing an address)
    // never unmounts the editor, so it is caught here.
    window.addEventListener("pagehide", flushUnsavedFields);

    return () => {
      window.removeEventListener("pagehide", flushUnsavedFields);
      // A link inside the app (the header, say) unmounts it instead.
      flushUnsavedFields();
    };
  }, [envelopeId, isTemplate]);

  useEffect(() => {
    if (preview) {
      return;
    }

    const fieldId = selectedFieldId;
    const copied = fields.find((f) => f.id === clipboardId);

    function handleDeleteFieldKeydown(event: KeyboardEvent) {
      const arrow = [
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
      ].includes(event.key);
      const historyKey =
        (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z";
      const command = (event.ctrlKey || event.metaKey) && !event.shiftKey;
      const paste = command && event.key.toLowerCase() === "v" && copied;
      const copy =
        command &&
        event.key.toLowerCase() === "c" &&
        selectedField &&
        !selectedField.groupId &&
        selectedField.type !== "radio";
      if (!historyKey && !paste && !fieldId) return;
      const repeat =
        (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "d";
      if (
        !shouldDeleteSelectedFieldOnKeydown({
          activeElement: document.activeElement,
          altKey: event.altKey,
          ctrlKey: event.ctrlKey && !historyKey && !repeat && !copy && !paste,
          defaultPrevented: event.defaultPrevented,
          isComposing: event.isComposing,
          isDialogOpen: isMobileToolsOpen,
          isFieldInteracting,
          key:
            arrow || historyKey || repeat || copy || paste
              ? "Delete"
              : event.key,
          metaKey: event.metaKey && !historyKey && !repeat && !copy && !paste,
          target: event.target,
        })
      ) {
        return;
      }

      event.preventDefault();
      if (historyKey) {
        stepHistory(!event.shiftKey);
        return;
      }
      if (paste) {
        duplicate(paste, activePage);
        return;
      }
      if (!fieldId) return;
      if (copy) {
        setClipboardId(fieldId);
        return;
      }
      if (arrow) {
        const amount = event.shiftKey ? 10 : 1;
        const dx =
          event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
        const dy =
          event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
        moveField(
          fieldId,
          (dx * amount) / activePageRecord.widthPt,
          (dy * amount) / activePageRecord.heightPt,
          setFields,
        );
        return;
      }
      if (repeat) {
        if (
          selectedField &&
          !selectedField.groupId &&
          selectedField.type !== "radio"
        )
          duplicate(selectedField, activePage);
        return;
      }
      deleteField(fieldId, setFields, setSelectedFieldId);
    }

    window.addEventListener("keydown", handleDeleteFieldKeydown);

    return () => {
      window.removeEventListener("keydown", handleDeleteFieldKeydown);
    };
  });

  useEffect(() => {
    if (zoomLevel > DEFAULT_DOCUMENT_ZOOM_LEVEL) {
      return;
    }

    setIsDocumentPanning(false);
    documentPanGestureRef.current = null;
  }, [zoomLevel]);

  // Each save replaces the whole list, so saves go one at a time, in the
  // order they were asked for. Otherwise an older autosave still on its
  // way could land after a newer save (Back, Next) and undo it.
  function persistFields(
    nextFields: readonly PrepareField[],
  ): Promise<PersistFieldsResult> {
    const run = saveChainRef.current.then(() => sendFields(nextFields));

    pendingSavesRef.current += 1;
    saveChainRef.current = run.then(
      () => undefined,
      () => undefined,
    );
    void saveChainRef.current.then(() => {
      pendingSavesRef.current -= 1;
    });

    return run;
  }

  async function sendFields(
    nextFields: readonly PrepareField[],
  ): Promise<PersistFieldsResult> {
    const requestedSignature = serializeFieldRequest(nextFields);

    setSaveError(null);
    setSaveState("saving");

    const response = await fetch(`/api/envelopes/${envelopeId}/fields`, {
      body: JSON.stringify({
        ...buildFieldRequest(nextFields),
        expectedRevision: fieldsRevisionRef.current,
      }),
      headers: {
        "content-type": "application/json",
      },
      method: "PUT",
    });
    const payload = await parseJsonResponse<ReplaceFieldsResponse>(response);

    if (payload.error) {
      setSaveError(payload.error);
      setSaveState("error");
      return {
        ok: false,
        redirectPath: null,
      };
    }

    // Saved, so the next save is made against this list.
    if (payload.data) {
      fieldsRevisionRef.current = payload.data.fieldsRevision;
    }

    if (
      serializeFieldRequest(currentFieldsRef.current) !== requestedSignature
    ) {
      // The sender changed the fields while this save was on its way, maybe
      // back to the last saved list, which autosave skips. Save what's on
      // screen now so the server doesn't keep this in-between list.
      lastSavedSignatureRef.current = requestedSignature;

      if (!autosaveTimeoutRef.current) {
        void persistFields(currentFieldsRef.current);
      }

      return {
        ok: false,
        redirectPath: payload.data?.redirectPath ?? null,
      };
    }

    const savedFields = payload.data?.fields
      ? buildLiveFields(payload.data.fields)
      : [...nextFields];
    const savedSignature = serializeFieldRequest(savedFields);

    lastSavedSignatureRef.current = savedSignature;
    setHistory((prev) => ({ ...prev, fields: savedFields }));
    setSaveState("saved");

    return {
      ok: true,
      redirectPath: payload.data?.redirectPath ?? null,
    };
  }

  persistFieldsRef.current = persistFields;

  useEffect(() => {
    if (isTemplate) return;
    const nextSignature = serializeFieldRequest(fields);

    if (nextSignature === lastSavedSignatureRef.current) {
      // An edit undone before its autosave ran leaves nothing to save.
      if (pendingSavesRef.current === 0) {
        setSaveState((state) => (state === "saving" ? "saved" : state));
      }

      return;
    }

    if (isFieldInteracting) {
      return;
    }

    if (autosaveTimeoutRef.current) {
      window.clearTimeout(autosaveTimeoutRef.current);
    }

    autosaveTimeoutRef.current = window.setTimeout(() => {
      void persistFieldsRef.current(currentFieldsRef.current);
      autosaveTimeoutRef.current = null;
    }, autosaveDelayMs);

    setSaveState("saving");

    return () => {
      if (autosaveTimeoutRef.current) {
        window.clearTimeout(autosaveTimeoutRef.current);
        autosaveTimeoutRef.current = null;
      }
    };
  }, [fields, isFieldInteracting, isTemplate]);

  function openPreview() {
    setArmedTool(null);
    setSamples(new Map());
    setPreview(true);
    setShowGuides(true);
    setSaveError(null);
  }
  async function saveTemplateNow(useAfter = false) {
    if (!template || isContinuing || choiceProblem) return;
    setIsContinuing(true);
    setSaveError(null);
    try {
      await template.save(
        buildFieldRequest(currentFieldsRef.current).fields,
        useAfter,
      );
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Could not save template.",
      );
      setIsContinuing(false);
    }
  }
  async function handleContinue() {
    if (template) {
      if (!preview) {
        openPreview();
        return;
      }
      await saveTemplateNow();
      return;
    }
    if (pendingSender.length) {
      guideSender(false, true);
      return;
    }
    if (!canContinue || isContinuing) {
      return;
    }

    setIsContinuing(true);

    try {
      const currentSignature = serializeFieldRequest(fields);
      let redirectPath = `/envelopes/${envelopeId}/signers`;

      // Also when the fields match the saved list but a save is still on
      // its way: it may carry an edit the sender has since undone, so the
      // list on screen is saved after it, before leaving.
      if (
        currentSignature !== lastSavedSignatureRef.current ||
        pendingSavesRef.current > 0
      ) {
        if (autosaveTimeoutRef.current) {
          window.clearTimeout(autosaveTimeoutRef.current);
          autosaveTimeoutRef.current = null;
        }

        const saveResult = await persistFields(fields);

        if (!saveResult.ok) {
          return;
        }

        redirectPath = saveResult.redirectPath ?? redirectPath;
      }

      window.location.assign(redirectPath);
    } finally {
      setIsContinuing(false);
    }
  }

  // Back saves a change the autosave has not sent yet, then goes. If the
  // save fails, the sender stays here with the error, so nothing they can
  // see on the page is lost.
  async function handleBack(event: MouseEvent<HTMLAnchorElement>) {
    if (preview || template) {
      event.preventDefault();
      if (isContinuing) return;
      if (preview) {
        setPreview(false);
        setSaveError(null);
      } else template?.setup(currentFieldsRef.current);
      return;
    }
    // A click that opens Back in a new tab or window leaves this page open,
    // and its autosave still runs, so the browser handles it as usual.
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    if (
      serializeFieldRequest(currentFieldsRef.current) ===
        lastSavedSignatureRef.current &&
      pendingSavesRef.current === 0
    ) {
      return;
    }

    event.preventDefault();

    if (isLeaving) {
      return;
    }

    setIsLeaving(true);

    if (autosaveTimeoutRef.current) {
      window.clearTimeout(autosaveTimeoutRef.current);
      autosaveTimeoutRef.current = null;
    }

    try {
      const saveResult = await persistFields(currentFieldsRef.current);

      if (saveResult.ok) {
        window.location.assign(backHref);
      }
    } catch {
      setSaveError("Your changes could not be saved. Try again.");
      setSaveState("error");
    } finally {
      setIsLeaving(false);
    }
  }

  function beginDocumentPan(event: ReactPointerEvent<HTMLDivElement>) {
    documentPanGestureRef.current = beginDocumentPanGesture({
      canStart: !armedTool,
      event,
      scrollContainer: paperGridRef.current,
      shouldIgnoreTarget: (target) =>
        Boolean(target.closest("[data-placed-field='true']")),
      zoomLevel,
    });
  }

  function handleDocumentPanMove(event: ReactPointerEvent<HTMLDivElement>) {
    moveDocumentPanGesture({
      event,
      gesture: documentPanGestureRef.current,
      onPanStart: () => setIsDocumentPanning(true),
      scrollContainer: paperGridRef.current,
    });
  }

  function endDocumentPan(event: ReactPointerEvent<HTMLDivElement>) {
    if (
      endDocumentPanGesture({
        event,
        gesture: documentPanGestureRef.current,
        onPanEnd: () => setIsDocumentPanning(false),
        scrollContainer: paperGridRef.current,
      })
    ) {
      documentPanGestureRef.current = null;
    }
  }

  return (
    <CanvasShell
      backHref={backHref}
      backLabel={
        preview ? "Edit fields" : template ? "Settings & roles" : "Save & close"
      }
      nextDisabled={
        template
          ? Boolean(preview && choiceProblem)
          : !canContinue && !pendingSender.length
      }
      nextLabel={
        template
          ? preview
            ? "Save template"
            : "Preview"
          : "Continue to signers"
      }
      nextLoading={isContinuing}
      onBack={(event) => void handleBack(event)}
      onNext={handleContinue}
      stepLabel={
        template
          ? preview
            ? "3 of 3 · Preview"
            : "2 of 3 · Add fields"
          : preview
            ? "Preview"
            : "Step 2 of 4 · Place or edit fields"
      }
      title={record.title}
    >
      {!preview &&
        selectedField &&
        fieldEditorActions &&
        ["text", "name", "date", "number", "dropdown"].includes(
          selectedField.type,
        ) && (
          <div className="sticky top-[4.5rem] z-30 hidden border-b border-(--border) bg-white px-3 py-2 shadow-sm lg:block">
            <FieldAppearance
              toolbar
              key={selectedField.id}
              field={selectedField}
              page={activePageRecord}
              onChange={fieldEditorActions.onFormat}
            />
          </div>
        )}
      <div
        className={
          preview
            ? "mx-auto max-w-[1050px]"
            : "grid min-h-[calc(100vh-73px)] " +
              (assistantOpen && !isTemplate && record.status === "draft"
                ? "lg:grid-cols-[248px_minmax(0,1fr)_360px]"
                : "lg:grid-cols-[248px_minmax(0,1fr)_260px]")
        }
      >
        {!preview && (
          <>
            <aside className="hidden lg:block">
              <div className="sticky top-[9rem] flex max-h-[calc(100vh-9rem)] flex-col gap-3 overflow-y-auto py-3 pl-3">
                {!isTemplate && (
                  <>
                    {fields.some((f) => f.prefillKey) && (
                      <div className="panel rounded-2xl p-3">
                        <SenderFieldList
                          fields={fields}
                          activeKey={
                            selectedField?.prefillKey
                              ? senderVariableKey(selectedField.prefillKey)
                              : undefined
                          }
                          template={isTemplate}
                          onJump={jumpToField}
                          onValue={(key, value) =>
                            setFields((current) =>
                              setSenderVariableValue(current, key, value),
                            )
                          }
                        />
                      </div>
                    )}
                  </>
                )}{" "}
                <section className="panel space-y-3 rounded-[1.25rem] p-3">
                  <div className="flex items-center justify-between px-1">
                    <p className="section-eyebrow">Recipient roles</p>
                    <span className="text-xs font-medium text-(--tertiary)">
                      {fields.length === 1
                        ? "1 field placed"
                        : `${String(fields.length)} fields placed`}
                    </span>
                  </div>
                  <div className="space-y-2">
                    <div className="rounded-xl bg-sky-50 p-2.5 text-xs text-sky-900">
                      <strong className="block">Sender · You (manager)</strong>
                      <span>
                        {fields.filter((field) => field.prefillKey).length}{" "}
                        prefilled boxes · recipients cannot edit
                      </span>
                    </div>
                    {signers.map((signer) => {
                      const signerFields = fields.filter(
                        (field) =>
                          !field.prefillKey && field.signerId === signer.id,
                      );

                      return (
                        <SignerCard
                          fieldCount={signerFields.length}
                          hasSignatureField={signerFields.some(
                            (field) => field.type === "signature",
                          )}
                          isActive={selectedSignerId === signer.id}
                          key={signer.id}
                          onSelect={() => setSelectedSignerId(signer.id)}
                          signer={signer}
                        />
                      );
                    })}
                  </div>
                  {!template && (
                    <>
                      <p className="text-xs text-(--secondary)">
                        Assign fields to roles now; names and emails come next.
                      </p>
                      <AddRecipientRole
                        envelopeId={envelopeId}
                        onAdded={onRoleAdded}
                        disabled={!canAddRole || isContinuing}
                      />
                    </>
                  )}
                </section>{" "}
                <section className="panel space-y-3 rounded-[1.25rem] p-3">
                  <div className="segmented flex text-xs">
                    {["All fields", "Favorites"].map((label, i) => (
                      <button
                        type="button"
                        className="segmented-item flex-1"
                        aria-pressed={onlyFavorites === !!i}
                        key={label}
                        onClick={() => setOnlyFavorites(!!i)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {onlyFavorites && !favorites.length && (
                    <p className="text-xs">
                      Star a tool in All fields to keep it here while editing.
                    </p>
                  )}
                  <input
                    type="search"
                    className="field-input"
                    aria-label="Search fields"
                    placeholder="Search fields"
                    value={toolQuery}
                    onChange={(e) => setToolQuery(e.target.value)}
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    {fieldTools
                      .filter(
                        (t) =>
                          (!onlyFavorites || favorites.includes(t.id)) &&
                          t.label
                            .toLowerCase()
                            .includes(toolQuery.trim().toLowerCase()),
                      )
                      .map((tool) => (
                        <div
                          key={tool.id}
                          className={
                            "relative grid " +
                            (tool.id === "sender-prefill" ? "col-span-2" : "")
                          }
                        >
                          <FieldToolButton
                            isActive={armedTool === tool.id && !preset}
                            onSelect={() => {
                              setPreset(undefined);
                              handleToolSelect(
                                tool.id,
                                setArmedTool,
                                setSelectedFieldId,
                                setIsMobileToolsOpen,
                              );
                            }}
                            tool={tool}
                          />
                          <button
                            type="button"
                            aria-pressed={favorites.includes(tool.id)}
                            aria-label={"Favorite " + tool.label}
                            className="absolute right-0 top-0 cursor-pointer px-0.5 text-[11px] text-amber-600"
                            onClick={() =>
                              setFavorites((prev) =>
                                prev.includes(tool.id)
                                  ? prev.filter((id) => id !== tool.id)
                                  : [...prev, tool.id],
                              )
                            }
                          >
                            {favorites.includes(tool.id) ? "★" : "☆"}
                          </button>
                        </div>
                      ))}
                    {!onlyFavorites && (
                      <details
                        open={!!toolQuery}
                        className="col-span-2 text-xs"
                      >
                        <summary className="cursor-pointer py-2 font-bold">
                          More text fields
                        </summary>
                        <div className="grid grid-cols-2 gap-1">
                          {[
                            ...[
                              "Full name",
                              "First name",
                              "Last name",
                              "Email",
                              "Phone",
                              "Currency",
                              "Percentage",
                              "Date",
                              "Address",
                              "ZIP code",
                              "Company",
                              "Job title",
                              "Multiline",
                            ].map((label) => ({
                              label,
                              textStyle: {
                                ...initialStyle("text"),
                                validation:
                                  validationKinds.find((k) => k === label) ??
                                  "None",
                                multiline: label === "Multiline",
                              },
                              required: false,
                            })),
                            ...savedTools,
                          ]
                            .filter((t) =>
                              t.label
                                ?.toLowerCase()
                                .includes(toolQuery.toLowerCase().trim()),
                            )
                            .map((t, i) => (
                              <button
                                type="button"
                                key={i}
                                className={
                                  "rounded-md p-2 text-left " +
                                  (armedTool === "text" &&
                                  preset?.label === t.label
                                    ? "bg-sky-100"
                                    : "bg-(--surface)")
                                }
                                onClick={() => {
                                  setSelectedFieldId(null);
                                  setPreset(t);
                                  setArmedTool("text");
                                }}
                              >
                                {t.label}
                              </button>
                            ))}
                        </div>
                        {selectedField?.type === "text" &&
                          !selectedField.prefillKey && (
                            <button
                              type="button"
                              className="btn-quiet"
                              onClick={() => {
                                const {
                                  textStyle,
                                  width,
                                  height,
                                  required,
                                  label,
                                } = selectedField;
                                setSavedTools((v) => [
                                  ...v,
                                  {
                                    textStyle,
                                    width,
                                    height,
                                    required,
                                    label: label || "Custom " + (v.length + 1),
                                  },
                                ]);
                              }}
                            >
                              Save custom field for this session
                            </button>
                          )}
                      </details>
                    )}
                  </div>
                </section>
                {isTemplate && (
                  <>
                    {fields.some((f) => f.prefillKey) && (
                      <div className="panel rounded-2xl p-3">
                        <SenderFieldList
                          fields={fields}
                          activeKey={
                            selectedField?.prefillKey
                              ? senderVariableKey(selectedField.prefillKey)
                              : undefined
                          }
                          template={isTemplate}
                          onJump={jumpToField}
                          onValue={(key, value) =>
                            setFields((current) =>
                              setSenderVariableValue(current, key, value),
                            )
                          }
                        />
                      </div>
                    )}
                  </>
                )}
                <FieldDirectory fields={fields} onSelect={jumpToField} />
              </div>
            </aside>
          </>
        )}

        <section className="flex min-w-0 flex-col gap-4 p-4 sm:p-5">
          {!template && <StepIndicator current={2} steps={ENVELOPE_STEPS} />}
          {template && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <a
                className="font-semibold text-(--accent-ink)"
                href="/templates"
                onClick={(e) => {
                  if (
                    isContinuing ||
                    (serializeFieldRequest(fields) !==
                      serializeFieldRequest(initialFields) &&
                      !confirm("Leave without saving these field changes?"))
                  )
                    e.preventDefault();
                }}
              >
                ← Templates
              </a>
              {!preview && (
                <Button
                  variant="secondary"
                  disabled={isContinuing || !!choiceProblem}
                  onClick={() => void saveTemplateNow()}
                >
                  Save and close
                </Button>
              )}
              <Button
                variant="secondary"
                disabled={isContinuing || !!choiceProblem}
                onClick={() => void saveTemplateNow(true)}
              >
                Save and use
              </Button>
              {preview && template.preview && (
                <a
                  className="btn-quiet"
                  href={`/templates/${envelopeId}/use`}
                  onClick={(e) => {
                    if (
                      serializeFieldRequest(fields) !==
                        serializeFieldRequest(initialFields) &&
                      !confirm(
                        "Use the saved version and discard these changes?",
                      )
                    )
                      e.preventDefault();
                  }}
                >
                  Use saved template
                </a>
              )}
            </div>
          )}
          {preview && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn-quiet"
                aria-pressed={showGuides}
                onClick={() => setShowGuides(true)}
              >
                Field preview
              </button>
              <button
                type="button"
                className="btn-quiet"
                aria-pressed={!showGuides}
                onClick={() => setShowGuides(false)}
              >
                Final PDF preview
              </button>
              <button
                type="button"
                className="btn-quiet"
                disabled={downloading}
                onClick={async () => {
                  const url = isTemplate ? record.pdfUrl : preferredDocumentUrl;
                  if (!url) return;
                  setDownloading(true);
                  try {
                    const { downloadPreview } =
                      await import("./download-preview");
                    await downloadPreview(
                      url,
                      record.title,
                      record.pages,
                      previewFields,
                    );
                  } catch (err) {
                    window.alert(
                      err instanceof Error
                        ? err.message
                        : "Preview unavailable.",
                    );
                  } finally {
                    setDownloading(false);
                  }
                }}
              >
                {downloading ? "Preparing…" : "Download unsigned PDF"}
              </button>
            </div>
          )}
          {template && saveError && (
            <p role="alert" className="notice notice-danger">
              {saveError}
            </p>
          )}
          {template && preview && senderVariables(fields).length > 0 && (
            <section className="panel rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold">Try sample values</h2>
                <button
                  type="button"
                  className="btn-quiet text-xs"
                  onClick={() => setSamples(new Map())}
                >
                  Reset samples
                </button>
              </div>
              <p className="mb-3 text-xs text-(--secondary)">
                Samples only appear in this preview. Save template keeps the
                defaults from Field settings. Turn off guides to check the
                finished layout.
              </p>
              <div className="grid max-h-48 gap-3 overflow-auto sm:grid-cols-2">
                {senderVariables(fields).map((v) => (
                  <label className="text-xs font-semibold" key={v.key}>
                    {v.name} · {v.count} {v.count === 1 ? "place" : "places"}
                    <input
                      aria-label={"Sample " + v.name}
                      className="field-input mt-1"
                      maxLength={5000}
                      placeholder="Preview only"
                      value={samples.get(v.key) ?? v.value}
                      onChange={(e) =>
                        setSamples(new Map(samples).set(v.key, e.target.value))
                      }
                    />
                  </label>
                ))}
              </div>
            </section>
          )}
          {template && !preview && (
            <p className="rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-900">
              Save a name for each reusable sender field. Personalize the values
              when using the template.
            </p>
          )}
          {preview && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                Blue outlines mark sender text. Gold boxes show signer fields.
              </span>
              <select
                className="field-input max-w-52"
                aria-label="Preview fields for"
                value={previewSigner}
                onChange={(event) => setPreviewSigner(event.target.value)}
              >
                <option value="">All signers</option>
                {signers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={showGuides}
                  onChange={(event) => setShowGuides(event.target.checked)}
                />
                Show field guides
              </label>
            </div>
          )}
          {!isTemplate && !preview && fields.some((f) => f.prefillKey) && (
            <FieldGuide
              remaining={pendingSender.length}
              page={activePage}
              total={pageCount}
              fieldTotal={senderVariables(fields).length}
              completed={senderVariables(fields).length - pendingSender.length}
              label={guidedSender?.prefillKey}
              hint={
                guidedSender
                  ? "Fill the value, then choose Next field."
                  : undefined
              }
              onComplete={
                canContinue && !isContinuing ? handleContinue : undefined
              }
              completionLabel="Go to signers"
              onNext={() => guideSender()}
              onPrevious={() => guideSender(true)}
            />
          )}
          <div className="panel rounded-xl px-3 py-2">
            <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center">
              <div className="flex justify-center lg:justify-start">
                <DocumentZoomControls
                  onDecrease={() =>
                    setZoomLevel((currentZoom) =>
                      clampDocumentZoomLevel(currentZoom - DOCUMENT_ZOOM_STEP),
                    )
                  }
                  onIncrease={() =>
                    setZoomLevel((currentZoom) =>
                      clampDocumentZoomLevel(currentZoom + DOCUMENT_ZOOM_STEP),
                    )
                  }
                  onReset={() => setZoomLevel(DEFAULT_DOCUMENT_ZOOM_LEVEL)}
                  zoomLevel={zoomLevel}
                />
                <select
                  className="min-w-0 max-w-20 text-xs"
                  aria-label="Page display"
                  value=""
                  onChange={(e) => {
                    if (e.target.value === "screen") {
                      if (document.fullscreenElement)
                        void document.exitFullscreen();
                      else if (!document.fullscreenEnabled)
                        window.alert("Full screen is unavailable.");
                      else
                        void document.documentElement
                          .requestFullscreen()
                          .catch(() =>
                            window.alert("Full screen is unavailable."),
                          );
                      return;
                    }
                    const width = Math.max(
                      1,
                      (paperGridRef.current?.clientWidth ?? 800) - 48,
                    );
                    setZoomLevel(
                      e.target.value === "page"
                        ? clampDocumentZoomLevel(
                            Math.min(
                              1,
                              ((window.innerHeight - 210) *
                                activePageRecord.widthPt) /
                                (activePageRecord.heightPt * width),
                            ),
                          )
                        : 1,
                    );
                    requestAnimationFrame(() =>
                      paperGridRef.current?.scrollIntoView({ block: "center" }),
                    );
                  }}
                >
                  <option value="" disabled>
                    View
                  </option>
                  <option value="width">Fit width</option>
                  <option value="page">Fit page</option>
                  {<option value="screen">Full screen</option>}
                </select>
              </div>

              <div className="flex items-center justify-center gap-3">
                <button
                  aria-label="Previous page"
                  className="btn-quiet size-10 px-0"
                  disabled={activePage === 1}
                  onClick={() =>
                    changePage(
                      activePage - 1,
                      pageCount,
                      setActivePage,
                      setSelectedFieldId,
                      setArmedTool,
                    )
                  }
                  type="button"
                >
                  <ChevronLeftIcon className="size-4" />
                </button>
                <div className="min-w-[7.5rem] text-center">
                  <p className="sr-only">Document page</p>
                  <p className="text-sm font-bold text-(--fg)">
                    {`Page ${activePage} of ${pageCount}`}
                  </p>
                  {pageCount > 1 && (
                    <label className="mt-1 flex items-center justify-center gap-1 text-xs text-(--secondary)">
                      Jump to
                      <select
                        aria-label="Jump to page"
                        value={activePage}
                        className="field-input min-h-7 max-w-24 py-0.5 text-xs"
                        onChange={(e) =>
                          changePage(
                            Number(e.target.value),
                            pageCount,
                            setActivePage,
                            setSelectedFieldId,
                            setArmedTool,
                          )
                        }
                      >
                        {record.pages.map((p) => (
                          <option value={p.pageNumber} key={p.pageNumber}>
                            {p.pageNumber}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                <button
                  aria-label="Next page"
                  className="btn-quiet size-10 px-0"
                  disabled={activePage === pageCount}
                  onClick={() =>
                    changePage(
                      activePage + 1,
                      pageCount,
                      setActivePage,
                      setSelectedFieldId,
                      setArmedTool,
                    )
                  }
                  type="button"
                >
                  <ChevronRightIcon className="size-4" />
                </button>
              </div>

              <div className="flex justify-center lg:justify-end">
                {template ? (
                  <span className="text-sm font-bold">
                    {fields.length} {fields.length === 1 ? "field" : "fields"}
                  </span>
                ) : (
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {!preview && (
                      <Button variant="secondary" onClick={openPreview}>
                        Preview
                      </Button>
                    )}
                    <SaveStatusIndicator
                      onRetrySave={() =>
                        void persistFields(currentFieldsRef.current)
                      }
                      saveError={saveError}
                      saveState={saveState}
                    />
                  </div>
                )}
              </div>
            </div>
            {!preview && (
              <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2 text-xs font-semibold">
                <button
                  type="button"
                  className="btn-quiet disabled:opacity-40"
                  disabled={!history.past.length}
                  onClick={() => stepHistory(true)}
                >
                  Undo
                </button>
                <button
                  type="button"
                  className="btn-quiet disabled:opacity-40"
                  disabled={!history.future.length}
                  onClick={() => stepHistory(false)}
                >
                  Redo
                </button>
                {selectedField &&
                  !selectedField.groupId &&
                  selectedField.type !== "radio" && (
                    <>
                      <button
                        type="button"
                        title="Duplicate on this page (Ctrl or ⌘ + D)"
                        className="btn-quiet"
                        onClick={() => duplicate(selectedField, activePage)}
                      >
                        Duplicate
                      </button>
                      {pageCount > 1 && (
                        <select
                          aria-label="Copy field to page"
                          className="rounded-lg border border-slate-200 px-2 py-2"
                          value=""
                          onChange={(event) => {
                            const target = Number(event.target.value);
                            if (target) duplicate(selectedField, target);
                          }}
                        >
                          <option value="">Copy to page…</option>
                          {record.pages
                            .filter((p) => p.pageNumber !== activePage)
                            .map((p) => (
                              <option key={p.pageNumber} value={p.pageNumber}>
                                Page {p.pageNumber}
                              </option>
                            ))}
                        </select>
                      )}
                    </>
                  )}
                <label className="inline-flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={snap}
                    onChange={(e) => setSnap(e.target.checked)}
                  />
                  Snap to 6 pt
                </label>
                <label className="inline-flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={snapNearby}
                    onChange={(e) => setSnapNearby(e.target.checked)}
                  />
                  Snap to nearby fields
                </label>
                <span className="text-(--secondary)">
                  {selectedField
                    ? "Move with arrows · Shift for 10 pt"
                    : "Select a field to edit it"}
                </span>
              </div>
            )}
            {!preview && selectedField && pageFields.length > 1 && (
              <details key={selectedField.id} className="mt-2 text-xs">
                <summary className="cursor-pointer font-bold">
                  Align fields · {more.length + 1} selected
                </summary>
                <p className="mt-2 text-(--secondary)">
                  Selected field is the alignment reference.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn-quiet text-xs"
                    onClick={() =>
                      setMore(
                        pageFields
                          .filter((f) => f.id !== selectedField.id)
                          .map((f) => f.id),
                      )
                    }
                  >
                    Select all on page
                  </button>
                  <button
                    type="button"
                    className="btn-quiet text-xs"
                    disabled={!more.length}
                    onClick={() => setMore([])}
                  >
                    Clear selection
                  </button>
                </div>
                <div className="my-2 flex max-h-28 flex-wrap gap-3 overflow-auto">
                  {numbered
                    .filter(
                      ({ field }) =>
                        field.page === activePage &&
                        field.id !== selectedField.id,
                    )
                    .map(({ field, name }) => (
                      <label key={field.id} className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={more.includes(field.id)}
                          onChange={(e) =>
                            setMore(
                              e.target.checked
                                ? [...more, field.id]
                                : more.filter((id) => id !== field.id),
                            )
                          }
                        />
                        {name} {field.prefillKey || field.label || ""}
                      </label>
                    ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {operations.map((op) => (
                    <button
                      type="button"
                      className="rounded-lg border border-slate-200 px-2 py-1 font-semibold disabled:opacity-50"
                      key={op}
                      disabled={
                        op.startsWith("Distribute")
                          ? more.length < 2
                          : !more.length
                      }
                      onClick={() =>
                        setFields((current) =>
                          alignFields(current, selectedField, more, op),
                        )
                      }
                    >
                      {op}
                    </button>
                  ))}
                </div>
              </details>
            )}
          </div>

          {!preview && (
            <div className="panel rounded-[1.25rem] p-4 lg:hidden">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <label className="grid flex-1 gap-1.5">
                  <span className="text-[0.8125rem] font-semibold text-(--secondary)">
                    Selected signer
                  </span>
                  <select
                    aria-label="Selected signer"
                    className="field-input"
                    onChange={(event) =>
                      setSelectedSignerId(event.target.value)
                    }
                    value={selectedSignerId}
                  >
                    {signers.map((signer) => (
                      <option key={signer.id} value={signer.id}>
                        {signer.name}
                      </option>
                    ))}
                  </select>
                </label>
                {!template && (
                  <AddRecipientRole
                    envelopeId={envelopeId}
                    onAdded={onRoleAdded}
                    disabled={!canAddRole || isContinuing}
                  />
                )}
                <Button
                  className="min-h-12"
                  onClick={() => setIsMobileToolsOpen(true)}
                  ref={openMobileToolsRef}
                  type="button"
                  variant="secondary"
                >
                  Open field tools
                </Button>
              </div>
            </div>
          )}

          {/* Not a status region: the page has one, for "Saved". */}
          {((template && preview) || !template) && missingSignatureSigner && (
            <p className="notice notice-warning">
              Add a signature for {missingSignatureSigner.name} before
              continuing.
            </p>
          )}
          {choiceProblemMessage ? (
            <p aria-live="polite" className="notice notice-warning">
              {choiceProblemMessage}
            </p>
          ) : null}

          <div className="panel overflow-hidden rounded-xl">
            <div
              className={`relative overflow-auto p-3 sm:p-6 ${
                zoomLevel > DEFAULT_DOCUMENT_ZOOM_LEVEL && !armedTool
                  ? isDocumentPanning
                    ? "cursor-grabbing"
                    : "cursor-grab"
                  : ""
              }`}
              data-paper-grid
              onPointerCancel={endDocumentPan}
              onPointerDown={beginDocumentPan}
              onPointerMove={handleDocumentPanMove}
              onPointerUp={endDocumentPan}
              ref={paperGridRef}
            >
              <div
                className={`mx-auto ${zoomLevel > DEFAULT_DOCUMENT_ZOOM_LEVEL ? "w-full" : "flex justify-center"}`}
              >
                <div
                  className="relative overflow-hidden rounded-md bg-white shadow-[0_1px_2px_rgba(28,29,43,0.08),0_12px_32px_rgba(28,29,43,0.12)]"
                  style={{
                    width: `${zoomLevel * 100}%`,
                  }}
                >
                  <div
                    className="relative overflow-hidden"
                    data-field-viewport
                    onPointerDown={(event) =>
                      clearSelectedFieldFromViewportClick(
                        event,
                        armedTool,
                        setSelectedFieldId,
                      )
                    }
                    style={{
                      containerType: "inline-size",
                      aspectRatio: `${activePageRecord.widthPt} / ${activePageRecord.heightPt}`,
                    }}
                  >
                    <PdfPageCanvas
                      onDocument={setPdf}
                      onTextSamples={template?.word ? undefined : receiveText}
                      documentUrl={
                        isTemplate ? record.pdfUrl : preferredDocumentUrl
                      }
                      pageNumber={activePage}
                    />

                    {armedTool ? (
                      <button
                        aria-label={`Place ${getToolById(armedTool).label} on page ${activePage}`}
                        className="absolute inset-0 z-10 cursor-copy bg-transparent"
                        onClick={(event) =>
                          placeField(
                            event,
                            activePage,
                            armedTool,
                            fieldCounterRef,
                            selectedSignerId,
                            setArmedTool,
                            setFields,
                            setSelectedFieldId,
                            armedTool === "text" ? preset : undefined,
                          )
                        }
                        type="button"
                      >
                        <span className="sr-only">
                          Place {getToolById(armedTool).label} on the document
                          page
                        </span>
                      </button>
                    ) : null}

                    {!preview && snap && (
                      <div
                        className="pointer-events-none absolute inset-0 z-1"
                        style={{
                          backgroundImage:
                            "radial-gradient(#526ca555 0.7px, transparent 0.9px)",
                          backgroundSize:
                            600 / activePageRecord.widthPt +
                            "% " +
                            600 / activePageRecord.heightPt +
                            "%",
                        }}
                      />
                    )}
                    {!preview && fields.length === 0 ? (
                      <div className="absolute inset-0 z-1 flex items-center justify-center px-6">
                        <div className="max-w-[300px] rounded-[1.25rem] border-2 border-dashed border-(--border-strong) bg-white/92 px-6 py-7 text-center">
                          <p className="text-lg font-extrabold tracking-[-0.02em] text-(--fg)">
                            No fields placed yet
                          </p>
                          <p className="mt-2 text-sm leading-6 text-(--secondary)">
                            Pick a field, then click the page to place it for
                            the selected signer.
                          </p>
                        </div>
                      </div>
                    ) : null}

                    {preview ? (
                      <PreviewLayer
                        key={activePage}
                        fields={pageFields.filter(
                          (field) =>
                            !previewSigner ||
                            field.prefillKey ||
                            field.signerId === previewSigner,
                        )}
                        page={activePageRecord}
                        showGuides={showGuides}
                      />
                    ) : (
                      pageFields.map((field) => {
                        const signer =
                          signers.find(
                            (entry) => entry.id === field.signerId,
                          ) ?? signers[0];

                        return (
                          <InteractivePlacedField
                            pageWidth={activePageRecord.widthPt}
                            coordinateScale={1}
                            field={field}
                            isSelected={selectedField?.id === field.id}
                            guided={guidedSender?.id === field.id}
                            key={field.id}
                            label={
                              field.prefillKey
                                ? field.prefillValue?.trim() ||
                                  (/^Prefilled \d+$/i.test(field.prefillKey)
                                    ? "Prefilled"
                                    : field.prefillKey)
                                : field.type === "radio" && field.label
                                  ? `Radio button: ${field.label}`
                                  : field.type === "date" && field.dateFormat
                                    ? dateFormatLabels[field.dateFormat]
                                    : getFieldTool(field.type).placeholderLabel
                            }
                            onValue={
                              field.prefillKey
                                ? (value) =>
                                    setFields((current) =>
                                      setSenderVariableValue(
                                        current,
                                        field.prefillKey!,
                                        value,
                                      ),
                                    )
                                : undefined
                            }
                            onInteractionChange={(active) => {
                              setIsFieldInteracting(active);
                              if (!active && (snap || snapNearby)) {
                                setFields((prev) =>
                                  prev.map((f) => {
                                    if (f.id !== field.id) return f;
                                    const grid = snap
                                      ? moveFieldRect({
                                          rect: f,
                                          deltaX:
                                            (Math.round(
                                              (f.x * activePageRecord.widthPt) /
                                                6,
                                            ) *
                                              6) /
                                              activePageRecord.widthPt -
                                            f.x,
                                          deltaY:
                                            (Math.round(
                                              (f.y *
                                                activePageRecord.heightPt) /
                                                6,
                                            ) *
                                              6) /
                                              activePageRecord.heightPt -
                                            f.y,
                                        })
                                      : f;
                                    return {
                                      ...f,
                                      ...(snapNearby
                                        ? snapFieldToNearby(
                                            { ...f, ...grid },
                                            prev,
                                            activePageRecord,
                                          )
                                        : grid),
                                    };
                                  }),
                                );
                              }
                              if (!active)
                                setHistory((prev) =>
                                  prev.dragging
                                    ? { ...prev, dragging: false }
                                    : prev,
                                );
                            }}
                            onMove={(deltaX, deltaY) =>
                              moveField(field.id, deltaX, deltaY, setFields)
                            }
                            onResize={(corner, deltaX, deltaY) =>
                              resizeField(
                                field.id,
                                corner,
                                deltaX,
                                deltaY,
                                setFields,
                              )
                            }
                            onSelect={() => {
                              setArmedTool(null);
                              setSelectedSignerId(field.signerId);
                              setSelectedFieldId(field.id);
                            }}
                            signer={
                              field.prefillKey
                                ? {
                                    name: "Sender",
                                    color: "#017bc0",
                                    tint: field.prefillValue?.trim()
                                      ? "#ffffffed"
                                      : "#dff2ff",
                                  }
                                : signer
                            }
                          />
                        );
                      })
                    )}

                    {guidedSender && (
                      <FieldGuideMarker
                        key={guideTarget?.request}
                        field={guidedSender}
                      />
                    )}
                    {armedTool ? (
                      <div className="pointer-events-none absolute inset-x-4 bottom-4 z-11 rounded-2xl bg-white/95 px-4 py-3 shadow-(--shadow-lift) ring-1 ring-[rgb(var(--accent-rgb)/0.18)] sm:inset-x-6 sm:bottom-6">
                        <p className="text-[0.8125rem] font-bold text-(--accent-ink)">
                          Ready to place
                        </p>
                        <p className="mt-1 text-sm text-(--secondary)">
                          Click the page to place{" "}
                          <span className="font-semibold text-(--fg)">
                            {getToolById(armedTool).label}
                          </span>{" "}
                          for{" "}
                          <span className="font-semibold text-(--fg)">
                            {armedTool === "sender-prefill"
                              ? "the sender"
                              : selectedSigner.name}
                          </span>
                          .
                        </p>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {!preview && (
            <>
              {selectedField && fieldEditorActions ? (
                <div className="panel rounded-[1.25rem] p-4 lg:hidden">
                  <FieldEditor
                    {...fieldEditorActions}
                    field={selectedField}
                    groupSize={selectedGroupSize}
                    key={selectedField.id}
                    signers={signers}
                  />
                </div>
              ) : null}

              <div className="grid gap-4 lg:hidden">
                <div className="flex flex-col">{rail}</div>
                {fields.some((f) => f.prefillKey) && (
                  <div className="panel rounded-2xl p-3">
                    <SenderFieldList
                      fields={fields}
                      activeKey={
                        selectedField?.prefillKey
                          ? senderVariableKey(selectedField.prefillKey)
                          : undefined
                      }
                      template={isTemplate}
                      onJump={jumpToField}
                      onValue={(key, value) =>
                        setFields((current) =>
                          setSenderVariableValue(current, key, value),
                        )
                      }
                    />
                  </div>
                )}
                <FieldDirectory fields={fields} onSelect={jumpToField} />{" "}
                <SelectedSignerPanel
                  armedTool={armedTool}
                  selectedSigner={selectedSigner}
                />
              </div>
            </>
          )}
        </section>

        {(!preview || (!isTemplate && record.status === "draft")) && (
          <aside className="min-w-0">
            <div
              className={
                preview
                  ? ""
                  : "lg:sticky lg:top-[9rem] lg:flex lg:h-[calc(100dvh-9rem)] lg:min-h-0 lg:flex-col lg:gap-3 lg:py-3 lg:pr-3"
              }
            >
              {!isTemplate && record.status === "draft" && (
                <DocumentAssistant
                  open={assistantOpen}
                  onOpenChange={setAssistantOpen}
                  docked={!preview}
                  fields={fields}
                  scope={{ kind: "draft", id: envelopeId }}
                  disabled={isContinuing || saveState !== "saved"}
                  onApply={(changes) => {
                    setFields((current) =>
                      changes.reduce(
                        (next, change) =>
                          setSenderVariableValue(
                            next,
                            change.key,
                            change.value,
                          ),
                        current,
                      ),
                    );
                    setPreview(false);
                    const first = fields.find(
                      (field) =>
                        field.prefillKey &&
                        senderVariableKey(field.prefillKey) === changes[0]?.key,
                    );
                    if (first) jumpToField(first);
                  }}
                />
              )}
              {!preview && (
                <div
                  className={
                    "hidden min-h-0 flex-1 flex-col gap-3 " +
                    (assistantOpen && !isTemplate && record.status === "draft"
                      ? ""
                      : "lg:flex")
                  }
                >
                  {selectedField && (
                    <div className="panel flex gap-1 rounded-xl p-1 text-sm font-bold">
                      {["Settings", "Pages"].map((label, i) => (
                        <button
                          key={label}
                          type="button"
                          className={
                            "flex-1 cursor-pointer rounded-lg py-2 " +
                            (showPages === !!i
                              ? "bg-(--accent-softer) text-(--accent-ink)"
                              : "text-(--secondary)")
                          }
                          aria-pressed={showPages === !!i}
                          onClick={() => setShowPages(!!i)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                  {selectedField && fieldEditorActions && !showPages ? (
                    <section
                      className="panel min-h-0 overflow-y-auto rounded-2xl p-3"
                      key={selectedField.id}
                    >
                      <FieldEditor
                        {...fieldEditorActions}
                        field={selectedField}
                        groupSize={selectedGroupSize}
                        signers={signers}
                      />
                    </section>
                  ) : (
                    rail
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {isMobileToolsOpen ? (
        <MobileFieldToolsSheet
          armedTool={armedTool}
          onClose={() => setIsMobileToolsOpen(false)}
          onSelectTool={(tool) =>
            handleToolSelect(
              tool,
              setArmedTool,
              setSelectedFieldId,
              setIsMobileToolsOpen,
            )
          }
          returnFocusRef={openMobileToolsRef}
        />
      ) : null}
    </CanvasShell>
  );
}

const fieldToolIcons: Record<FieldToolId, LucideIcon> = {
  checkbox: SquareCheckIcon,
  date: CalendarIcon,
  dropdown: SquareChevronDownIcon,
  initials: CaseSensitiveIcon,
  name: UserRoundIcon,
  number: HashIcon,
  radio: CircleDotIcon,
  signature: SignatureIcon,
  text: TypeIcon,
  "sender-prefill": TypeIcon,
  "yes-no": MessageCircleQuestionMarkIcon,
};

type MobileFieldToolsSheetProps = {
  armedTool: FieldToolId | null;
  onClose: () => void;
  onSelectTool: (tool: FieldToolId) => void;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
};

/**
 * The phone-sized list of field tools, shown over the editor. It is a modal
 * dialog: focus moves into it when it opens, stays inside it while it is
 * open, and goes back to "Open field tools" when it closes. Escape closes it
 * like Done does, leaving the chosen tool as it was. It is never taller than
 * the screen: Done stays at the top and the tools scroll beneath it.
 */
function MobileFieldToolsSheet({
  armedTool,
  onClose,
  onSelectTool,
  returnFocusRef,
}: MobileFieldToolsSheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const returnFocusTo = returnFocusRef.current;

    doneRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== "Tab" || !sheetRef.current) {
        return;
      }

      const focusable = Array.from(
        sheetRef.current.querySelectorAll<HTMLElement>(
          "button:not([disabled])",
        ),
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (!first || !last) {
        return;
      }

      const active = document.activeElement;
      const isInside = sheetRef.current.contains(active);

      if (event.shiftKey && (active === first || !isInside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !isInside)) {
        event.preventDefault();
        first.focus();
      }
    }

    // The sheet is hidden (lg:hidden) on the desktop layout but would stay
    // mounted, its listener still catching Tab and Escape. So it closes when
    // the window grows to that layout.
    const desktopLayout = window.matchMedia("(min-width: 64rem)");

    function handleLayoutChange(event: MediaQueryListEvent) {
      if (event.matches) {
        onCloseRef.current();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    desktopLayout.addEventListener("change", handleLayoutChange);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      desktopLayout.removeEventListener("change", handleLayoutChange);
      returnFocusTo?.focus();
    };
  }, [returnFocusRef]);

  return (
    <div className="fixed inset-0 z-40 lg:hidden">
      <button
        aria-label="Close field tools"
        className="absolute inset-0 bg-[rgba(28,29,43,0.32)]"
        onClick={onClose}
        tabIndex={-1}
        type="button"
      />
      <div
        aria-label="Field tools"
        aria-modal="true"
        className="absolute inset-x-0 bottom-0 flex max-h-[calc(100dvh-1rem)] flex-col rounded-t-[1.75rem] bg-white pt-5 shadow-[0_-24px_60px_rgba(28,29,43,0.18)]"
        ref={sheetRef}
        role="dialog"
      >
        <div className="shrink-0 px-4 pb-4">
          <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-(--surface-strong)" />
          <div className="flex items-center justify-between">
            <p className="section-eyebrow">Fields</p>
            <button
              className="min-h-11 px-2 text-sm font-bold text-(--accent-ink)"
              onClick={onClose}
              ref={doneRef}
              type="button"
            >
              Done
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="grid gap-2 sm:grid-cols-2">
            {fieldTools.map((tool) => (
              <FieldToolButton
                isActive={armedTool === tool.id}
                key={`mobile-${tool.id}`}
                onSelect={() => onSelectTool(tool.id)}
                tool={tool}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function FieldToolButton({ isActive, onSelect, tool }: FieldToolButtonProps) {
  const Icon = fieldToolIcons[tool.id];

  return (
    <button
      aria-label={tool.label}
      aria-pressed={isActive}
      className={`${tool.id === "sender-prefill" ? "col-span-2" : ""} flex min-h-10 items-center gap-1 rounded-lg px-1.5 text-left text-xs font-bold transition ${
        isActive
          ? "bg-(--accent) text-white shadow-(--shadow-sm)"
          : "bg-(--surface) text-(--fg) hover:bg-(--accent-softer) hover:text-(--accent-ink)"
      }`}
      onClick={onSelect}
      type="button"
    >
      <span
        aria-hidden="true"
        className={`inline-flex size-6 shrink-0 items-center justify-center rounded-md ${
          isActive ? "bg-white/20 text-white" : "bg-white text-(--accent)"
        }`}
      >
        <Icon className="size-4" strokeWidth={2.2} />
      </span>
      <span className="flex-1">{tool.label}</span>
    </button>
  );
}

function SignerCard({
  fieldCount,
  hasSignatureField,
  isActive,
  onSelect,
  signer,
}: SignerCardProps) {
  return (
    <button
      aria-pressed={isActive}
      className={`w-full rounded-[0.875rem] px-3 py-3 text-left transition ${
        isActive
          ? "bg-(--accent-softer) ring-2 ring-(--accent)"
          : "bg-(--surface) hover:bg-(--accent-softer)"
      }`}
      onClick={onSelect}
      type="button"
    >
      <div className="flex items-start gap-3">
        <span
          className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full text-[0.8125rem] font-bold"
          style={{
            backgroundColor: signer.tint,
            color: signer.color,
          }}
        >
          {getInitials(signer.name, { max: 4 })}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-(--fg)">
            {signer.name}
          </p>
          <p className="mt-0.5 text-xs text-(--secondary)">
            {fieldCount} field{fieldCount === 1 ? "" : "s"} placed
          </p>
          <p
            className={`mt-1.5 text-xs font-bold ${
              hasSignatureField ? "text-(--success)" : "text-(--danger)"
            }`}
          >
            {hasSignatureField ? "Signature ready" : "Signature needed"}
          </p>
        </div>
      </div>
    </button>
  );
}

function SelectedSignerPanel({
  armedTool,
  selectedSigner,
}: {
  armedTool: FieldToolId | null;
  selectedSigner: PrepareShellSigner;
}) {
  const activeTool = armedTool ? getToolById(armedTool) : null;

  return (
    <section className="panel space-y-3 rounded-[1.25rem] p-4">
      <p className="section-eyebrow px-1">Selected signer</p>
      <div className="flex items-center gap-3 px-1">
        <span
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold"
          style={{
            backgroundColor: selectedSigner.tint,
            color: selectedSigner.color,
          }}
        >
          {getInitials(selectedSigner.name, { max: 4 })}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-(--fg)">
            {selectedSigner.name}
          </p>
          <p className="mt-0.5 text-[0.8125rem] text-(--secondary)">
            {activeTool
              ? `Placing ${activeTool.label.toLowerCase()}`
              : "New fields will be assigned here"}
          </p>
        </div>
      </div>
    </section>
  );
}

function SaveStatusIndicator({
  onRetrySave,
  saveError,
  saveState,
}: {
  onRetrySave: () => void;
  saveError: string | null;
  saveState: SaveState;
}) {
  const isError = saveState === "error" && saveError;
  const isSaving = saveState === "saving";

  return (
    <div
      aria-live="polite"
      className={`inline-flex min-h-10 items-center gap-2.5 rounded-full px-3.5 py-1.5 text-[0.8125rem] ${
        isError ? "bg-(--danger-soft)" : "bg-(--surface)"
      }`}
      role={isError ? "alert" : "status"}
    >
      <span
        aria-hidden="true"
        className={`inline-flex size-5 items-center justify-center rounded-full ${
          isError
            ? "bg-white text-(--danger)"
            : isSaving
              ? "text-(--secondary)"
              : "bg-(--success-soft) text-(--success)"
        }`}
      >
        {isError ? (
          <span className="text-[13px] font-bold leading-none">!</span>
        ) : isSaving ? (
          <span className="size-3.5 animate-spin rounded-full border-2 border-(--border-strong) border-t-(--accent)" />
        ) : (
          <svg
            aria-hidden="true"
            className="size-3.5"
            fill="none"
            viewBox="0 0 16 16"
          >
            <path
              d="M3.5 8.5 6.5 11.5 12.5 4.5"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
            />
          </svg>
        )}
      </span>
      <div className="min-w-0">
        <p className="font-bold text-(--fg)">
          {isError ? "Save failed" : isSaving ? "Saving..." : "Saved"}
        </p>
        {saveError ? (
          <p className="truncate text-xs text-(--danger)">{saveError}</p>
        ) : null}
      </div>
      {isError ? (
        <button
          className="btn-quiet btn-quiet-danger min-h-8 px-3 text-xs"
          onClick={onRetrySave}
          type="button"
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}

function FieldDirectory({
  fields,
  onSelect,
}: {
  fields: PrepareField[];
  onSelect: (field: PrepareField) => void;
}) {
  if (!fields.length) return null;
  return (
    <details className="panel rounded-[1.25rem] p-4">
      <summary className="cursor-pointer text-sm font-bold">
        All fields ({fields.length})
      </summary>
      <div className="mt-2 max-h-64 overflow-auto">
        {numberedFields(fields).map(({ field, name }) => (
          <button
            key={field.id}
            type="button"
            className="flex w-full justify-between gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-(--page)"
            onClick={() => onSelect(field)}
          >
            <span className={field.prefillKey ? "text-sky-700" : ""}>
              {field.prefillKey || field.label || name}
            </span>
            <span>p. {field.page}</span>
          </button>
        ))}
      </div>
    </details>
  );
}

function FieldEditor({
  nearby,
  readingStyles,
  fieldName,
  page,
  onFormat,
  onValue,
  isTemplate,
  field,
  groupSize,
  onAddCheckbox,
  onAddRadioButton,
  onDelete,
  onSetDateFormat,
  onSetLabel,
  onSetPrefillKey,
  onConvertPrefill,
  variableNames,
  onSetOptions,
  onSetRequired,
  onSetSelection,
  onSignerChange,
  signers,
}: FieldEditorProps) {
  const isCheckboxGroup = isGroupedCheckbox(field);
  // A checkbox group's rule says whether an answer is needed.
  const isOptionalField =
    canBeOptional(field.type) && !isCheckboxGroup && !field.prefillKey;
  const [variableDraft, setVariableDraft] = useState<string | null>(null);
  // What is being typed, kept as typed. The field itself holds the tidied
  // value, and saving hands that back; without a copy of its own the box
  // would lose a trailing space or an empty line in mid-thought. The editor
  // is keyed by field, so these start again for each one.
  const [labelDraft, setLabelDraft] = useState(field.label ?? "");
  const [optionsDraft, setOptionsDraft] = useState(
    (field.options ?? []).join("\n"),
  );
  const optionCount = field.options?.length ?? 0;
  // The editor is on the page twice, once for narrow screens and once in
  // the side panel, and only one of the two is typed in. What the other
  // holds goes stale, so each shows its own text only while that still
  // stands for the saved value. Otherwise, after the window changes width,
  // typing would put the stale text back over what was saved.
  const shownLabel = labelTextToShow(labelDraft, field.label);
  const shownOptions = optionsTextToShow(optionsDraft, field.options);
  // For the same reason its inputs cannot share fixed ids.
  const editorId = useId();
  const optionsId = `${editorId}-options`;
  const labelId = `${editorId}-label`;
  const selectionId = `${editorId}-selection`;
  const selectionRule = field.selectionRule ?? "at_least";
  const selectionCount = field.selectionCount ?? 1;
  // Never offered more boxes than the group has, but the saved number
  // stays listed after a box is deleted, so the sender sees it.
  const countChoices = Array.from(
    {
      length: Math.min(
        MAX_CHECKBOX_GROUP_BOXES,
        Math.max(groupSize, selectionCount),
      ),
    },
    (_, index) => index + 1,
  );
  const selectionTooHigh =
    isCheckboxGroup &&
    selectionRule !== "at_most" &&
    selectionBounds(selectionRule, selectionCount, groupSize).min > groupSize;

  return (
    <section aria-label="Field settings" role="region">
      <div className="px-1">
        <p className="section-eyebrow">Field settings</p>
        <p className="mt-1 text-base font-extrabold text-(--fg)">{fieldName}</p>
      </div>

      <div className="mt-4 space-y-4">
        {isOptionalField ? (
          <div>
            <p className="px-1 text-[0.8125rem] font-semibold text-(--secondary)">
              {field.type === "radio" ? "Required (whole group)" : "Required"}
            </p>
            <div className="segmented mt-2 flex w-full">
              {[
                {
                  label: "Required",
                  value: true,
                },
                {
                  label: "Optional",
                  value: false,
                },
              ].map((option) => (
                <button
                  aria-pressed={field.required === option.value}
                  className="segmented-item flex-1"
                  key={option.label}
                  onClick={() => onSetRequired(option.value)}
                  type="button"
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {field.type === "signature" && (
          <p className="rounded-lg bg-indigo-50 p-2 text-sm font-semibold text-indigo-900">
            Signature · Always required
          </p>
        )}
        {field.type === "text" ? (
          <div className="rounded-xl border border-sky-200 p-3">
            <p className="text-sm font-bold">Who fills this field?</p>
            <div className="segmented mt-2 flex">
              <button
                type="button"
                className="segmented-item flex-1"
                aria-pressed={!field.prefillKey}
                onClick={() => {
                  setVariableDraft(null);
                  if (field.prefillKey) onConvertPrefill(false);
                }}
              >
                Signer
              </button>
              <button
                type="button"
                className="segmented-item flex-1"
                aria-pressed={Boolean(field.prefillKey)}
                onClick={() => {
                  if (!field.prefillKey) {
                    setVariableDraft(null);
                    onConvertPrefill(true);
                  }
                }}
              >
                Sender
              </button>
            </div>
            {field.prefillKey ? (
              <div className="mt-3">
                <label
                  className="text-sm font-semibold"
                  htmlFor={`${editorId}-variable`}
                >
                  Saved field name
                </label>
                <input
                  id={`${editorId}-variable`}
                  list={`${editorId}-variables`}
                  className="field-input mt-2"
                  maxLength={100}
                  placeholder="e.g. Employee name"
                  value={variableDraft ?? field.prefillKey}
                  onChange={(event) => setVariableDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      if (isNamedSenderVariable(variableDraft?.trim())) {
                        onSetPrefillKey(variableDraft!);
                        setVariableDraft(null);
                      }
                    }
                  }}
                />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="btn-quiet text-xs font-bold"
                    disabled={
                      !isNamedSenderVariable(variableDraft?.trim()) ||
                      variableDraft?.trim() === field.prefillKey
                    }
                    onClick={() => {
                      if (
                        variableDraft &&
                        isNamedSenderVariable(variableDraft)
                      ) {
                        onSetPrefillKey(variableDraft);
                        setVariableDraft(null);
                      }
                    }}
                  >
                    Save field name
                  </button>
                  <span className="text-xs font-semibold text-(--secondary)">
                    {isNamedSenderVariable(field.prefillKey)
                      ? "Linked field"
                      : "Manual field"}
                  </span>
                </div>
                <datalist id={`${editorId}-variables`}>
                  {variableNames.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                <p className="mt-2 text-xs text-(--secondary)">
                  Reuse a field name to update every linked box at once.
                  Recipients cannot edit sender values.
                </p>
              </div>
            ) : null}
          </div>
        ) : null}
        {field.prefillKey && (
          <label className="block text-sm font-bold">
            {isTemplate ? "Default text" : "Sender text"}
            <textarea
              className="field-input mt-2 resize-y font-normal"
              maxLength={5000}
              rows={2}
              value={field.prefillValue ?? ""}
              placeholder={
                isTemplate ? "Leave blank to fill later" : "Enter text"
              }
              onChange={(event) => onValue(event.target.value)}
            />
          </label>
        )}
        {field.prefillKey && (
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-(--secondary)">
            <button
              type="button"
              disabled={!nearby}
              className="btn-quiet text-xs disabled:opacity-60"
              aria-pressed={!!field.textStyle?.matchDocument && !!nearby}
              onClick={() => {
                if (nearby)
                  onFormat({ textStyle: matchStyle(field.textStyle, nearby) });
              }}
            >
              Match document
            </button>
            <span>
              {readingStyles
                ? "Reading text…"
                : !nearby
                  ? "No nearby text"
                  : field.textStyle?.matchDocument
                    ? "Auto · " + nearby.style.font
                    : nearby.style.font + " · " + nearby.style.size + " pt"}
            </span>
          </div>
        )}
        <FieldAppearance field={field} page={page} onChange={onFormat} />
        {!field.prefillKey ? (
          <div>
            <p className="px-1 text-[0.8125rem] font-semibold text-(--secondary)">
              Assigned to
            </p>
            <div className="mt-2 grid gap-2">
              {signers.map((signer) => {
                const isAssigned = field.signerId === signer.id;

                return (
                  <button
                    aria-pressed={isAssigned}
                    className={`flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-left text-sm font-bold transition ${
                      isAssigned
                        ? "bg-(--accent-softer) text-(--fg) ring-2 ring-(--accent)"
                        : "bg-(--surface) text-(--fg) hover:bg-(--accent-softer)"
                    }`}
                    key={signer.id}
                    onClick={() => onSignerChange(signer.id)}
                    type="button"
                  >
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: signer.color }}
                    />
                    <span className="truncate">{signer.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {field.type === "dropdown" ? (
          <div>
            <label
              className="block px-1 text-[0.8125rem] font-semibold text-(--secondary)"
              htmlFor={optionsId}
            >
              Choices
            </label>
            <textarea
              aria-describedby={`${optionsId}-help`}
              className="field-input mt-2 min-h-32 resize-y leading-6"
              id={optionsId}
              onChange={(event) => {
                setOptionsDraft(event.target.value);
                onSetOptions(parseOptionLines(event.target.value));
              }}
              placeholder={"Yes\nNo\nNot sure"}
              spellCheck={false}
              value={shownOptions}
            />
            <p
              className={`mt-1.5 px-1 text-xs leading-5 ${
                optionCount < 2
                  ? "font-semibold text-(--warning)"
                  : "text-(--tertiary)"
              }`}
              id={`${optionsId}-help`}
            >
              {optionCount < 2
                ? "One choice per line. Add at least two."
                : `One choice per line. ${String(optionCount)} of up to ${String(MAX_FIELD_OPTIONS)}. The signer picks one.`}
            </p>
          </div>
        ) : null}

        {field.type === "radio" ? (
          <div>
            <label
              className="block px-1 text-[0.8125rem] font-semibold text-(--secondary)"
              htmlFor={labelId}
            >
              What this button means
            </label>
            <input
              aria-describedby={`${labelId}-help`}
              className="field-input mt-2"
              id={labelId}
              maxLength={MAX_FIELD_OPTION_LENGTH}
              onChange={(event) => {
                setLabelDraft(event.target.value);
                onSetLabel(
                  toWellFormedText(event.target.value).trim() || undefined,
                );
              }}
              placeholder="Yes"
              value={shownLabel}
            />
            <p
              className={`mt-1.5 px-1 text-xs leading-5 ${
                groupSize < 2
                  ? "font-semibold text-(--warning)"
                  : "text-(--tertiary)"
              }`}
              id={`${labelId}-help`}
            >
              {groupSize < 2
                ? "A radio button needs at least one more in its group."
                : `${String(groupSize)} buttons in this group. The signer picks one.`}
            </p>
            <button
              className="btn-quiet mt-2 w-full"
              disabled={groupSize >= MAX_RADIO_GROUP_BUTTONS}
              onClick={onAddRadioButton}
              type="button"
            >
              + Add a button to this group
            </button>
          </div>
        ) : null}

        {field.type === "checkbox" && isCheckboxGroup ? (
          <div>
            <label
              className="block px-1 text-[0.8125rem] font-semibold text-(--secondary)"
              htmlFor={selectionId}
            >
              The signer ticks
            </label>
            <div className="mt-2 flex gap-2">
              <select
                aria-describedby={`${selectionId}-help`}
                className="field-input min-w-0 flex-1"
                id={selectionId}
                onChange={(event) =>
                  onSetSelection(
                    event.target.value as SelectionRule,
                    selectionCount,
                  )
                }
                value={selectionRule}
              >
                <option value="at_least">At least</option>
                <option value="at_most">At most</option>
                <option value="exactly">Exactly</option>
                <option value="all">Every box</option>
              </select>
              {selectionRule === "all" ? null : (
                <select
                  aria-label="Number of boxes"
                  className="field-input w-20"
                  onChange={(event) =>
                    onSetSelection(selectionRule, Number(event.target.value))
                  }
                  value={selectionCount}
                >
                  {countChoices.map((count) => (
                    <option key={count} value={count}>
                      {count}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <p
              className={`mt-1.5 px-1 text-xs leading-5 ${
                groupSize < 2 || selectionTooHigh
                  ? "font-semibold text-(--warning)"
                  : "text-(--tertiary)"
              }`}
              id={`${selectionId}-help`}
            >
              {groupSize < 2
                ? "A checkbox group needs at least one more box."
                : selectionTooHigh
                  ? `This group has only ${String(groupSize)} boxes. Add boxes, or lower the number.`
                  : `${String(groupSize)} boxes in this group. ${describeSelectionRule(selectionRule, selectionCount)}.`}
            </p>
            <button
              className="btn-quiet mt-2 w-full"
              disabled={groupSize >= MAX_CHECKBOX_GROUP_BOXES}
              onClick={onAddCheckbox}
              type="button"
            >
              + Add a box to this group
            </button>
          </div>
        ) : null}

        {field.type === "checkbox" && !isCheckboxGroup ? (
          <div>
            <button
              className="btn-quiet w-full"
              onClick={onAddCheckbox}
              type="button"
            >
              + Add a box to make a group
            </button>
            <p className="mt-1.5 px-1 text-xs leading-5 text-(--tertiary)">
              In a group, the signer ticks at least, at most or exactly a number
              of boxes, or every box.
            </p>
          </div>
        ) : null}

        {field.type === "date" ? (
          <div>
            <p className="px-1 text-[0.8125rem] font-semibold text-(--secondary)">
              Stamps
            </p>
            <div className="segmented mt-2 flex w-full">
              {dateFormats.map((format) => (
                <button
                  aria-pressed={(field.dateFormat ?? "date") === format}
                  className="segmented-item flex-auto px-2.5 whitespace-nowrap"
                  key={format}
                  onClick={() => onSetDateFormat(format)}
                  type="button"
                >
                  {dateFormatLabels[format]}
                </button>
              ))}
            </div>
            <p className="mt-1.5 px-1 text-xs leading-5 text-(--tertiary)">
              Filled in when the signer signs, in their time zone. For example:{" "}
              {formatSigningDate(
                Date.UTC(2026, 10, 19, 14, 30),
                0,
                field.dateFormat,
              )}
            </p>
          </div>
        ) : null}

        <Button
          className="w-full bg-(--danger-soft) text-(--danger) hover:bg-[#fbd9d6]"
          onClick={onDelete}
          type="button"
          variant="ghost"
        >
          Delete
        </Button>
      </div>
    </section>
  );
}

function handleToolSelect(
  tool: FieldToolId,
  setArmedTool: Dispatch<SetStateAction<FieldToolId | null>>,
  setSelectedFieldId: Dispatch<SetStateAction<string | null>>,
  setIsMobileToolsOpen: Dispatch<SetStateAction<boolean>>,
) {
  setSelectedFieldId(null);
  setArmedTool((currentTool) => (currentTool === tool ? null : tool));
  setIsMobileToolsOpen(false);
}

function placeField(
  event: MouseEvent<HTMLButtonElement>,
  activePage: number,
  armedTool: FieldToolId,
  fieldCounterRef: MutableRefObject<number>,
  selectedSignerId: string,
  setArmedTool: Dispatch<SetStateAction<FieldToolId | null>>,
  setFields: Dispatch<SetStateAction<PrepareField[]>>,
  setSelectedFieldId: Dispatch<SetStateAction<string | null>>,
  preset?: Partial<PrepareField>,
) {
  const pageRect = event.currentTarget.getBoundingClientRect();
  const tool = getToolById(armedTool);
  const nextRect = placeFieldAtViewportPoint({
    clientX: event.clientX - pageRect.left,
    clientY: event.clientY - pageRect.top,
    fieldHeight: tool.defaultHeight,
    fieldWidth: tool.defaultWidth,
    viewportHeight: pageRect.height,
    viewportWidth: pageRect.width,
  });

  fieldCounterRef.current += 1;
  const nextField: PrepareField = {
    ...nextRect,
    // A radio button starts a group of its own; more are added from the
    // inspector.
    groupId: tool.type === "radio" ? newLocalId() : undefined,
    id:
      typeof window !== "undefined" && "crypto" in window
        ? window.crypto.randomUUID()
        : `field-${fieldCounterRef.current}`,
    label: tool.type === "radio" ? "Option 1" : undefined,
    textStyle:
      tool.id === "sender-prefill"
        ? { ...initialStyle("text"), matchDocument: true }
        : undefined,
    pendingMatch: tool.id === "sender-prefill" ? "place" : undefined,
    prefillValue: tool.id === "sender-prefill" ? "" : undefined,
    options: tool.type === "dropdown" ? [] : undefined,
    page: activePage,
    // Text, number and checkbox fields start optional; a dropdown or a
    // group of radio buttons is usually a question that needs an answer.
    required:
      tool.type === "text" || tool.type === "number" || tool.type === "checkbox"
        ? false
        : true,
    signerId: selectedSignerId,
    type: tool.type,
    ...(preset
      ? {
          ...preset,
          width: Math.min(preset.width ?? nextRect.width, 1 - nextRect.x),
          height: Math.min(preset.height ?? nextRect.height, 1 - nextRect.y),
        }
      : {}),
  };

  const placed =
    tool.id === "yes-no"
      ? buildYesNoQuestion(nextField, fieldCounterRef)
      : [nextField];

  releaseStaleFocusForCanvas(document.activeElement);
  setFields((currentFields) => [
    ...currentFields,
    ...(tool.id === "sender-prefill"
      ? [{ ...nextField, prefillKey: nextPrefill(currentFields) }]
      : placed),
  ]);
  setSelectedFieldId(nextField.id);
  setArmedTool(null);
}

/**
 * A Yes/No question: two radio buttons in one group, "Yes" where the sender
 * clicked and "No" beside it (or below or above it near the page's edge).
 * It is required, so the signer must pick exactly one.
 */
function buildYesNoQuestion(
  yes: PrepareField,
  fieldCounterRef: MutableRefObject<number>,
): PrepareField[] {
  fieldCounterRef.current += 1;

  return [
    { ...yes, label: "Yes", required: true },
    {
      ...yes,
      ...placeNoButton(yes),
      id:
        typeof window !== "undefined" && "crypto" in window
          ? window.crypto.randomUUID()
          : `field-${fieldCounterRef.current}`,
      label: "No",
      required: true,
    },
  ];
}

function reassignField(
  fieldId: string,
  signerId: string,
  setFields: Dispatch<SetStateAction<PrepareField[]>>,
) {
  setFields((currentFields) => {
    const target = currentFields.find((field) => field.id === fieldId);

    // The buttons of a radio group are answered by one person.
    return currentFields.map((field) =>
      target && isSameChoice(target, field) ? { ...field, signerId } : field,
    );
  });
}

function updateField(
  fieldId: string,
  patch: Pick<
    Partial<PrepareField>,
    "label" | "options" | "textStyle" | "width" | "height" | "x" | "y"
  >,
  setFields: Dispatch<SetStateAction<PrepareField[]>>,
) {
  setFields((currentFields) =>
    currentFields.map((field) =>
      field.id === fieldId ? { ...field, ...patch } : field,
    ),
  );
}

// A date with the time is long, so its box is widened to fit it.
const DATE_TIME_MIN_WIDTH = 0.34;

function setDateFormat(
  fieldId: string,
  dateFormat: DateFormat,
  setFields: Dispatch<SetStateAction<PrepareField[]>>,
) {
  setFields((currentFields) =>
    currentFields.map((field) => {
      if (field.id !== fieldId || field.type !== "date") {
        return field;
      }

      const width =
        dateFormat === "date_time"
          ? Math.min(1, Math.max(field.width, DATE_TIME_MIN_WIDTH))
          : field.width;

      return {
        ...field,
        dateFormat: dateFormat === "date" ? undefined : dateFormat,
        width,
        x: Math.min(field.x, 1 - width),
      };
    }),
  );
}

/**
 * Adds a checkbox just below this one, in the same group. A checkbox on its
 * own starts a group, asking for at least one ticked box.
 */
function addCheckboxToGroup(
  fieldId: string,
  setFields: Dispatch<SetStateAction<PrepareField[]>>,
  setSelectedFieldId: Dispatch<SetStateAction<string | null>>,
) {
  const nextId = newLocalId();
  const newGroupId = newLocalId();

  setFields((currentFields) => {
    const found = currentFields.find((field) => field.id === fieldId);

    if (
      !found ||
      found.type !== "checkbox" ||
      currentFields.some((field) => field.id === nextId)
    ) {
      return currentFields;
    }

    const source: PrepareField = found.groupId
      ? found
      : {
          ...found,
          groupId: newGroupId,
          required: true,
          selectionCount: 1,
          selectionRule: "at_least",
        };
    const group = currentFields.filter((field) => isSameChoice(found, field));

    if (group.length >= MAX_CHECKBOX_GROUP_BOXES) {
      return currentFields;
    }

    // Below the lowest box of the group on this page, or as low as the page
    // allows.
    const lowest = group
      .filter((field) => field.page === source.page)
      .reduce((bottom, field) => Math.max(bottom, field.y), source.y);

    return [
      ...currentFields.map((field) => (field.id === fieldId ? source : field)),
      {
        ...source,
        id: nextId,
        label: undefined,
        y: Math.min(1 - source.height, lowest + source.height * 1.6),
      },
    ];
  });
  setSelectedFieldId(nextId);
}

/** Sets how many boxes of this checkbox's group the signer must tick. */
function setCheckboxSelection(
  fieldId: string,
  rule: SelectionRule,
  count: number,
  setFields: Dispatch<SetStateAction<PrepareField[]>>,
) {
  setFields((currentFields) => {
    const target = currentFields.find((field) => field.id === fieldId);

    if (!target || !isGroupedCheckbox(target)) {
      return currentFields;
    }

    return currentFields.map((field) =>
      isSameChoice(target, field)
        ? {
            ...field,
            required: selectionRuleNeedsAnswer(rule),
            selectionCount: rule === "all" ? undefined : count,
            selectionRule: rule,
          }
        : field,
    );
  });
}

/** Adds a radio button just below this one, in the same group. */
function addRadioButton(
  fieldId: string,
  setFields: Dispatch<SetStateAction<PrepareField[]>>,
  setSelectedFieldId: Dispatch<SetStateAction<string | null>>,
) {
  const nextId = newLocalId();

  setFields((currentFields) => {
    const source = currentFields.find((field) => field.id === fieldId);

    if (!source || source.type !== "radio" || !source.groupId) {
      return currentFields;
    }

    const group = currentFields.filter((field) => isSameChoice(source, field));

    if (
      group.length >= MAX_RADIO_GROUP_BUTTONS ||
      currentFields.some((field) => field.id === nextId)
    ) {
      return currentFields;
    }

    // Below the lowest button of the group on this page, or as low as the
    // page allows.
    const lowest = group
      .filter((field) => field.page === source.page)
      .reduce((bottom, field) => Math.max(bottom, field.y), source.y);

    return [
      ...currentFields,
      {
        ...source,
        id: nextId,
        label: `Option ${String(group.length + 1)}`,
        y: Math.min(1 - source.height, lowest + source.height * 1.6),
      },
    ];
  });
  setSelectedFieldId(nextId);
}

function moveField(
  fieldId: string,
  deltaX: number,
  deltaY: number,
  setFields: Dispatch<SetStateAction<PrepareField[]>>,
) {
  if (deltaX === 0 && deltaY === 0) {
    return;
  }

  setFields((currentFields) =>
    currentFields.map((field) =>
      field.id === fieldId
        ? {
            ...field,
            ...moveFieldRect({
              deltaX,
              deltaY,
              rect: field,
            }),
          }
        : field,
    ),
  );
}

function resizeField(
  fieldId: string,
  corner: FieldResizeHandle,
  deltaX: number,
  deltaY: number,
  setFields: Dispatch<SetStateAction<PrepareField[]>>,
) {
  if (deltaX === 0 && deltaY === 0) {
    return;
  }

  setFields((currentFields) =>
    currentFields.map((field) => {
      if (field.id !== fieldId) {
        return field;
      }

      const tool = getFieldTool(field.type);
      const resizedRect = resizeFieldRectFromHandle({
        corner,
        deltaX,
        deltaY,
        minHeight: tool.minHeight,
        minWidth: tool.minWidth,
        rect: field,
      });

      return {
        ...field,
        ...resizedRect,
        ...(field.prefillKey
          ? {
              textStyle: {
                ...(field.textStyle ?? initialStyle("text")),
                autoSize: false,
              },
            }
          : {}),
      };
    }),
  );
}

function setFieldRequired(
  fieldId: string,
  required: boolean,
  setFields: Dispatch<SetStateAction<PrepareField[]>>,
) {
  setFields((currentFields) => {
    const target = currentFields.find((field) => field.id === fieldId);

    if (!target || !canBeOptional(target.type)) {
      return currentFields;
    }

    // A radio group is required or optional as a whole.
    return currentFields.map((field) =>
      isSameChoice(target, field) ? { ...field, required } : field,
    );
  });
}

function deleteField(
  fieldId: string,
  setFields: Dispatch<SetStateAction<PrepareField[]>>,
  setSelectedFieldId: Dispatch<SetStateAction<string | null>>,
) {
  setFields((currentFields) => {
    const remaining = currentFields.filter((field) => field.id !== fieldId);
    const deleted = currentFields.find((field) => field.id === fieldId);

    if (!deleted || !isGroupedCheckbox(deleted)) {
      return renumberPrefills(remaining);
    }

    // The last box of a checkbox group goes back to being a checkbox of its
    // own.
    const group = remaining.filter((field) => isSameChoice(deleted, field));

    return group.length === 1
      ? remaining.map((field) =>
          field.id === group[0]!.id
            ? {
                ...field,
                groupId: undefined,
                selectionCount: undefined,
                selectionRule: undefined,
              }
            : field,
        )
      : remaining;
  });
  setSelectedFieldId(null);
}

function changePage(
  nextPage: number,
  pageCount: number,
  setActivePage: Dispatch<SetStateAction<number>>,
  setSelectedFieldId: Dispatch<SetStateAction<string | null>>,
  setArmedTool: Dispatch<SetStateAction<FieldToolId | null>>,
) {
  setActivePage(clamp(nextPage, 1, pageCount));
  setSelectedFieldId(null);
  setArmedTool(null);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}
