import {
  loadPdfJsModule,
  PDF_JS_STANDARD_FONT_DATA_URL,
} from "@/lib/pdfjs-client";
import {
  matchPdfFont,
  rebuildWordPages,
  type PdfSheet,
} from "@/lib/pdf-to-word";
import { MAX_PDF_PAGES } from "@/lib/types/domain";

export async function importPdf(
  file: File,
  signal: AbortSignal,
  progress: (status: string) => void,
) {
  const pdfjs = await loadPdfJsModule();
  const { OPS } = pdfjs;
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    standardFontDataUrl: PDF_JS_STANDARD_FONT_DATA_URL,
    fontExtraProperties: true,
    isEvalSupported: false,
  });
  const cancel = () => void task.destroy();
  signal.throwIfAborted();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > MAX_PDF_PAGES)
      throw Error("The PDF exceeds the page limit.");
    const sheets: PdfSheet[] = [];
    let scanned = 0,
      total = 0,
      images = 0;
    const fontNames = new Map<string, string>();
    for (let i = 1; i <= pdf.numPages; i++) {
      signal.throwIfAborted();
      progress(
        "Converting page " + i + " of " + pdf.numPages + " to editable text…",
      );
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 96 / 72 });
      const width = Math.round(viewport.width),
        height = Math.round(viewport.height);
      if (
        width < 200 ||
        height < 200 ||
        width > 2200 ||
        height > 3000 ||
        width * height > 3000000 ||
        (i > 1 &&
          (Math.abs(width - sheets[0]!.width) > 2 ||
            Math.abs(height - sheets[0]!.height) > 2))
      )
        throw Error(
          "This document has mixed or unusual page sizes. Keep the original PDF to preserve its layout.",
        );
      const sheet: PdfSheet = { width, height, runs: [] };
      const content = await page.getTextContent();
      const ops = await page.getOperatorList({
        annotationMode: pdfjs.AnnotationMode.DISABLE,
      });
      const textOps = new Set([
        OPS.showText,
        OPS.showSpacedText,
        OPS.nextLineShowText,
        OPS.nextLineSetSpacingShowText,
      ]);
      const artOps = new Set([
        OPS.paintImageXObject,
        OPS.paintInlineImageXObject,
        OPS.paintImageMaskXObject,
        OPS.constructPath,
        OPS.shadingFill,
        OPS.paintImageXObjectRepeat,
        OPS.paintSolidColorImageMask,
      ]);
      const colors: string[] = [];
      let fill = "#000000",
        art = false;
      const paints: { value: string; color: string }[] = [];
      for (let j = 0; j < ops.fnArray.length; j++) {
        const op = ops.fnArray[j],
          args = ops.argsArray[j];
        if (artOps.has(op)) art = true;
        if (op === OPS.save) colors.push(fill);
        if (op === OPS.restore) fill = colors.pop() ?? "#000000";
        if (op === OPS.setFillRGBColor && typeof args[0] === "string")
          fill = args[0];
        if (op === OPS.setFillGray) fill = "#000000";
        if (op === OPS.showText && Array.isArray(args?.[0]))
          paints.push({
            value: args[0]
              .map((glyph: { unicode?: string } | number) =>
                typeof glyph === "object" ? (glyph?.unicode ?? "") : "",
              )
              .join("")
              .trim(),
            color: fill,
          });
      }
      // PDF.js can split a single paint operation into several text items
      // and add spaces between tracked letters. Match ink in reading order.
      const ink = paints.map((p) => p.value.replace(/\s+/gu, ""));
      const text = ink.join("");
      let paintIndex = 0,
        start = 0,
        offset = 0;
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const [a, b, c, d, x, y] = pdfjs.Util.transform(
          viewport.transform,
          item.transform,
        );
        if (
          ![a, b, c, d, x, y].every(Number.isFinite) ||
          Math.abs(b) > Math.abs(a) * 0.1 ||
          item.dir === "rtl"
        )
          throw Error(
            "Rotated or right-to-left text needs the original PDF layout.",
          );
        const size = Math.max(
          6,
          Math.min(96, Math.round(Math.hypot(c, d) * 100) / 100),
        );
        const style = content.styles[item.fontName];
        const meta = page.commonObjs.has(item.fontName)
          ? page.commonObjs.get(item.fontName)
          : null;
        const name = String(meta?.name || style?.fontFamily || "Unknown");
        const face = matchPdfFont(name, style?.fontFamily ?? "");
        if (meta?.bold) face.bold = true;
        if (meta?.italic) face.italic = true;
        fontNames.set(name.replace(/^[A-Z]{6}\+/, ""), face.font);
        let color = "#000000";
        const word = item.str.replace(/\s+/gu, "");
        const advance = text
          .slice(offset, offset + word.length + 200)
          .indexOf(word);
        if (advance >= 0) {
          offset += advance;
          while (
            paintIndex < ink.length &&
            start + ink[paintIndex]!.length <= offset
          ) {
            start += ink[paintIndex++]!.length;
          }
          color = paints[paintIndex]?.color ?? color;
          offset += word.length;
        }
        sheet.runs.push({
          value: item.str,
          ...face,
          size,
          x,
          y,
          width: item.width * viewport.scale,
          color,
        });
        total += item.str.length;
        if (total > 350000)
          throw Error(
            "This PDF has too much text for the document editor. Keep the original layout.",
          );
      }
      // A scan cannot be turned into editable words by extracting its text layer.
      if (!sheet.runs.length) scanned++;
      if (art || !sheet.runs.length) {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        try {
          await page.render({
            canvas,
            viewport,
            annotationMode: pdfjs.AnnotationMode.DISABLE,
            operationsFilter: (index: number) =>
              !textOps.has(ops.fnArray[index]),
          }).promise;
          const png = canvas.toDataURL("image/png");
          sheet.art =
            png.length < 160000 ? png : canvas.toDataURL("image/jpeg", 0.9);
          images += sheet.art.length;
          if (images > 2600000)
            throw Error(
              "The embedded artwork exceeds the editor limit. Keep the original PDF.",
            );
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      }
      sheets.push(sheet);
      page.cleanup();
    }
    if (!total)
      throw Error(
        "No selectable text was found. This may be a scan. You can place sender fields directly on the original PDF.",
      );
    const families = new Set([...fontNames.values(), "Arimo"]);
    await Promise.all(
      [...families].flatMap((font) =>
        ["400", "700", "italic 400", "italic 700"].map((variant) =>
          document.fonts.load(variant + ' 16px "' + font + '"'),
        ),
      ),
    );
    signal.throwIfAborted();
    const ctx = document.createElement("canvas").getContext("2d");
    const source = JSON.stringify(rebuildWordPages(sheets, ctx ?? undefined));
    if (new Blob([JSON.stringify(source)]).size > 3000000)
      throw Error(
        "This PDF exceeds the editable document size limit. Keep the original PDF.",
      );
    return {
      source,
      pages: pdf.numPages,
      scanned,
      fonts: [...fontNames].map(([from, to]) => from + " → " + to),
    };
  } finally {
    signal.removeEventListener("abort", cancel);
    if (!signal.aborted) await task.destroy();
  }
}
