import assert from "node:assert/strict";
import test from "node:test";
import {
  nextPendingField,
  pendingSenderFields,
  pendingSignerFields,
  sameAnswerField,
} from "./guided-fields.ts";

const at = (id: string, page = 1, y = 0.1, x = 0.1) => ({ id, page, y, x });

test("sender guidance skips completed values, groups linked names, and follows placement order", () => {
  const fields = [
    { ...at("late", 50), prefillKey: "Pay", prefillValue: "" },
    { ...at("right", 1, 0.1, 0.7), prefillKey: "Location", prefillValue: "" },
    { ...at("complete"), prefillKey: "Date", prefillValue: "2027-01-01" },
    { ...at("first", 1, 0.1, 0.2), prefillKey: "Name", prefillValue: "" },
    { ...at("linked", 15), prefillKey: " NAME ", prefillValue: "" },
    { ...at("signer"), required: true },
  ];
  const pending = pendingSenderFields(fields);
  assert.deepEqual(
    pending.map((f) => f.id),
    ["first", "right", "late"],
  );
  assert.equal(nextPendingField(pending, pending[0])?.id, "right");
  assert.equal(nextPendingField(pending, pending[2])?.id, "first");
  assert.equal(nextPendingField(pending, pending[0], true)?.id, "late");
  assert.deepEqual(
    pendingSenderFields(
      fields.map((f) =>
        "prefillKey" in f && f.prefillKey?.trim().toLowerCase() === "name"
          ? { ...f, prefillValue: "Alex" }
          : f,
      ),
    ).map((f) => f.id),
    ["right", "late"],
  );
});

test("inconsistent linked values count once, and empty lists have no target", () => {
  assert.equal(
    pendingSenderFields([
      { ...at("a"), prefillKey: "Name", prefillValue: "Alex" },
      { ...at("b", 2), prefillKey: "Name", prefillValue: "" },
    ]).length,
    1,
  );
  assert.equal(nextPendingField([], undefined), undefined);
});

test("signer guidance visits only validation failures and groups choices", () => {
  const fields = [
    { ...at("late", 50), type: "signature", required: true },
    { ...at("b", 2, 0.2), type: "radio", groupId: "choice", required: true },
    { ...at("a", 2), type: "radio", groupId: "choice", required: true },
    { ...at("optional"), type: "text", required: false },
    { ...at("complete"), type: "text", required: true },
  ];
  assert.deepEqual(
    pendingSignerFields(fields, (f) => f.required && f.id !== "complete").map(
      (f) => f.id,
    ),
    ["a", "late"],
  );
});

test("overlapping field placements remain individually navigable", () => {
  const first = at("a"),
    second = at("b"),
    fields = [second, first];
  assert.equal(nextPendingField(fields, undefined)?.id, "a");
  assert.equal(nextPendingField(fields, first)?.id, "b");
  assert.equal(nextPendingField(fields, second, true)?.id, "a");
});
test("only members of the same choice answer share a guided commit", () => {
  const a = { ...at("a"), type: "checkbox", groupId: "group" };
  assert.equal(
    sameAnswerField(a, { ...at("b", 2), type: "checkbox", groupId: "group" }),
    true,
  );
  assert.equal(
    sameAnswerField(a, { ...at("c"), type: "radio", groupId: "group" }),
    false,
  );
  assert.equal(
    sameAnswerField(a, { ...at("d"), type: "checkbox", groupId: "other" }),
    false,
  );
});
