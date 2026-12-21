import test from "node:test";
import assert from "node:assert/strict";
import { fitPrefill } from "./prefill-size.ts";
import type { FieldPlacement } from "./schemas/field.ts";

const page = { widthPt: 600, heightPt: 800 };
const name: FieldPlacement = {
  signerId: "staff",
  page: 1,
  x: 0.1,
  y: 0.1,
  width: 0.25,
  height: 0.05,
  type: "text",
  required: false,
  prefillKey: "Name",
  prefillValue: "Sam",
};
const measure = (s: string) => s.length * 6;
const fit = (f: FieldPlacement, others: FieldPlacement[] = []) =>
  fitPrefill(f, [f, ...others], page, [], measure);
test("short and long names fit without moving the top left or changing the template", () => {
  const short = fit(name);
  const long = fit({ ...name, prefillValue: "A much longer employee name" });
  assert.ok(short.width < name.width && long.width > name.width);
  assert.deepEqual([long.x, long.y, name.width], [0.1, 0.1, 0.25]);
  assert.equal(short.height, long.height);
  assert.equal(fit(name, [{ ...name, x: 0.13, page: 2 }]).width, short.width);
});
test("wrapped sender text respects the next field, next row and page edges", () => {
  const f = { ...name, prefillValue: "Employee name and address\n".repeat(12) };
  const result = fit(f, [
    { ...name, x: 0.25 },
    { ...name, y: 0.19 },
  ]);
  assert.ok(
    result.x + result.width <= 0.25 && result.y + result.height <= 0.19,
  );
  assert.ok(result.height > fit(name).height);
  const edge = fit({ ...f, x: 0.94, y: 0.95 });
  assert.ok(edge.x + edge.width <= 1 && edge.y + edge.height <= 1);
});
test("fixed, empty, inline Word and signer boxes retain their geometry", () => {
  for (const f of [
    { ...name, prefillKey: undefined },
    { ...name, prefillValue: "" },
    { ...name, wordAnchor: "slot" },
    {
      ...name,
      textStyle: {
        font: "Helvetica" as const,
        size: 12,
        bold: false,
        italic: false,
        align: "left" as const,
        autoSize: false,
      },
    },
  ])
    assert.equal(fit(f), f);
});
