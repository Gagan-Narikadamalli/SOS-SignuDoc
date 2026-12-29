import type { IElement, IEditorOption } from "@hufe921/canvas-editor";
import type { FieldPlacement, FieldTextStyle } from "./schemas/field.ts";
import { bundledFamily, documentFonts } from "./document-fonts.ts";

type Face = Pick<FieldTextStyle, "font" | "size" | "color" | "bold" | "italic">;
// Coordinates are points from the top left, independent of screen zoom.
export type TextSample = {
  x: number;
  centerY: number;
  width: number;
  style: Face;
};
export function face(
  font: string,
  size: number,
  run: Pick<IElement, "color" | "bold" | "italic">,
): Face {
  return {
    font:
      bundledFamily(font) ?? documentFonts.find((f) => f === font) ?? "Arimo",
    size: Math.min(200, Math.max(1, Math.round(size * 100) / 100)),
    color:
      run.color && /^#[0-9a-f]{6}$/i.test(run.color) ? run.color : undefined,
    bold: !!run.bold,
    italic: !!run.italic,
  };
}
export function wordStyle(part: IElement, options: IEditorOption) {
  return face(
    part.font ?? options.defaultFont ?? "Arimo",
    (part.size ?? options.defaultSize ?? 16) * 0.75,
    part,
  );
}
export type PageSize = { widthPt: number; heightPt: number };
type Rect = Pick<FieldPlacement, "x" | "y" | "width" | "height">;
export function nearbyText(
  samples: readonly TextSample[],
  field: Rect,
  page: PageSize,
) {
  const x = field.x * page.widthPt,
    y = (field.y + field.height / 2) * page.heightPt;
  let best: TextSample | undefined;
  let score = Infinity;
  for (const sample of samples) {
    const dy = Math.abs(y - sample.centerY);
    const dx = Math.max(0, sample.x - x, x - sample.x - sample.width);
    // Text may be added just beyond the end of a line. Prefer that line to
    // the longer paragraph above, but avoid jumping to a distant column.
    const distance =
      dy + Math.min(dx, 90) * 0.065 + Math.max(0, dx - 90) * 0.28;
    if (distance < score) {
      score = distance;
      best = sample;
    }
  }
  if (!best || score > Math.max(40, best.style.size * 2)) return;
  return best;
}
export function matchStyle(
  current: FieldTextStyle | undefined,
  sample: TextSample,
): FieldTextStyle {
  return { align: "left", ...current, ...sample.style, matchDocument: true };
}
export function automaticPrefill(
  field: Pick<FieldPlacement, "prefillKey" | "textStyle" | "wordAnchor">,
) {
  if (!field.prefillKey) return false;
  const style = field.textStyle;
  if (style?.matchDocument !== undefined) return style.matchDocument;
  // Older templates didn't record a preference. Only adopt the old untouched
  // default when the sender edits that field. Respect custom and inline styles.
  return (
    !field.wordAnchor &&
    (!style ||
      (style.font === "Helvetica" &&
        style.size === 12 &&
        !style.bold &&
        !style.italic &&
        !style.color &&
        !style.highlight &&
        !style.underline &&
        !style.strike &&
        style.align === "left"))
  );
}

export function applyNearbyStyle<T extends FieldPlacement>(
  field: T,
  samples: readonly TextSample[],
  page: PageSize,
  placing = false,
): T {
  const sample = nearbyText(samples, field, page);
  if (!sample) return field;
  const textStyle = matchStyle(field.textStyle, sample);
  if (!placing) return { ...field, textStyle };
  // Make a one-line field tall enough for the PDF renderer’s padding. Only
  // snap a fresh placement when the click was close to the text baseline.
  const center = (field.y + field.height / 2) * page.heightPt;
  const height = Math.min(1, (textStyle.size * 1.4 + 1) / page.heightPt);
  const aligned =
    Math.abs(center - sample.centerY) <= textStyle.size * 0.55
      ? sample.centerY
      : center;
  return {
    ...field,
    textStyle,
    height,
    y: Math.max(0, Math.min(1 - height, aligned / page.heightPt - height / 2)),
  };
}
