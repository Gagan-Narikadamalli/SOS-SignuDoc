import type { loadPdfJsModule } from "./pdfjs-client";
import { matchPdfFont, type PdfRun } from "./pdf-to-word";
type PdfJs = Awaited<ReturnType<typeof loadPdfJsModule>>;
type Page = Awaited<
  ReturnType<Awaited<ReturnType<PdfJs["getDocument"]>["promise"]>["getPage"]>
>;

// Use the same PDF.js font substitutions, baselines and fill colors for
// editable imports and for fields placed directly on the source PDF.
export async function readPdfPageText(
  pdfjs: PdfJs,
  page: Page,
  scale: number,
  strict = false,
) {
  const { OPS } = pdfjs;
  const viewport = page.getViewport({ scale });
  const runs: PdfRun[] = [];
  const fontNames = new Map<string, string>();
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
    ) {
      if (!strict) continue;
      throw Error(
        "Rotated or right-to-left text needs the original PDF layout.",
      );
    }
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
    runs.push({
      value: item.str,
      ...face,
      size,
      x,
      y,
      width: item.width * viewport.scale,
      color,
    });
  }
  return { runs, fontNames, art, ops, textOps };
}
