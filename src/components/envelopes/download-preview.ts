import type { FieldPlacement } from "@/lib/schemas/field";
import type { Paper } from "./page-rail";

// Reuse the exact PDF overlay shown by Preview. No signer answers or
// signature marks are synthesized for an unsigned download.
export async function downloadPreview(
  url: string,
  title: string,
  papers: readonly Paper[],
  fields: readonly FieldPlacement[],
) {
  const { PDFDocument } = await import("pdf-lib");
  const response = await fetch(url);
  if (!response.ok) throw Error("Could not read the source PDF.");
  const pdf = await PDFDocument.load(await response.arrayBuffer());
  for (const { pageNumber, widthPt, heightPt } of papers) {
    const printed = fields.filter(
      (f) => f.page === pageNumber && f.prefillKey && f.prefillValue?.trim(),
    );
    if (!printed.length) continue;
    const page = pdf.getPage(pageNumber - 1);
    if (
      page.getRotation().angle % 360 !== 0 ||
      Math.abs(page.getWidth() - widthPt) > 1 ||
      Math.abs(page.getHeight() - heightPt) > 1
    )
      throw Error("Use the on-screen preview for rotated or cropped pages.");
    const overlay = await fetch("/api/templates/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ widthPt, heightPt, fields: printed }),
    });
    if (!overlay.ok)
      throw Error("Could not render page " + pageNumber + ". Please retry.");
    const [layer] = await pdf.embedPdf(await overlay.arrayBuffer());
    page.drawPage(layer!, { x: 0, y: 0, width: widthPt, height: heightPt });
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([new Uint8Array(await pdf.save())], { type: "application/pdf" }),
  );
  a.download = title + " - unsigned preview.pdf";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
