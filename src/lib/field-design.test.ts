import assert from "node:assert/strict";
import test from "node:test";
import {
  nextPrefill,
  numberedFields,
  renumberPrefills,
} from "./field-design.ts";
import { setSenderVariableValue } from "./sender-variables.ts";

test("placement numbers compact per type across pages without reassigning answers", () => {
  const fields = [
    { id: "a", page: 2, type: "text", prefillKey: "Prefilled 1" },
    { id: "b", page: 1, type: "text" },
    { id: "c", page: 2, type: "signature" },
    {
      id: "d",
      page: 1,
      type: "text",
      prefillKey: "Prefilled 2",
      prefillValue: "Alex",
    },
    { id: "e", page: 2, type: "text", prefillKey: "Salary" },
    { id: "f", page: 1, type: "signature" },
    { id: "g", page: 1, type: "text", prefillKey: "Salary" },
  ].map((field) => ({ ...field, type: field.type as "text" | "signature" }));
  assert.deepEqual(
    numberedFields(fields).map((f) => f.name),
    [
      "Prefilled 1",
      "Text 1",
      "Signature 1",
      "Prefilled 2",
      "Prefilled 3",
      "Signature 2",
      "Prefilled 4",
    ],
  );
  const remaining = renumberPrefills(
    fields.filter((f) => f.id !== "a" && f.id !== "c"),
  );
  assert.deepEqual(
    numberedFields(remaining).map((f) => f.name),
    ["Text 1", "Prefilled 1", "Prefilled 2", "Signature 1", "Prefilled 3"],
  );
  assert.equal(remaining[1]?.prefillKey, "Prefilled 1");
  assert.equal(nextPrefill(remaining), "Prefilled 4");
  const changed = setSenderVariableValue(remaining, "salary", "100");
  assert.equal(changed[1]?.prefillValue, "Alex");
  assert.equal(changed[2]?.prefillValue, "100");
  assert.equal(changed[4]?.prefillValue, "100");
});
