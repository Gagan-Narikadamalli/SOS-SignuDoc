import { z } from "zod";
import { PDFDocument } from "pdf-lib";
import { drawOnDisplayedPage, getDisplayedPageGeometry } from "./services/pdf-page-geometry.ts";
import { embedTextFaces } from "./services/pdf-fonts.ts";
export const senderFieldSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/).refine(v => !["constructor", "prototype"].includes(v)),
  label: z.string().trim().min(1).max(80),
  page: z.number().int().min(1).max(1000),
  x: z.number().finite().min(0).max(0.98),
  y: z.number().finite().min(0).max(0.98),
  width: z.number().finite().min(0.02).max(1),
  fontSize: z.number().finite().min(7).max(30),
}).refine(f => f.x + f.width <= 1.000001, "Sender field must stay inside the page.");
export const senderFieldsSchema = z.array(senderFieldSchema).max(80);
export type SenderField = z.infer<typeof senderFieldSchema>;
export async function fillSenderFields(source: Uint8Array, fields: SenderField[], values: Record<string, string>) {
  const doc = await PDFDocument.load(source);
  const text = fields.map(field => {
    const value = Object.hasOwn(values, field.key) ? values[field.key]?.trim() : "";
    if (!value) throw new Error("Complete the sender field: " + field.label);
    if (/[\r\n\u0000-\u001f]/.test(value)) throw new Error(field.label + " must be one line.");
    return value;
  });
  const fonts = await embedTextFaces(doc, text);
  for (const [i, field] of fields.entries()) {
    const page = doc.getPages()[field.page - 1];
    if (!page) throw new Error("Sender field page not found: " + field.label);
    const g = getDisplayedPageGeometry(page);
    const value = text[i]!;
    const maxWidth = field.width * g.widthPt;
    const measured = fonts.regular.widthOfTextAtSize(value, field.fontSize);
    const size = measured > maxWidth ? field.fontSize * maxWidth / measured : field.fontSize;
    if (size < 7) throw new Error("Text is too long for " + field.label + ". Increase its width or shorten the value.");
    const y = g.heightPt * (1 - field.y) - size;
    if (y < 0) throw new Error("Field is too close to the bottom of the page: " + field.label);
    await drawOnDisplayedPage(page, g, () => fonts.regular.drawText(page, value, { x: field.x * g.widthPt, y, size }));
  }
  return doc.save();
}
