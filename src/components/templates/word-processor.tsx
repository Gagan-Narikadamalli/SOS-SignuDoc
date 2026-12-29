"use client";

import {
  Component,
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { EditorBrandMark } from "@/components/layout/brand";
import Editor, {
  type IRangeStyle,
  type IRange,
  type IEditorOption,
  type IEditorResult,
  EditorMode,
  EditorZone,
  PaperDirection,
  LocationPosition,
  TitleLevel,
  ListType,
  ListStyle,
  RowFlex,
} from "@hufe921/canvas-editor";
import {
  Undo2,
  Redo2,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Superscript,
  Subscript,
  Paintbrush,
  RemoveFormatting,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  IndentIncrease,
  IndentDecrease,
  ImagePlus,
  FileDown,
  Plus,
  Minus,
  ChevronLeft,
  Check,
  Table2,
  Link2,
} from "lucide-react";
import { MAX_UPLOAD_SIZE_BYTES, MAX_PDF_PAGES } from "@/lib/types/domain";
import { FontPicker } from "@/components/ui/font-picker";
import { bundledFonts, bundledFamily } from "@/lib/document-fonts";
import { PdfPageCanvas } from "@/components/envelopes/pdf-page-canvas";
import { prepareWordFields, type WordBox } from "@/lib/word-prefills";
import { type TextSample, wordStyle } from "@/lib/nearby-text";
import styles from "./word-processor.module.css";

type Props = {
  initial?: string;
  conversion?: {
    file: File;
    fonts: string[];
    pages: number;
    scanned: number;
    useOriginal: () => void;
  };
  upload?: File;
  title: string;
  cancel: () => void;
  done: (
    file: File,
    source: string,
    title: string,
    pages: number,
    boxes: WordBox[],
    textPages: TextSample[][],
  ) => void;
};
async function loadFamily(name: string) {
  if (!bundledFonts.some((f) => f === name)) return;
  await Promise.all(
    ["400", "700", "italic 400", "italic 700"].map(async (variant) => {
      const faces = await document.fonts.load(variant + ' 16px "' + name + '"');
      if (!faces.length)
        throw Error("The selected font could not be loaded. Try again.");
    }),
  );
}
async function loadUsedFonts(source: string) {
  const names = new Set<string>();
  JSON.parse(source, (key, value: unknown) => {
    if ((key === "font" || key === "defaultFont") && typeof value === "string")
      names.add(value);
    return value;
  });
  await Promise.all([...names].map(loadFamily));
}
const sizes = [
  6, 8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 44, 48,
  54, 60, 72,
];
const tabs = ["Home", "Insert", "Table", "Layout", "Find & replace", "File"];
const papers = [
  { name: "Letter", width: 816, height: 1056 },
  { name: "A4", width: 794, height: 1123 },
  { name: "Legal", width: 816, height: 1344 },
];

// Persist the page layout and editable content, excluding transient view and session data.
function layout(o: IEditorOption): IEditorOption {
  const {
    width,
    height,
    margins,
    paperDirection,
    pageNumber,
    header,
    footer,
    column,
    watermark,
    defaultFont,
    defaultSize,
    defaultRowMargin,
    defaultBasicRowMarginHeight,
    table,
  } = o;
  return {
    width,
    height,
    margins,
    paperDirection: paperDirection ?? PaperDirection.VERTICAL,
    pageNumber,
    header,
    footer,
    column,
    watermark,
    defaultFont,
    defaultSize,
    defaultRowMargin,
    defaultBasicRowMarginHeight,
    table,
  };
}
function decodeImage(url: string) {
  const image = new Image();
  image.src = url;
  return image.decode().then(() => image);
}

// The exported pages are images. Keep only the text geometry and appearance
// for matching, without adding a hidden text layer to the signed PDF.
function wordTextPages(command: Editor["command"], count: number) {
  const { data, options } = command.getValue();
  const pageHeight =
    (options.paperDirection === PaperDirection.HORIZONTAL
      ? options.width
      : options.height) ?? 1056;
  const stride = pageHeight + (options.pageGap ?? 0);
  const pages = Array.from({ length: count }, (): TextSample[] => []);
  const segments =
    typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
      : undefined;
  let index = 0;
  function visit(parts: typeof data.main) {
    for (const part of parts) {
      if (part.valueList?.length) {
        visit(part.valueList);
        continue;
      }
      if (
        part.type &&
        !["text", "superscript", "subscript"].includes(part.type)
      ) {
        index++;
        continue;
      }
      const startIndex = index;
      index += /^[\x00-\x7f]*$/.test(part.value)
        ? part.value.length
        : segments
          ? Array.from(segments.segment(part.value)).length
          : Array.from(part.value).length;
      if (!part.value.trim() || part.color === "rgba(0,0,0,0)") continue;
      const style = wordStyle(part, options);
      for (const rect of command.getRangeRects({
        startIndex,
        endIndex: index,
      })) {
        const page = Math.floor(rect.y / stride);
        if (rect.width > 0)
          pages[page]?.push({
            x: rect.x * 0.75,
            width: rect.width * 0.75,
            centerY: (rect.y - page * stride + rect.height / 2) * 0.75,
            style,
          });
      }
    }
  }
  visit(data.main);
  return pages;
}

// For previously saved Word templates, lay out a read-only copy once.
export async function savedWordTextPages(
  source: string,
  count: number,
  signal: AbortSignal,
) {
  const { data, options } = JSON.parse(source) as IEditorResult;
  await loadUsedFonts(source);
  signal.throwIfAborted();
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-20000px;top:0;pointer-events:none";
  document.body.append(host);
  let editor: Editor | undefined;
  try {
    editor = new Editor(host, data, {
      ...layout(options),
      mode: EditorMode.PRINT,
      locale: "en",
      minSize: 1,
      maxSize: 267,
      scale: 1,
    });
    return wordTextPages(editor.command, count);
  } finally {
    editor?.destroy();
    host.remove();
  }
}

async function makeDocument(
  editor: Editor,
  pageCount: number,
  progress: (status: string) => void,
) {
  // Let the browser paint each status even when PDF encoding is CPU-bound.
  async function report(message: string) {
    progress(message);
    await new Promise((resolve) => setTimeout(resolve, 16));
  }
  await report(
    "Preparing PDF · Rendering " +
      pageCount +
      (pageCount === 1 ? " page" : " pages") +
      "…",
  );
  const c = editor.command;
  c.executeSearch(null);
  c.executeSetZone(EditorZone.MAIN);
  const { data, options } = c.getValue();
  const { markers, printData } = prepareWordFields({ data, options });
  let source = JSON.stringify({ data, options: layout(options) });
  if (new Blob([JSON.stringify(source)]).size > 3000000)
    throw Error(
      "The editable document exceeds 3 MB. Reduce large images or upload a PDF.",
    );
  await loadUsedFonts(source);
  await document.fonts.ready;
  const zoom = options.scale ?? 1;
  c.executePageScale(1);
  const host = document.createElement("div");
  let copy: Editor | undefined;
  try {
    if (markers.length) {
      host.style.cssText =
        "position:fixed;left:-20000px;top:0;pointer-events:none";
      document.body.append(host);
      copy = new Editor(host, structuredClone(printData), {
        ...layout(options),
        mode: EditorMode.PRINT,
        locale: "en",
        minSize: 1,
        maxSize: 267,
        scale: 1,
      });
    }
    const printer = copy?.command ?? c;
    const sizes: { width: number; height: number }[] = [];

    const { PDFDocument } = await import("pdf-lib");
    const pdf = await PDFDocument.create();
    // The renderer allocates every page at once. Limit peak memory on
    // long documents while keeping field coordinates in CSS pixels.
    const pixelRatio = pageCount > 10 ? 1.5 : 2;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const pages = await Promise.race([
      printer.getImage({ pixelRatio, mode: EditorMode.PRINT }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () =>
            reject(
              new Error(
                "PDF rendering took too long. Your edits are still here. Try Use document again.",
              ),
            ),
          60000,
        );
      }),
    ]).finally(() => clearTimeout(timeout));
    if (!pages.length)
      throw Error(
        "No pages rendered. Your edits are still here. Try Use document again.",
      );
    if (pages.length > MAX_PDF_PAGES)
      throw Error("Use up to " + MAX_PDF_PAGES + " pages.");
    for (let i = 0; i < pages.length; i++) {
      await report(
        "Preparing PDF · Page " + (i + 1) + " of " + pages.length + "…",
      );
      const image = await pdf.embedPng(pages[i]!);
      pages[i] = "";
      const cssWidth = image.width / pixelRatio,
        cssHeight = image.height / pixelRatio;
      const width = (cssWidth * 72) / 96,
        height = (cssHeight * 72) / 96;
      sizes.push({ width: cssWidth, height: cssHeight });
      pdf
        .addPage([width, height])
        .drawImage(image, { x: 0, y: 0, width, height });
    }
    const occurrences = new Map<
      string,
      NonNullable<ReturnType<typeof printer.getKeywordContext>>
    >();
    const boxes: WordBox[] = markers.map(({ token, ...marker }) => {
      const key = token.toLowerCase();
      if (!occurrences.has(key))
        occurrences.set(key, printer.getKeywordContext(token) ?? []);
      const match = occurrences.get(key)!.shift();
      if (
        !match ||
        match.startPosition.pageNo !== match.endPosition.pageNo ||
        match.startPosition.rowNo !== match.endPosition.rowNo
      )
        throw Error(
          "Keep " +
            token +
            " on one line of body text. Shorten its name or move it.",
        );
      const { startPosition: start, endPosition: end } = match;
      const { width: w, height: h } = sizes[start.pageNo]!;
      const size = marker.textStyle.size / 0.75,
        height = size * 1.38 + 1,
        padding = Math.max(2 / 0.75, height * 0.12);
      const left = Math.max(0, start.coordinate.leftTop[0]! - padding);
      const top = Math.max(
        0,
        Math.min(
          h - height,
          start.coordinate.leftTop[1]! + start.ascent - height / 2 - 0.3 * size,
        ),
      );
      const right = Math.min(w, end.coordinate.rightTop[0]! + padding);
      return {
        ...marker,
        page: start.pageNo + 1,
        x: left / w,
        y: top / h,
        width: (right - left) / w,
        height: height / h,
      };
    });
    source = JSON.stringify({
      data,
      options: layout(options),
      wordBoxes: boxes,
    });
    if (new Blob([JSON.stringify(source)]).size > 3000000)
      throw Error("Reduce the images or fields to fit the 3 MB editor limit.");
    await report("Finishing PDF…");
    const bytes = await pdf.save();
    if (bytes.byteLength > MAX_UPLOAD_SIZE_BYTES)
      throw Error("The PDF exceeds 20 MB. Reduce its images or length.");
    return {
      pdf: new File([new Uint8Array(bytes)], "document.pdf", {
        type: "application/pdf",
      }),
      source,
      count: pages.length,
      textPages: wordTextPages(printer, pages.length),
      boxes,
    };
  } finally {
    copy?.destroy();
    host.remove();
    c.executeMode(EditorMode.CLEAN);
    c.executePageScale(zoom);
  }
}

