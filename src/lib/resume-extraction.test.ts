import assert from "node:assert/strict";
import test from "node:test";
import { resumeFieldProposal } from "./resume-extraction.ts";
import { automationVariables } from "./document-assistant.ts";
const fields = automationVariables(
  [
    "Name",
    "Email",
    "Phone",
    "Pay",
    "Start Date",
    "End Date",
    "Location",
    "Previous Employer",
    "Prefilled 2",
  ].map((prefillKey) => ({ prefillKey, prefillValue: "" })),
);
test("local resume extraction updates only trustworthy candidate data and explicitly labeled previous employment", () => {
  const result = resumeFieldProposal(
    "Jordan Sample\njordan.sample@example.test\n(973) 555-0199\nPrevious Employer: Example Company\nStart Date: 2021-01-01\nPay: 25\nLocation: Boston",
    fields,
  );
  assert.deepEqual(
    result.proposal.changes.map((c) => [c.name, c.value]),
    [
      ["Name", "Jordan Sample"],
      ["Email", "jordan.sample@example.test"],
      ["Phone", "(973) 555-0199"],
      ["Previous Employer", "Example Company"],
    ],
  );
  assert.deepEqual(result.missing, [
    "Pay",
    "Start Date",
    "End Date",
    "Location",
  ]);
});
test("multiple emails, names and telephone numbers remain ambiguous", () => {
  const result = resumeFieldProposal(
    "Name: Jordan Sample\nName: Alex Example\njordan@example.test\nalex@example.test\n973-555-0199\n973-555-0198",
    fields,
  );
  assert.equal(result.proposal.changes.length, 0);
});
test("unverified heading is not treated as an identity", () => {
  assert.equal(
    resumeFieldProposal("New Jersey\nExperience\nSkills", fields).proposal
      .changes.length,
    0,
  );
});
