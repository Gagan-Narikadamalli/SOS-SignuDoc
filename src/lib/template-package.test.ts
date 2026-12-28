import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTemplatePackage } from "./template-package.ts";

const base = {
  version: 1,
  name: "Example",
  filename: "example.pdf",
  pdf: btoa("%PDF-1.7\n"),
  pages: 2,
  roles: [{ id: "employee", name: "Employee", kind: "signer" }],
  fields: [
    {
      id: "old-field-id",
      envelopeId: "old-envelope-id",
      signerId: "employee",
      type: "text",
      page: 2,
      x: 0.1,
      y: 0.2,
      width: 0.3,
      height: 0.1,
      required: false,
      prefillKey: "Name",
      prefillValue: "",
    },
  ],
};
test("preserves reusable named fields and strips instance identifiers", async () => {
  const result = parseTemplatePackage(JSON.stringify(base), 25);
  assert.equal(result.fields[0]?.prefillKey, "Name");
  assert.equal(result.fields[0]?.prefillValue, "");
  assert.equal("id" in result.fields[0]!, false);
  assert.equal("envelopeId" in result.fields[0]!, false);
  assert.equal(await result.file.text(), "%PDF-1.7\n");
});
test("rejects missing pages, invalid PDFs and unknown signer assignments", () => {
  for (const input of [
    { ...base, pages: 1 },
    { ...base, pdf: btoa("not a PDF") },
    { ...base, fields: [{ ...base.fields[0], signerId: "unknown" }] },
    { ...base, fields: [{ ...base.fields[0], width: 1.2 }] },
  ])
    assert.throws(() => parseTemplatePackage(JSON.stringify(input), 25));
});
