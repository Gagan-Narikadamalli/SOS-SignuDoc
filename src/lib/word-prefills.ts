import type { IEditorResult, IElement } from "@hufe921/canvas-editor";
import type { FieldPlacement, FieldTextStyle } from "./schemas/field.ts";
import { bundledFamily, documentFonts } from "./document-fonts.ts";
import { senderVariableKey } from "./sender-variables.ts";

export type WordBox = Pick<
  FieldPlacement,
  "page" | "x" | "y" | "width" | "height"
> & { wordAnchor: string; prefillKey: string; textStyle: FieldTextStyle };
export function prepareWordFields({
  data,
  options,
}: Pick<IEditorResult, "data" | "options">) {
  const counts = new Map<string, number>();
  const markers: {
    token: string;
    wordAnchor: string;
    prefillKey: string;
    textStyle: FieldTextStyle;
  }[] = [];
  const main = data.main.flatMap((part): IElement[] => {
    if (part.type && part.type !== "text") return [part];
    const pieces: IElement[] = [];
    let last = 0;
    for (const match of part.value.matchAll(/\{\{([^{}\r\n]{1,100})\}\}/gu)) {
      const token = match[0],
        prefillKey = match[1]!.trim();
      if (!prefillKey) throw Error("Enter a name between the double braces.");
      const key = senderVariableKey(prefillKey);
      const index = counts.get(key) ?? 0;
      counts.set(key, index + 1);
      const font = part.font ?? options.defaultFont ?? "Arimo";
      const color =
        part.color && /^#[0-9a-f]{6}$/i.test(part.color)
          ? part.color
          : undefined;
      markers.push({
        token,
        wordAnchor: key + "#" + index,
        prefillKey,
        textStyle: {
          font:
            bundledFamily(font) ??
            documentFonts.find((f) => f === font) ??
            "Arimo",
          size: Math.max(
            6,
            Math.min(
              72,
              Math.round((part.size ?? options.defaultSize ?? 16) * 0.75),
            ),
          ),
          bold: !!part.bold,
          italic: !!part.italic,
          underline: !!part.underline,
          strike: !!part.strikeout,
          color,
          align: "left",
        },
      });
      if (match.index > last)
        pieces.push({ ...part, value: part.value.slice(last, match.index) });
      // Preserve the marker's typesetting metrics but leave its ink off the PDF.
      pieces.push({
        ...part,
        value: token,
        color: "rgba(0,0,0,0)",
        underline: false,
        strikeout: false,
        highlight: undefined,
      });
      last = match.index + token.length;
    }
    if (!last) return [part];
    if (last < part.value.length)
      pieces.push({ ...part, value: part.value.slice(last) });
    return pieces;
  });
  if (markers.length > 500) throw Error("Use up to 500 sender fields.");
  const remaining = main
    .filter((e) => e.type === undefined || e.type === "text")
    .map((e) => (e.color === "rgba(0,0,0,0)" ? "" : e.value))
    .join("");
  if (remaining.includes("{{") || remaining.includes("}}"))
    throw Error(
      "A sender field is incomplete or uses mixed formatting. Select it and insert the field again.",
    );
  return { printData: { ...data, main }, markers };
}

// Fields added manually stay independent. Reopening the editor must not
// duplicate generated boxes or discard values already set in Field settings.
export function mergeWordFields(
  current: FieldPlacement[],
  boxes: WordBox[],
  signerId: string,
  prior: WordBox[],
) {
  const priorById = new Map(prior.map((b) => [b.wordAnchor, b]));
  const byId = new Map(
    current.filter((f) => f.wordAnchor).map((f) => [f.wordAnchor, f]),
  );
  const kept = current.filter((f) => !f.wordAnchor);
  const values = new Map(
    current
      .filter((f) => f.prefillKey)
      .map((f) => [senderVariableKey(f.prefillKey!), f.prefillValue]),
  );
  for (const box of boxes) {
    const before = priorById.get(box.wordAnchor);
    const old = byId.get(box.wordAnchor);
    if (before && !old) continue;
    const key = old?.prefillKey ?? box.prefillKey;
    const fresh: FieldPlacement = {
      type: "text",
      required: false,
      signerId,
      ...box,
      prefillKey: key,
      prefillValue: values.get(senderVariableKey(key)) ?? "",
    };
    if (old && before) {
      fresh.textStyle =
        JSON.stringify(box.textStyle) === JSON.stringify(before.textStyle)
          ? old.textStyle
          : box.textStyle;
      if (
        before.page === box.page &&
        Math.abs(before.x - box.x) < 0.00001 &&
        Math.abs(before.y - box.y) < 0.00001 &&
        Math.abs(before.width - box.width) < 0.00001
      ) {
        Object.assign(fresh, {
          x: old.x,
          y: old.y,
          width: old.width,
          height: old.height,
          page: old.page,
        });
      }
    }
    kept.push(fresh);
  }
  return kept;
}
