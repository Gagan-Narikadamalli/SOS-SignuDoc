import assert from "node:assert/strict";
import test from "node:test";
import {
  applyNearbyStyle,
  automaticPrefill,
  face,
  nearbyText,
  wordStyle,
  type TextSample,
} from "./nearby-text.ts";
import type { FieldPlacement } from "./schemas/field.ts";
import { fieldTextStyleSchema } from "./schemas/field.ts";
const page = { widthPt: 612, heightPt: 792 };
const body: TextSample = {
  x: 56,
  centerY: 489,
  width: 95,
  style: face("Inter", 9.4, { color: "#1f2633" }),
};
const title: TextSample = {
  x: 56,
  centerY: 511,
  width: 142,
  style: face("Inter", 10.8, { color: "#0f294c", bold: true }),
};
const lines = [{ ...body, centerY: 477, width: 460 }, body, title];
const field: FieldPlacement = {
  page: 1,
  type: "text",
  prefillKey: "Name",
  required: false,
  signerId: "role-1",
  x: 155 / 612,
  y: 480 / 792,
  height: 20 / 792,
  width: 0.24,
};
test("placement matches a short line at its end and aligns the stamped baseline", () => {
  const box = applyNearbyStyle(field, lines, page, true);
  assert.equal(box.textStyle?.size, 9.4);
  assert.equal(box.textStyle?.color, "#1f2633");
  assert.equal(box.textStyle?.bold, false);
  assert.equal(box.textStyle?.font, "Inter");
  assert.ok(Math.abs((box.y + box.height / 2) * 792 - 489) < 0.001);
  assert.deepEqual(fieldTextStyleSchema.parse(box.textStyle), box.textStyle);
});
test("moving a sender field matches the heading and leaves manual geometry intact", () => {
  const moved = { ...field, y: 501 / 792 };
  const matched = applyNearbyStyle(moved, lines, page);
  assert.equal(matched.textStyle?.bold, true);
  assert.equal(matched.textStyle?.size, 10.8);
  assert.equal(matched.height, field.height);
  assert.equal(matched.y, moved.y);
  assert.equal(matched.textStyle?.color, "#0f294c");
});
test("skip empty or distant pages and respect overrides and inline Word fields", () => {
  assert.equal(nearbyText([], field, page), undefined);
  assert.equal(nearbyText(lines, { ...field, y: 0.04 }, page), undefined);
  const textStyle = {
    font: "Helvetica",
    size: 12,
    bold: false,
    italic: false,
    align: "left",
  } as const;
  assert.ok(automaticPrefill({ ...field, textStyle }));
  assert.ok(
    !automaticPrefill({
      ...field,
      textStyle: { ...textStyle, matchDocument: false },
    }),
  );
  assert.ok(
    !automaticPrefill({ ...field, textStyle: { ...textStyle, font: "Lora" } }),
  );
  assert.ok(!automaticPrefill({ ...field, textStyle, wordAnchor: "name#0" }));
  assert.ok(!automaticPrefill({ ...field, prefillKey: undefined }));
});
test("converted Word text and PDF text agree to hundredths of a point", () => {
  assert.deepEqual(
    wordStyle({ value: "A", font: "Inter", size: 12.53, color: "#1f2633" }, {}),
    body.style,
  );
  assert.deepEqual(
    wordStyle(
      { value: "B", font: "Inter", size: 14.4, bold: true, color: "#0f294c" },
      {},
    ),
    title.style,
  );
  assert.equal(face("Arial", 9, { italic: true }).font, "Arimo");
  assert.equal(face("Arial", 9, { italic: true }).italic, true);
});
