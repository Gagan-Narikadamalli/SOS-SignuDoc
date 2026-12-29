import type { FieldPlacement, FieldTextStyle } from "./schemas/field.ts";
import { documentFontCss } from "./document-fonts.ts";
import type { PageSize, TextSample } from "./nearby-text.ts";

type Measure = (value: string, style: FieldTextStyle) => number;
let ctx: CanvasRenderingContext2D | null | undefined;
const measure: Measure = (value, style) => {
  if (typeof document === "undefined") return value.length * style.size * 0.55;
  ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx) return value.length * style.size * 0.55;
  ctx.font =
    (style.italic ? "italic " : "") +
    (style.bold ? "700 " : "400 ") +
    "100px " +
    documentFontCss(style.font);
  // PDF text is stamped with individual glyph advances, without kerning.
  ctx.fontKerning = "none";
  return (ctx.measureText(value).width * style.size) / 100;
};

export function autoSizes(field: FieldPlacement) {
  return !!field.prefillKey && (field.textStyle?.autoSize ?? !field.wordAnchor);
}

// Only change the right and bottom edges. Stop before other fields and
// printed text, then let the existing PDF fitter handle overflow.
export function fitPrefill<T extends FieldPlacement>(
  field: T,
  fields: readonly FieldPlacement[],
  page: PageSize,
  printed: readonly TextSample[] = [],
  widthOf: Measure = measure,
): T {
  if (!autoSizes(field) || !field.prefillValue?.trim()) return field;
  const style = field.textStyle ?? {
    font: "Helvetica",
    size: 12,
    bold: false,
    italic: false,
    align: "left",
  };
  const { widthPt: w, heightPt: h } = page;
  const left = field.x * w,
    top = field.y * h;
  const line = style.size * 1.15;
  const lineBox = style.size * 1.4 + 1;
  let room = w - left,
    below = h - top;
  const obstacles: { x: number; y: number; right: number; bottom: number }[] =
    [];
  for (const other of fields) {
    if (
      other === field ||
      other.page !== field.page ||
      (field.id && other.id === field.id)
    )
      continue;
    obstacles.push({
      x: other.x * w,
      y: other.y * h,
      right: (other.x + other.width) * w,
      bottom: (other.y + other.height) * h,
    });
  }
  for (const t of printed)
    obstacles.push({
      x: t.x,
      y: t.centerY - t.style.size / 2,
      right: t.x + t.width,
      bottom: t.centerY + t.style.size / 2,
    });
  for (const rect of obstacles) {
    if (
      rect.x > left + 1 &&
      rect.y < top + lineBox - 1 &&
      rect.bottom > top + 1
    )
      room = Math.min(room, rect.x - left - 1);
  }
  if (room < 6) return field;
  const value = field.prefillValue.trim();
  const longest = Math.max(
    ...value.split(/\r?\n/).map((s) => widthOf(s, style)),
  );
  const padding = Math.max(2, lineBox * 0.12);
  const preserveWidth =
    style.resizeMode === "vertical" || style.resizeMode === "wrap";
  const width = Math.min(
    room,
    preserveWidth ? field.width * w : Math.max(20, longest + padding * 2 + 3),
  );
  for (const rect of obstacles) {
    if (
      rect.y > top + lineBox - 1 &&
      rect.x < left + width &&
      rect.right > left
    )
      below = Math.min(below, rect.y - top - 1);
  }
  const inner = Math.max(1, width - 2 * padding - 2);
  let rows = 0;
  for (const paragraph of value.split(/\r?\n/)) {
    rows++;
    if (widthOf(paragraph, style) <= inner) continue;
    let used = 0;
    for (const word of paragraph.split(/\s+/)) {
      const run = widthOf(word, style),
        space = used ? widthOf(" ", style) : 0;
      if (used && used + space + run > inner) {
        rows++;
        used = 0;
      }
      used += run + (used ? space : 0);
      if (used > inner) {
        const extra = Math.ceil(used / inner) - 1;
        rows += extra;
        used -= extra * inner;
      }
    }
  }
  const height = Math.min(
    below,
    style.resizeMode === "vertical"
      ? Math.max(field.height * h, (rows * line + 2) / 0.76)
      : rows === 1
        ? lineBox
        : Math.max(lineBox, (style.size + (rows - 1) * line + 2) / 0.76),
  );
  if (height < 1) return field;
  return { ...field, width: width / w, height: height / h };
}
