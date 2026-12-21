import type { IElement, IEditorOption } from "@hufe921/canvas-editor";
import { bundledFamily, bundledFonts, alternatives } from "./document-fonts.ts";

const normalize = (name: string) =>
  name
    .replace(/^[A-Z]{6}\+/, "")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();
const names = [...bundledFonts, ...Object.keys(alternatives)].sort(
  (a, b) => b.length - a.length,
);
export function matchPdfFont(name: string, generic: string) {
  const key = normalize(name);
  const match = names.find((n) => key.startsWith(normalize(n)));
  const font =
    (match && bundledFamily(match)) ||
    (/courier|mono/.test(key)
      ? "Cousine"
      : /times|roman/.test(key)
        ? "Tinos"
        : /helvetica/.test(key)
          ? "Arimo"
          : generic === "serif"
            ? "Tinos"
            : generic === "monospace"
              ? "Cousine"
              : "Arimo");
  return {
    font,
    bold: /bold|black|heavy|demi/i.test(name),
    italic: /italic|oblique/i.test(name),
  };
}
export type PdfRun = Pick<IElement, "bold" | "italic" | "color"> & {
  font: string;
  value: string;
  size: number;
  x: number;
  y: number;
  width: number;
};
export type PdfSheet = {
  width: number;
  height: number;
  runs: PdfRun[];
  art?: string;
};
export function rebuildWordPages(
  sheets: PdfSheet[],
  ctx?: CanvasRenderingContext2D,
) {
  // Canvas Editor sizes a row using the bounding box of its reference glyph.
  // Measure after loading the actual font to keep editable rows on PDF baselines.
  function metrics(font: string, size: number, bold = false, italic = false) {
    if (!ctx) return { ascent: size * 0.86, descent: size * 0.23 };
    ctx.font =
      (italic ? "italic " : "") + (bold ? "bold " : "") + size + "px " + font;
    const m = ctx.measureText("中");
    return {
      ascent: m.actualBoundingBoxAscent,
      descent: m.actualBoundingBoxDescent,
    };
  }
  const { width, height } = sheets[0]!;
  const margin = Math.min(
    28,
    ...sheets.map((s) =>
      s.runs.reduce((v, r) => Math.min(v, Math.max(0, r.x)), 28),
    ),
  );
  const main: IElement[] = [];
  const options: IEditorOption = {
    width,
    height,
    margins: [0, margin, 0, margin],
    defaultFont: "Arimo",
    defaultSize: 16,
    defaultRowMargin: 0,
    header: { disabled: true },
    footer: { disabled: true },
    pageNumber: { disabled: true },
  };
  sheets.forEach((sheet, pageNo) => {
    if (pageNo)
      main.push({
        value: "\n",
        type: "pageBreak" as IElement["type"],
        size: 6,
        rowMargin: 0,
      });
    if (sheet.art)
      main.push({
        type: "image" as IElement["type"],
        value: sheet.art,
        width,
        height,
        imgDisplay: "float-bottom" as IElement["imgDisplay"],
        imgFloatPosition: { x: 0, y: 0, pageNo },
        imgToolDisabled: true,
        imgPreviewDisabled: true,
      });
    const lines: PdfRun[][] = [];
    for (const run of [...sheet.runs].sort((a, b) => a.y - b.y || a.x - b.x)) {
      const line = lines.at(-1);
      if (line && Math.abs(line[0]!.y - run.y) < Math.max(2, run.size * 0.23))
        line.push(run);
      else lines.push([run]);
    }
    const base = metrics("Arimo", 16);
    let bottom = pageNo ? 0 : base.ascent + base.descent;
    lines.forEach((line) => {
      line.sort((a, b) => a.x - b.x);
      const first = line[0]!,
        last = line.at(-1)!;
      const largest = Math.max(...line.map((r) => r.size));
      const bounds = line.map((r) => metrics(r.font, r.size, r.bold, r.italic));
      const row = bounds.reduce((a, b) =>
        a.ascent + a.descent >= b.ascent + b.descent ? a : b,
      );
      const centered =
        Math.abs(first.x + last.x + last.width - width) < 5 &&
        first.x > width * 0.18;
      const indentLeft = centered
        ? 0
        : Math.max(0, Math.min(width - 2 * margin - 16, first.x - margin));
      const spacingBefore = Math.max(0, first.y - row.ascent - bottom);
      const paragraph = {
        indentLeft,
        spacingBefore,
        rowMargin: 0,
        rowFlex: (centered ? "center" : "left") as IElement["rowFlex"],
      };
      main.push({
        value: "\n",
        size: largest,
        font: first.font,
        bold: first.bold,
        ...paragraph,
      });
      line.forEach((run, j) => {
        const previous = line[j - 1];
        const gap = previous ? run.x - previous.x - previous.width : 0;
        const spaces =
          previous &&
          gap > run.size * 0.11 &&
          !/\s$/.test(previous.value) &&
          !/^\s/.test(run.value)
            ? " ".repeat(
                Math.max(1, Math.min(75, Math.round(gap / (run.size * 0.28)))),
              )
            : "";
        let letterSpacing: number | undefined;
        if (ctx) {
          metrics(run.font, run.size, run.bold, run.italic);
          const chars = Array.from(run.value);
          const length = chars.reduce(
            (sum, ch) => sum + ctx.measureText(ch).width,
            0,
          );
          const delta = (run.width - length) / chars.length;
          if (Math.abs(delta) > 0.01 && Math.abs(delta) < run.size * 0.15)
            letterSpacing = delta;
        }
        main.push({
          letterSpacing,
          ...paragraph,
          value: spaces + run.value,
          font: run.font,
          size: run.size,
          bold: run.bold,
          italic: run.italic,
          color: run.color,
        });
      });
      bottom += spacingBefore + row.ascent + row.descent;
    });
  });
  return { data: { main }, options };
}
