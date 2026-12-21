import type { FieldPlacement } from "./schemas/field.ts";
import { moveFieldRect } from "./utils/pdf-coords.ts";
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
  "Top",
  "Bottom",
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
      case "Top":
        rect.y = anchor.y;
        break;
      case "Bottom":
        rect.y = anchor.y + anchor.height - f.height;
        break;
      case "Match size":
        rect.width = anchor.width;
        rect.height = anchor.height;
        break;
    }
    return { ...f, ...moveFieldRect({ rect, deltaX: 0, deltaY: 0 }) };
  });
}
