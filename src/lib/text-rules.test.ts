import assert from "node:assert/strict";
import test from "node:test";
import { textProblem, validationKinds } from "./text-rules.ts";
import { fieldPlacementSchema, fieldTextStyleSchema } from "./schemas/field.ts";
test("blank optional entries pass validation and supplied answers must match", () => {
  for (const validation of validationKinds)
    assert.equal(textProblem(" ", { validation, minChars: 3 }), null);
  for (const [validation, valid, invalid] of [
    ["Phone", "(555) 555-1234", "123"],
    ["Email", "test@example.org", "test"],
    ["Date", "02/29/2024", "02/29/2025"],
    ["Custom mask", "SOS-123", "123-SOS"],
    ["Currency", "$12.55", "$2.555"],
    ["ZIP code", "07039", "abc"],
  ] as const) {
    const rules = { validation, mask: "AAA-###" };
    assert.equal(textProblem(valid, rules), null);
    assert.ok(textProblem(invalid, rules));
  }
});
test("signatures stay mandatory while text can be required or optional", () => {
  const base = {
    page: 1,
    x: 0,
    y: 0,
    width: 0.3,
    height: 0.08,
    signerId: "role-1",
  };
  for (const required of [true, false]) {
    assert.equal(
      fieldPlacementSchema.safeParse({ ...base, type: "signature", required })
        .success,
      required,
    );
    assert.ok(
      fieldPlacementSchema.safeParse({ ...base, type: "text", required })
        .success,
    );
  }
});
test("fractional formatting survives field storage", () => {
  for (const size of [1, 11, 12, 12.5, 200]) {
    const style = {
      font: "Arial",
      size,
      bold: false,
      italic: true,
      align: "justify",
      validation: "Email",
    };
    assert.deepEqual(fieldTextStyleSchema.parse(style), style);
  }
});
