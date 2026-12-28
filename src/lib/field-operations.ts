import type { FieldPlacement } from "./schemas/field.ts";
import {
  moveFieldRect,
  clampNormalizedFieldRect,
  type NormalizedFieldRect,
} from "./utils/pdf-coords.ts";
type Box = FieldPlacement & { id: string };
export function copyField(source: Box, page: number, id: string): Box {
  if (source.groupId || source.type === "radio")
    throw new Error("Use the group controls for choice fields.");
  // Keep the sender key so one value continues to fill all its occurrences.
  const delta = source.height + 0.012;
  const offset = source.y + source.height + delta <= 1 ? delta : -delta;
  const position = moveFieldRect({
    rect: source,
    deltaX: 0,
    deltaY: page === source.page ? offset : 0,
  });
  return {
    ...source,
    ...position,
    id,
    page,
    ...(source.wordAnchor ? { wordAnchor: undefined } : {}),
  };
}
export const operations = [
  "Left",
  "Right",
  "Center horizontally",
  "Top",
  "Bottom",
  "Center vertically",
  "Match width",
  "Match height",
  "Match size",
  "Match text",
] as const;
export function alignFields(
  fields: Box[],
  anchor: Box,
  ids: readonly string[],
  operation: (typeof operations)[number],
) {
  return fields.map((f) => {
    if (f.page !== anchor.page || f.id === anchor.id || !ids.includes(f.id))
      return f;
    if (operation === "Match text") {
      const textual = (field: Box) =>
        ["text", "number", "name", "date", "dropdown"].includes(field.type);
      return textual(anchor) && textual(f)
        ? { ...f, textStyle: anchor.textStyle }
        : f;
    }
    const rect = { x: f.x, y: f.y, height: f.height, width: f.width };
    switch (operation) {
      case "Left":
        rect.x = anchor.x;
        break;
      case "Right":
        rect.x = anchor.x + anchor.width - f.width;
        break;
      case "Center horizontally":
        rect.x = anchor.x + (anchor.width - f.width) / 2;
        break;
      case "Top":
        rect.y = anchor.y;
        break;
      case "Bottom":
        rect.y = anchor.y + anchor.height - f.height;
        break;
      case "Center vertically":
        rect.y = anchor.y + (anchor.height - f.height) / 2;
        break;
      case "Match width":
        rect.width = anchor.width;
        break;
      case "Match height":
        rect.height = anchor.height;
        break;
      case "Match size":
        rect.width = anchor.width;
        rect.height = anchor.height;
        break;
    }
    return {
      ...f,
      ...moveFieldRect({ rect, deltaX: 0, deltaY: 0 }),
      ...(f.prefillKey && operation.startsWith("Match ") && f.textStyle
        ? { textStyle: { ...f.textStyle, autoSize: false } }
        : {}),
    };
  });
}

/** PDF-point inputs are independent of zoom. X and Y are measured from the
 * upper-left corner of the original page; the full rectangle stays inside it. */
export function setGeometryPoint(
  rect: NormalizedFieldRect,
  axis: keyof NormalizedFieldRect,
  points: number,
  page: { widthPt: number; heightPt: number },
): NormalizedFieldRect {
  const geometry = {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
  };
  if (!Number.isFinite(points)) return geometry;
  const extent =
    axis === "x" || axis === "width" ? page.widthPt : page.heightPt;
  if (!Number.isFinite(extent) || extent <= 0) return geometry;
  const size = axis === "width" || axis === "height";
  const limit =
    axis === "width" ? 1 - rect.x : axis === "height" ? 1 - rect.y : 1;
  const value = size
    ? Math.min(limit, Math.max(1, points) / extent)
    : points / extent;
  return clampNormalizedFieldRect({ ...geometry, [axis]: value });
}
