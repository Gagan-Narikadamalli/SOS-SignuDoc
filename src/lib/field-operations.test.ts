import assert from "node:assert/strict";
import test from "node:test";
import {
  alignFields,
  setGeometryPoint,
  snapFieldToNearby,
} from "./field-operations.ts";
import type { FieldPlacement } from "./schemas/field.ts";
const box = (
  id: string,
  page: number,
  x: number,
  y: number,
  width: number,
  height: number,
): FieldPlacement & { id: string } => ({
  id,
  page,
  x,
  y,
  width,
  height,
  type: "text",
  signerId: "signer",
  required: true,
});
const approx = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9);
test("point geometry stays inside page and supports the origin", () => {
  const rect = { x: 0.1, y: 0.2, width: 0.25, height: 0.1 };
  const page = { widthPt: 600, heightPt: 800 };
  approx(setGeometryPoint(rect, "x", 0, page).x, 0);
  approx(setGeometryPoint(rect, "y", 300, page).y, 0.375);
  approx(setGeometryPoint(rect, "x", 900, page).x, 0.75);
  approx(setGeometryPoint(rect, "y", -20, page).y, 0);
  approx(setGeometryPoint(rect, "width", 900, page).width, 0.9);
  approx(setGeometryPoint(rect, "height", 0, page).height, 1 / 800);
  assert.deepEqual(setGeometryPoint(rect, "x", NaN, page), rect);
  assert.deepEqual(rect, { x: 0.1, y: 0.2, width: 0.25, height: 0.1 });
});
test("alignment supports individual dimensions and centers without changing unrelated fields", () => {
  const a = box("a", 1, 0.2, 0.3, 0.3, 0.2);
  const b = {
    ...box("b", 1, 0.1, 0.1, 0.1, 0.1),
    prefillKey: "Name",
    prefillValue: "Student",
  };
  const c = box("c", 2, 0.7, 0.5, 0.1, 0.1);
  const d = box("d", 1, 0.7, 0.5, 0.1, 0.1);
  const fields = [a, b, c, d];
  const align = (op: Parameters<typeof alignFields>[3]) =>
    alignFields(fields, a, ["a", "b", "c"], op);
  approx(align("Center horizontally")[1]!.x, 0.3);
  approx(align("Center vertically")[1]!.y, 0.35);
  approx(align("Match width")[1]!.width, 0.3);
  approx(align("Match width")[1]!.height, 0.1);
  approx(align("Match height")[1]!.width, 0.1);
  approx(align("Match height")[1]!.height, 0.2);
  const result = align("Match size");
  assert.equal(result[0], a);
  assert.equal(result[2], c);
  assert.equal(result[3], d);
  assert.equal(result[1]!.prefillKey, "Name");
  assert.equal(result[1]!.prefillValue, "Student");
});

test("distribution preserves endpoints, dimensions, other pages and linked values", () => {
  const a = box("a", 1, 0.1, 0.1, 0.1, 0.1);
  const b = {
    ...box("b", 1, 0.25, 0.25, 0.2, 0.2),
    prefillKey: "Name",
    prefillValue: "Student",
  };
  const c = box("c", 1, 0.8, 0.8, 0.1, 0.1);
  const d = box("d", 2, 0.5, 0.5, 0.1, 0.1);
  const result = alignFields(
    [a, b, c, d],
    b,
    ["a", "c", "d"],
    "Distribute horizontally",
  );
  approx(result[1]!.x, 0.4);
  assert.equal(result[1]!.prefillValue, "Student");
  assert.equal(result[0], a);
  assert.equal(result[2], c);
  assert.equal(result[3], d);
  approx(
    alignFields([a, b, c], b, ["a", "c"], "Distribute vertically")[1]!.y,
    0.4,
  );
});

test("nearby field snapping uses page points and ignores other pages", () => {
  const a = box("a", 1, 0.101, 0.203, 0.1, 0.1);
  const b = box("b", 1, 0.1, 0.2, 0.2, 0.2);
  const c = box("c", 2, 0.101, 0.203, 0.1, 0.1);
  const snapped = snapFieldToNearby(a, [a, b, c], {
    widthPt: 600,
    heightPt: 800,
  });
  approx(snapped.x, 0.1);
  approx(snapped.y, 0.2);
  assert.deepEqual(
    snapFieldToNearby(a, [a, c], { widthPt: 600, heightPt: 800 }),
    { x: a.x, y: a.y, width: a.width, height: a.height },
  );
});
