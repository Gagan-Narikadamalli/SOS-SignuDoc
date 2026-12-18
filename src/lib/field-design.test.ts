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

import { alignFields, copyField } from "./field-operations.ts";
test("field copies keep linked values, get their own IDs and stay inside the destination page", () => {
  const source = {
    id: "1",
    page: 1,
    signerId: "a",
    prefillKey: "Name",
    prefillValue: "Fran",
    width: 0.3,
    height: 0.1,
    x: 0.25,
    y: 0.9,
    type: "text" as const,
    required: false,
  };
  const next = copyField(source, 2, "2");
  assert.deepEqual(next, { ...source, id: "2", page: 2 });
  const below = copyField(source, 1, "3");
  assert.ok(below.y < source.y && below.y >= 0);
  assert.throws(() =>
    copyField({ ...source, type: "radio", groupId: "g" }, 2, "4"),
  );
  const batch = alignFields(
    [source, next, { ...below, x: 0.8, width: 0.2 }],
    source,
    ["2", "3"],
    "Left",
  );
  assert.equal(batch[2]?.x, source.x);
  assert.equal(batch[1], next);
  const matched = alignFields(
    [{ ...below, x: 0.8, width: 0.2 }],
    source,
    ["3"],
    "Match size",
  );
  assert.equal(matched[0]?.x, 0.7);
  assert.equal(matched[0]?.width, 0.3);
});
