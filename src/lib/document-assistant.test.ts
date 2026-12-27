import { test } from "node:test";
import assert from "node:assert/strict";
import {
  automationVariables,
  explicitFieldProposal,
  currentAutomationVariables,
  validateAssistantProposal,
  proposalIsCurrent,
} from "./document-assistant.ts";

const fields = [
  { prefillKey: "Prefilled 1", prefillValue: "Fixed intro" },
  { prefillKey: "Employee name", prefillValue: "Old name" },
  { prefillKey: "employee NAME", prefillValue: "Old name" },
  { prefillKey: "Pay", prefillValue: "$22/hour" },
  { label: "Signature", type: "signature" },
];

test("assistant only sees intentionally named sender fields, in saved placement order", () => {
  assert.deepEqual(
    automationVariables(fields).map((v) => [v.key, v.count]),
    [
      ["employee name", 2],
      ["pay", 1],
    ],
  );
  assert.throws(() =>
    currentAutomationVariables(fields, [
      { key: "Prefilled 1", value: "other" },
    ]),
  );
  assert.throws(() =>
    currentAutomationVariables(fields, [{ key: "Signature", value: "other" }]),
  );
});

test("proposal normalizes linked names, respects current copy values, and retains order", () => {
  const current = currentAutomationVariables(fields, [
    { key: "PAY", value: "$24/hour" },
  ]);
  const proposal = validateAssistantProposal(
    {
      message: "Review",
      changes: [
        { key: "pay", value: "$25/hour", reason: "Requested" },
        { key: "EMPLOYEE NAME", value: "Student", reason: "Requested" },
      ],
    },
    current,
  );
  assert.deepEqual(
    proposal.changes.map((c) => [c.key, c.previous, c.value]),
    [
      ["employee name", "Old name", "Student"],
      ["pay", "$24/hour", "$25/hour"],
    ],
  );
  assert.equal(proposalIsCurrent(proposal.changes, fields), false);
  assert.equal(
    proposalIsCurrent(
      proposal.changes,
      fields.map((f) =>
        "prefillKey" in f && f.prefillKey === "Pay"
          ? { ...f, prefillValue: "$24/hour" }
          : f,
      ),
    ),
    true,
  );
});

test("rejects invented fields, repeated keys and unchanged values", () => {
  const current = automationVariables(fields);
  const change = { key: "signature", value: "John", reason: "invalid" };
  assert.throws(() =>
    validateAssistantProposal({ message: "", changes: [change] }, current),
  );
  assert.throws(() =>
    validateAssistantProposal(
      {
        message: "",
        changes: [
          { ...change, key: "pay" },
          { ...change, key: "PAY" },
        ],
      },
      current,
    ),
  );
  assert.deepEqual(
    validateAssistantProposal(
      { message: "", changes: [{ ...change, key: "pay", value: "$22/hour" }] },
      current,
    ).changes,
    [],
  );
});

test("quick fill only matches exact saved names, never interprets or guesses missing data", () => {
  const variables = automationVariables(fields);
  const result = explicitFieldProposal(
    "Change Employee name to Student\n  \n Pay: $25/hour  ",
    variables,
  );
  assert.deepEqual(
    result?.changes.map((c) => [c.key, c.value]),
    [
      ["employee name", "Student"],
      ["pay", "$25/hour"],
    ],
  );
  assert.equal(
    explicitFieldProposal("Change name to Student", variables),
    null,
  );
  assert.equal(explicitFieldProposal("Prefilled 1: Fixed", variables), null);
  assert.equal(
    explicitFieldProposal("Read this resume and guess the pay", variables),
    null,
  );
});
