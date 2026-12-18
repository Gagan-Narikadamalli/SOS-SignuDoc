import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, rgb } from "pdf-lib";
import {
  bundledFonts,
  documentFonts,
  bundledFamily,
} from "../document-fonts.ts";
import { fieldTextStyleSchema } from "../schemas/field.ts";
import { embedTextFaces, fieldTextFace } from "./pdf-fonts.ts";
import { prepareFonts } from "../../../scripts/prepare-fonts.ts";
test("only catalog fonts and six-digit RGB colors can be saved", () => {
  const style = {
    bold: false,
    italic: true,
    align: "center",
    size: 14,
    highlight: "#FFFF00",
    color: "#002F55",
    underline: true,
    strike: true,
  };
  for (const font of documentFonts)
    assert.deepEqual(fieldTextStyleSchema.parse({ ...style, font }), {
      ...style,
      font,
    });
  for (const font of ["../font", "constructor", "__proto__", "unknown"]) {
    assert.equal(
      fieldTextStyleSchema.safeParse({ ...style, font }).success,
      false,
    );
    assert.equal(bundledFamily(font), undefined);
  }
  assert.equal(
    fieldTextStyleSchema.safeParse({ ...style, font: "Inter", color: "url(x)" })
      .success,
    false,
  );
});
test("all bundled variants can stamp searchable text with the existing Unicode fallback", async () => {
  prepareFonts();
  const sample = "Offer 123 José 山";
  const doc = await PDFDocument.create();
  const { regular } = await embedTextFaces(doc, sample);
  for (const font of bundledFonts) {
    const page = doc.addPage();
    const names = new Set<string>();
    for (const bold of [false, true])
      for (const italic of [false, true]) {
        const style = { font, bold, italic, size: 12, align: "left" as const };
        const face = await fieldTextFace(doc, regular, style);
        assert.equal(face, await fieldTextFace(doc, regular, style));
        assert.ok(face.widthOfTextAtSize(sample, 12) > 0);
        names.add(face.runs(sample)[0]!.font.name);
        face.drawText(page, sample, {
          x: 20,
          y: 100 + names.size * 30,
          size: 12,
          color: rgb(0, 0, 0),
        });
      }
    assert.equal(names.size, 4, font);
  }
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdf = await pdfjs.getDocument({
    data: await doc.save(),
    useSystemFonts: false,
    verbosity: 0,
  }).promise;
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const text = content.items
        .map((item: { str?: string }) => item.str ?? "")
        .join("")
        .replaceAll(/\s/g, "");
      assert.equal(
        text,
        sample.replaceAll(" ", "").repeat(4),
        bundledFonts[i - 1],
      );
    }
  } finally {
    await pdf.destroy();
  }
});