export default class WordProcessor extends Component<Props> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <div role="alert" className="panel m-6 space-y-4 p-6">
          <p>
            Word could not display this layout. Your original file is unchanged.
            Export it to PDF to retain the page layout.
          </p>
          <button
            className="btn-quiet"
            type="button"
            onClick={this.props.cancel}
          >
            Back to template
          </button>
        </div>
      );
    return <WordEditor {...this.props} />;
  }
}
function WordEditor({
  initial,
  conversion,
  upload,
  title,
  cancel,
  done,
}: Props) {
  const [comparison, setComparison] = useState<string>();
  const savedZoom = useRef(1);
  useEffect(
    () => () => {
      if (comparison) URL.revokeObjectURL(comparison);
    },
    [comparison],
  );
  const container = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<Editor>();
  const [name, setName] = useState(title);
  const [tab, setTab] = useState("Home");
  const [style, setStyle] = useState<IRangeStyle>();
  const [busy, setBusy] = useState(
    upload ? "Importing Word document…" : "Opening document…",
  );
  const [error, setError] = useState("");
  const [page, setPage] = useState(1),
    [pages, setPages] = useState(1);
  const [words, setWords] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [query, setQuery] = useState(""),
    [replacement, setReplacement] = useState("");
  const [rows, setRows] = useState(3),
    [cols, setCols] = useState(2);
  const [numbered, setNumbered] = useState(false);
  const [zone, setZone] = useState(EditorZone.MAIN);
  const dirty = useRef(false);
  const lastRange = useRef<IRange | undefined>(undefined);
  // Layout changes can clear the canvas selection while a ribbon control
  // has focus. Restore the insertion point before inserting or formatting.
  // The canvas schedules its own focus with setTimeout. Hand the keyboard
  // back immediately, before the first character after a ribbon change.
  function resumeTyping() {
    container.current
      ?.querySelector<HTMLTextAreaElement>("textarea.ce-inputarea")
      ?.focus({ preventScroll: true });
  }
  // The editor is inert while importing or loading a font. Its own focus
  // request can arrive before React removes inert, especially on a cache hit.
  useLayoutEffect(() => {
    if (!busy && editor) resumeTyping();
  }, [busy, editor]);
  function rememberPosition() {
    const range = editor?.command.getRange();
    if (range && range.startIndex >= 0) lastRange.current = range;
  }
  function restorePosition() {
    const command = editor?.command;
    if (!command || command.getRange().startIndex >= 0) return;
    const range = lastRange.current;
    if (
      range &&
      !range.tableId &&
      range.zone === EditorZone.MAIN &&
      zone === EditorZone.MAIN
    ) {
      command.executeFocus({ range });
    } else if (zone === EditorZone.MAIN) command.executeFocus();
  }
  useEffect(() => {
    if (!container.current) return;
    const saved = initial ? (JSON.parse(initial) as IEditorResult) : undefined;
    const instance = new Editor(
      container.current,
      { main: [{ value: "" }] },
      {
        mode: EditorMode.CLEAN,
        marginIndicatorSize: 0,
        marginIndicatorColor: "transparent",
        width: 816,
        height: 1056,
        margins: [96, 96, 96, 96],
        defaultFont: saved ? "Arial" : "Arimo",
        defaultSize: 16,
        pageNumber: { disabled: true, font: "Arial", size: 14 },
        ...(saved ? layout(saved.options) : {}),
        locale: "en",
        minSize: 1,
        maxSize: 267,
        scrollContainerSelector: "#document-scroll",
        scale: Math.min(
          1,
          Math.max(
            0.35,
            (window.innerWidth - 48) / (saved?.options.width ?? 816),
          ),
        ),
      },
    );
    let disposed = false;
    const c = instance.command;
    let timer: ReturnType<typeof setTimeout>;
    const stats = () => {
      if (disposed) return;
      setWords(c.getText().main.trim().split(/\s+/).filter(Boolean).length);
      setPages(
        container.current?.querySelectorAll("canvas[data-index]").length || 1,
      );
      setZoom(c.getOptions().scale);
      setNumbered(!c.getOptions().pageNumber.disabled);
    };
    instance.listener.rangeStyleChange = setStyle;
    instance.listener.intersectionPageNoChange = (n) => setPage(n + 1);
    instance.listener.pageSizeChange = setPages;
    instance.listener.pageScaleChange = setZoom;
    instance.listener.zoneChange = setZone;
    instance.listener.contentChange = () => {
      dirty.current = true;
      clearTimeout(timer);
      timer = setTimeout(stats, 250);
    };
    async function init() {
      try {
        if (upload) {
          const [plugin, prepared] = await Promise.all([
            import("@hufe921/canvas-editor-plugin-docx"),
            import("@/lib/word-import").then((m) => m.prepareDocx(upload)),
          ]);
          if (disposed) return;
          instance.use(plugin.default);
          // The DOCX reader emits empty page-break runs. Canvas pagination
          // requires a newline, just like a break inserted from the ribbon.
          const setValue = c.executeSetValue;
          const update = c.executeUpdateOptions;
          // Stage the data until parsing succeeds. A malformed table or
          // oversized paper should never be allocated on the live canvas.
          let data: Parameters<typeof setValue>[0] | undefined;
          let options: Parameters<typeof update>[0] | undefined;
          c.executeSetValue = (value) => {
            data = value;
          };
          c.executeUpdateOptions = (value) => {
            options = value;
          };
          try {
            await c.executeImportDocx({ arrayBuffer: prepared.bytes });
            if (disposed) return;
            const content = data as Parameters<typeof setValue>[0] | undefined;
            if (!content?.main?.length) throw Error("Empty document");
            for (const item of content.main) {
              if (item.type === "pageBreak") item.value = "\n";
              if (item.type === "tab" && !item.value) item.value = "\t";
            }
            const { prepareWordLayout } = await import("@/lib/word-import");
            await prepareWordLayout({ ...content, main: content.main });
            await loadUsedFonts(JSON.stringify(content));
            if (disposed) return;
            const setup = options as IEditorOption | undefined;
            if (setup) {
              const {
                width = 816,
                height = 1056,
                margins = [96, 96, 96, 96],
              } = setup;
              if (
                Math.min(width, height) < 120 ||
                Math.max(width, height) > 3200 ||
                margins[0] + margins[2] >= height - 40 ||
                margins[1] + margins[3] >= width - 40
              )
                throw Error("Unsupported paper");
              if (
                setup.paperDirection === PaperDirection.HORIZONTAL &&
                width > height
              ) {
                setup.width = height;
                setup.height = width;
              }
              // Use Word-like line and cell spacing instead of the large
              // blank-editor leading. Keep these settings for reopen and print.
              setup.defaultBasicRowMarginHeight = 2;
              setup.table = {
                ...setup.table,
                tdPadding: [2, 4, 2, 4],
                defaultTrMinHeight: 18,
              };
              update(setup);
            }
            setValue(content);
          } catch (cause) {
            if (disposed) return;
            if (!prepared.text.some((el) => el.value.trim())) throw cause;
            setValue({ main: prepared.text, header: [], footer: [] });
            setError(
              "Opened a text-only recovery copy. Check page breaks and formatting. Upload a PDF to preserve the original layout.",
            );
          } finally {
            c.executeSetValue = setValue;
            c.executeUpdateOptions = update;
          }
        }
        if (disposed) return;
        if (!initial) await loadFamily("Arimo");
        if (disposed) return;
        if (initial && saved) {
          await loadUsedFonts(initial);
          if (disposed) return;
          c.executeSetValue(saved.data);
        } else if (upload) {
          await loadUsedFonts(JSON.stringify(c.getValue().data));
          if (disposed) return;
          c.executeForceUpdate();
        }
        stats();
        dirty.current = false;
        setEditor(instance);
        setBusy("");
        c.executeFocus({ position: LocationPosition.BEFORE });
      } catch {
        if (!disposed) {
          setError(
            "Could not import this document. Try an unlocked DOCX or export it as a PDF first.",
          );
          setBusy("");
        }
      }
    }
    void init();
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      disposed = true;
      clearTimeout(timer);
      window.removeEventListener("beforeunload", warn);
      instance.destroy();
    };
  }, [initial, upload]);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not complete that action. Please try again.",
      );
    } finally {
      setBusy("");
    }
  }
  async function insertImage(file: File) {
    if (!editor) return;
    const url = URL.createObjectURL(file);
    try {
      const image = await decodeImage(url);
      const canvas = document.createElement("canvas");
      const ratio = Math.min(1, 1400 / Math.max(image.width, image.height));
      canvas.width = image.width * ratio;
      canvas.height = image.height * ratio;
      canvas
        .getContext("2d")!
        .drawImage(image, 0, 0, canvas.width, canvas.height);
      const width = Math.min(380, canvas.width);
      restorePosition();
      editor.command.executeImage({
        value: canvas.toDataURL(
          file.type === "image/png" ? "image/png" : "image/jpeg",
          0.88,
        ),
        width,
        height: Math.round((width * canvas.height) / canvas.width),
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const c = editor?.command;
  function tool(
    label: string,
    action: () => void,
    icon?: ReactNode,
    active?: boolean,
  ) {
    return (
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-pressed={active}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          restorePosition();
          action();
          if (tab === "Home") resumeTyping();
        }}
      >
        {icon ?? label}
      </button>
    );
  }
  const divider = <span className={styles.divider} />;
  const pt = Math.round((style?.size ?? 16) * 75) / 100;
  const font = style?.font || c?.getOptions().defaultFont || "Arial";
  return (
    <main className={styles.writer}>
      <header editor-component="menu" className={styles.top}>
        <button
          type="button"
          className="btn-quiet"
          onClick={() => {
            if (!dirty.current || confirm("Discard unsaved document changes?"))
              cancel();
          }}
          disabled={!!busy}
        >
          <ChevronLeft size={16} />
          Back
        </button>
        <span className="hidden shrink-0 sm:block">
          <EditorBrandMark />
        </span>
        <input
          aria-label="Document name"
          maxLength={160}
          placeholder="Untitled document"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          type="button"
          className="btn-primary"
          disabled={!editor || !!busy}
          onClick={() =>
            editor &&
            run("Preparing PDF…", async () => {
              const { pdf, source, count, boxes, textPages } =
                await makeDocument(editor, pages, setBusy);
              done(
                pdf,
                source,
                name.trim() || "Untitled document",
                count,
                boxes,
                textPages,
              );
            })
          }
        >
          <Check size={17} />
          Use document
        </button>
      </header>
      {conversion && (
        <div
          editor-component="menu"
          className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-(--accent-softer) px-5 py-2 text-xs text-(--accent-ink)"
        >
          <strong>
            PDF to Word · {conversion.pages}{" "}
            {conversion.pages === 1 ? "page" : "pages"}
          </strong>
          <span>
            Check fonts and page breaks. Background artwork stays fixed.
            {conversion.scanned > 0 && " Some pages are images."}
          </span>
          <details className="relative">
            <summary className="cursor-pointer font-semibold">
              Font matches
            </summary>
            <div className="absolute z-20 max-h-48 w-60 overflow-auto rounded-lg bg-white p-3 shadow-lg">
              {conversion.fonts.map((f) => (
                <p key={f}>{f}</p>
              ))}
            </div>
          </details>
          <button
            className="cursor-pointer font-bold underline"
            disabled={!c || !!busy}
            onClick={() => {
              if (comparison) {
                setComparison(undefined);
                c?.executePageScale(savedZoom.current);
              } else {
                savedZoom.current = zoom;
                setComparison(URL.createObjectURL(conversion.file));
                c?.executePageScale(
                  Math.min(
                    1,
                    Math.max(
                      0.3,
                      (window.innerWidth / 2 - 60) /
                        (c.getOptions().width ?? 816),
                    ),
                  ),
                );
              }
            }}
          >
            {comparison ? "Hide original" : "Compare original"}
          </button>
          <button
            className="cursor-pointer font-bold underline"
            disabled={!!busy}
            onClick={() => {
              if (
                !dirty.current ||
                confirm("Discard your edits and use the original PDF?")
              )
                conversion.useOriginal();
            }}
          >
            Use original PDF
          </button>
        </div>
      )}
      <div
        editor-component="menu"
        className={styles.ribbon}
        onPointerDownCapture={rememberPosition}
      >
        <nav>
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tab === t}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setTab(t);
                if (tab === "Find & replace") {
                  c?.executeSearch(null);
                  setQuery("");
                }
              }}
            >
              {t}
            </button>
          ))}
        </nav>
        {c && editor && (
          <fieldset className={styles.tools} disabled={!!busy}>
            {(tab === "Home" || tab === "Insert") && (
              <>
                {tool("Sender prefill", () => {
                  const context = c.getRangeContext();
                  if (
                    !context ||
                    context.isTable ||
                    context.zone !== EditorZone.MAIN ||
                    context.titleId ||
                    context.startElement.listId
                  ) {
                    setError(
                      "Click or select regular body text first. For other areas, use Add fields after editing.",
                    );
                    return;
                  }
                  const key = window
                    .prompt(
                      "Name this sender field. Use the same name wherever the same value belongs. Fill it when preparing each employee’s copy.",
                      "Employee name",
                    )
                    ?.trim();
                  if (!key) return;
                  if (/[{}\r\n]/.test(key) || key.length > 100) {
                    setError(
                      "Use up to 100 characters without braces or line breaks.",
                    );
                    return;
                  }
                  const e =
                    context.selectionElementList[0] ?? context.startElement;
                  setError("");
                  c.executeInsertElementList([
                    {
                      value: "{{" + key + "}}",
                      font: e.font ?? font,
                      size: e.size ?? style?.size,
                      bold: e.bold,
                      italic: e.italic,
                      color: e.color,
                      underline: e.underline,
                      highlight: "#dbeafe",
                    },
                  ]);
                })}
                {divider}
              </>
            )}
            {tab === "Home" && (
              <>
                {tool("Undo", () => c.executeUndo(), <Undo2 />)}
                {tool("Redo", () => c.executeRedo(), <Redo2 />)}
                {tool(
                  "Format painter",
                  () => c.executePainter({ isDblclick: false }),
                  <Paintbrush />,
                  style?.painter,
                )}
                {tool(
                  "Clear formatting",
                  () => c.executeFormat(),
                  <RemoveFormatting />,
                )}
                {divider}
                <select
                  aria-label="Paragraph style"
                  value={style?.level ?? ""}
                  onChange={(e) =>
                    c.executeTitle((e.target.value as TitleLevel) || null)
                  }
                >
                  <option value="">Normal</option>
                  {Object.values(TitleLevel).map((v, i) => (
                    <option key={v} value={v}>
                      Heading {i + 1}
                    </option>
                  ))}
                </select>
                <FontPicker
                  writer
                  value={font}
                  onChange={(name) => {
                    const family = bundledFamily(name) ?? name;
                    void run("Loading font…", async () => {
                      await loadFamily(family);
                      restorePosition();
                      c.executeFont(family);
                      resumeTyping();
                    });
                  }}
                />
                <input
                  aria-label="Font size in points"
                  type="number"
                  key={pt}
                  min={1}
                  max={200}
                  step={0.5}
                  className="w-20"
                  list="word-point-sizes"
                  defaultValue={pt}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  onBlur={(e) => {
                    const v = Math.max(
                      1,
                      Math.min(200, Number(e.target.value) || pt),
                    );
                    e.target.value = String(v);
                    if (v === pt) return;
                    restorePosition();
                    c.executeSize((v * 4) / 3);
                    resumeTyping();
                  }}
                />
                <datalist id="word-point-sizes">
                  {[...sizes, 10.5, 11.5, 12.5, 13.5]
                    .sort((a, b) => a - b)
                    .map((v) => (
                      <option key={v} value={v} />
                    ))}
                </datalist>
                {tool("Bold", () => c.executeBold(), <Bold />, style?.bold)}
                {tool(
                  "Italic",
                  () => c.executeItalic(),
                  <Italic />,
                  style?.italic,
                )}
                {tool(
                  "Underline",
                  () => c.executeUnderline(),
                  <Underline />,
                  style?.underline,
                )}
                {tool(
                  "Strikethrough",
                  () => c.executeStrikeout(),
                  <Strikethrough />,
                  style?.strikeout,
                )}
                {tool(
                  "Superscript",
                  () => c.executeSuperscript(),
                  <Superscript />,
                )}
                {tool("Subscript", () => c.executeSubscript(), <Subscript />)}
                <label title="Text color">
                  A
                  <input
                    type="color"
                    aria-label="Text color"
                    defaultValue="#141414"
                    onChange={(e) => c.executeColor(e.target.value)}
                  />
                </label>
                <label title="Highlight">
                  ab
                  <input
                    type="color"
                    aria-label="Highlight"
                    defaultValue="#fff290"
                    onChange={(e) => c.executeHighlight(e.target.value)}
                  />
                </label>
                {divider}
                {tool(
                  "Bullets",
                  () => c.executeList(ListType.UL, ListStyle.DISC),
                  <List />,
                  style?.listType === ListType.UL,
                )}
                {tool(
                  "Numbering",
                  () => c.executeList(ListType.OL, ListStyle.DECIMAL),
                  <ListOrdered />,
                  style?.listType === ListType.OL,
                )}
                {tool(
                  "Decrease indent",
                  () =>
                    c.executeIndentLeft(
                      Math.max(0, (style?.indentLeft ?? 0) - 24),
                    ),
                  <IndentDecrease />,
                )}
                {tool(
                  "Increase indent",
                  () => c.executeIndentLeft((style?.indentLeft ?? 0) + 24),
                  <IndentIncrease />,
                )}
                {tool(
                  "Align left",
                  () => c.executeRowFlex(RowFlex.LEFT),
                  <AlignLeft />,
                  style?.rowFlex === RowFlex.LEFT,
                )}
                {tool(
                  "Center",
                  () => c.executeRowFlex(RowFlex.CENTER),
                  <AlignCenter />,
                  style?.rowFlex === RowFlex.CENTER,
                )}
                {tool(
                  "Align right",
                  () => c.executeRowFlex(RowFlex.RIGHT),
                  <AlignRight />,
                  style?.rowFlex === RowFlex.RIGHT,
                )}
                {tool(
                  "Justify",
                  () => c.executeRowFlex(RowFlex.JUSTIFY),
                  <AlignJustify />,
                  style?.rowFlex === RowFlex.JUSTIFY,
                )}
                <select
                  title="Line spacing"
                  aria-label="Line spacing"
                  value={style?.rowMargin ?? 1}
                  onChange={(e) => c.executeRowMargin(Number(e.target.value))}
                >
                  {[0.5, 1, 1.25, 1.5, 1.75, 2, 2.5, 3].map((n) => (
                    <option key={n} value={n}>
                      ↕ {n}
                    </option>
                  ))}
                </select>
              </>
            )}
            {tab === "Insert" && (
              <>
                {tool(
                  "Picture",
                  () => document.getElementById("letter-picture")?.click(),
                  <>
                    <ImagePlus /> Picture
                  </>,
                )}
                <input
                  id="letter-picture"
                  className="hidden"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void run("Adding image…", () => insertImage(f));
                  }}
                />
                {tool(
                  "Insert table",
                  () => setTab("Table"),
                  <>
                    <Table2 /> Table
                  </>,
                )}
                {tool(
                  "Link",
                  () => {
                    const url = prompt("Link address", "https://");
                    if (!url || !/^https?:\/\//i.test(url)) return;
                    const text = prompt("Link text", url);
                    if (text)
                      c.executeHyperlink({ url, valueList: [{ value: text }] });
                  },
                  <>
                    <Link2 /> Link
                  </>,
                )}
                {tool("Text box", () => c.executeInsertTextBox())}
                {tool("Horizontal line", () => c.executeSeparator([]))}
                {tool("Page break", () => c.executePageBreak())}
                {tool("Footnote", () => {
                  const text = prompt("Footnote text");
                  if (text)
                    c.executeInsertFootnote({ value: [{ value: text }] });
                })}
                {divider}
                {tool(
                  "Header",
                  () => c.executeSetZone(EditorZone.HEADER),
                  undefined,
                  zone === EditorZone.HEADER,
                )}
                {tool(
                  "Body",
                  () => c.executeSetZone(EditorZone.MAIN),
                  undefined,
                  zone === EditorZone.MAIN,
                )}
                {tool(
                  "Footer",
                  () => c.executeSetZone(EditorZone.FOOTER),
                  undefined,
                  zone === EditorZone.FOOTER,
                )}
                {tool(
                  "Page numbers",
                  () => {
                    c.executeUpdateOptions({
                      pageNumber: { disabled: numbered },
                    });
                    setNumbered(!numbered);
                  },
                  undefined,
                  numbered,
                )}
              </>
            )}
            {tab === "Table" && (
              <>
                <label>
                  Rows
                  <input
                    type="number"
                    min={1}
                    max={40}
                    value={rows}
                    onChange={(e) =>
                      setRows(
                        Math.min(
                          40,
                          Math.max(1, Math.floor(Number(e.target.value))),
                        ),
                      )
                    }
                  />
                </label>
                <label>
                  Columns
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={cols}
                    onChange={(e) =>
                      setCols(
                        Math.min(
                          12,
                          Math.max(1, Math.floor(Number(e.target.value))),
                        ),
                      )
                    }
                  />
                </label>
                {tool("Insert table", () => c.executeInsertTable(rows, cols))}
                {divider}
                {tool("Add row", () => c.executeInsertTableBottomRow())}
                {tool("Add column", () => c.executeInsertTableRightCol())}
                {tool("Merge", () => c.executeMergeTableCell())}
                {tool("Unmerge", () => c.executeCancelMergeTableCell())}
                {tool("Fit to page", () => c.executeTableAutoFitToPage())}
                <label>
                  Fill
                  <input
                    type="color"
                    defaultValue="#dee7ff"
                    onChange={(e) =>
                      c.executeTableTdBackgroundColor(e.target.value)
                    }
                  />
                </label>
                {tool("Delete row", () => c.executeDeleteTableRow())}
                {tool("Delete column", () => c.executeDeleteTableCol())}
                {tool("Delete table", () => c.executeDeleteTable())}
              </>
            )}
            {tab === "Layout" && (
              <>
                <select
                  aria-label="Paper size"
                  defaultValue=""
                  onChange={(e) => {
                    const paper = papers.find((p) => p.name === e.target.value);
                    if (paper) c.executePaperSize(paper.width, paper.height);
                  }}
                >
                  <option disabled value="">
                    Paper size
                  </option>
                  {papers.map((p) => (
                    <option key={p.name}>{p.name}</option>
                  ))}
                </select>
                <select
                  aria-label="Orientation"
                  defaultValue={c.getOptions().paperDirection}
                  onChange={(e) =>
                    c.executePaperDirection(e.target.value as PaperDirection)
                  }
                >
                  <option value="vertical">Portrait</option>
                  <option value="horizontal">Landscape</option>
                </select>
                <select
                  aria-label="Margins"
                  defaultValue=""
                  onChange={(e) => {
                    const m = Number(e.target.value);
                    c.executeSetPaperMargin([m, m, m, m]);
                  }}
                >
                  <option value="" disabled>
                    Margins
                  </option>
                  <option value="48">Narrow · ½ in</option>
                  <option value="72">Moderate · ¾ in</option>
                  <option value="96">Normal · 1 in</option>
                  <option value="120">Wide · 1¼ in</option>
                </select>
                <select
                  aria-label="Columns"
                  defaultValue={c.getOptions().column.count}
                  onChange={(e) =>
                    c.executeSetColumns({
                      count: Number(e.target.value),
                      gap: 32,
                    })
                  }
                >
                  {[1, 2, 3].map((n) => (
                    <option key={n} value={n}>
                      {n} column{n !== 1 ? "s" : ""}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Spacing after paragraph"
                  value={style?.spacingAfter ?? 0}
                  onChange={(e) =>
                    c.executeSpacingAfter(Number(e.target.value))
                  }
                >
                  {[0, 4, 8, 12, 16, 24, 32].map((n) => (
                    <option key={n} value={n}>
                      After · {n * 0.75} pt
                    </option>
                  ))}
                </select>
                {tool("Ruler", () => c.executeToggleRuler())}
                {tool("Watermark", () => {
                  const data = prompt("Watermark text");
                  if (data)
                    c.executeAddWatermark({
                      data,
                      font: "Arial",
                      size: 64,
                      opacity: 0.13,
                    });
                })}
                {tool("Remove watermark", () => c.executeDeleteWatermark())}
              </>
            )}
            {tab === "Find & replace" && (
              <>
                <input
                  type="text"
                  placeholder="Find"
                  aria-label="Find"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    c.executeSearch(e.target.value || null);
                  }}
                />
                {tool("Previous", () => c.executeSearchNavigatePre())}
                {tool("Next", () => c.executeSearchNavigateNext())}
                <input
                  type="text"
                  placeholder="Replace with"
                  aria-label="Replace with"
                  value={replacement}
                  onChange={(e) => setReplacement(e.target.value)}
                />
                {tool("Replace all", () => {
                  if (query) {
                    c.executeReplace(replacement);
                    c.executeSearch(null);
                    setQuery("");
                  }
                })}
              </>
            )}
            {tab === "File" && (
              <>
                {tool(
                  "Download Word",
                  () =>
                    void run("Exporting…", async () => {
                      const { exportWord } = await import("./export-word");
                      await exportWord(c.getValue(), name.trim() || "Document");
                    }),
                  <>
                    <FileDown />
                    Download Word
                  </>,
                )}
                {tool(
                  "Download PDF",
                  () =>
                    void run("Preparing PDF…", async () => {
                      const { pdf } = await makeDocument(
                        editor,
                        pages,
                        setBusy,
                      );
                      const a = document.createElement("a");
                      a.href = URL.createObjectURL(pdf);
                      a.download = (name.trim() || "Document") + ".pdf";
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
                    }),
                )}
                <span>
                  Use document opens the PDF for field placement. Preview it
                  before saving.
                </span>
              </>
            )}
          </fieldset>
        )}
      </div>
      {error && (
        <div className="notice notice-danger" role="alert">
          {error}
        </div>
      )}
      {busy && (
        <div role="status" className={styles.busy}>
          {busy}
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        {comparison && conversion && (
          <aside className="w-1/2 overflow-auto border-r border-slate-300 bg-slate-200 px-4">
            <div className="py-1 text-center text-xs font-semibold">
              Original PDF · Page {Math.min(page, conversion.pages)}
            </div>
            <div
              data-field-viewport
              className="relative w-full bg-white"
              style={{
                aspectRatio:
                  (c?.getOptions().width ?? 816) +
                  "/" +
                  (c?.getOptions().height ?? 1056),
              }}
            >
              <PdfPageCanvas
                documentUrl={comparison}
                pageNumber={Math.min(page, conversion.pages)}
              />
            </div>
          </aside>
        )}
        <div id="document-scroll" className={styles.scroll} inert={!!busy}>
          <div ref={container} className={styles.paper} />
        </div>
      </div>
      <footer className={styles.status} editor-component="footer">
        <span>
          Page {page} of {pages}
        </span>
        <span>{words} words</span>
        <span className="ml-auto hidden sm:block">
          {upload ? "Check imported layout before saving" : "Editable document"}
        </span>
        {tool(
          "Zoom out",
          () => c?.executePageScale(Math.max(0.3, zoom - 0.1)),
          <Minus />,
        )}
        {tool(Math.round(zoom * 100) + "%", () => c?.executePageScale(1))}
        {tool(
          "Zoom in",
          () => c?.executePageScale(Math.min(2, zoom + 0.1)),
          <Plus />,
        )}
      </footer>
    </main>
  );
}
