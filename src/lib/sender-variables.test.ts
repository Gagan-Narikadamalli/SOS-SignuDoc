import { test } from "node:test";
import assert from "node:assert/strict";
import { senderVariables, senderVariableProblem, setSenderVariableValue } from "./sender-variables.ts";
test("repeated sender variables share values, normal fields remain untouched", () => {
 const signature = { prefillKey: undefined, prefillValue: undefined, type: "signature" };
 const fields: Array<{prefillKey?: string; prefillValue?: string; type?: string}> = [{prefillKey:"Name"}, {prefillKey:"name"}, {prefillKey:"Salary"}, signature];
 const named = setSenderVariableValue(fields,"NAME","Candidate A");
 assert.equal(named[0].prefillValue,"Candidate A"); assert.equal(named[1].prefillValue,"Candidate A");
 assert.equal(named[3],signature); assert.ok(senderVariableProblem(named));
 const filled = setSenderVariableValue(named,"Salary","$60,000");
 assert.equal(senderVariableProblem(filled),null); assert.equal(senderVariables(filled).length,2);
});
test("mismatched values block send", () => {
 assert.ok(senderVariableProblem([{prefillKey:"Name",prefillValue:"A"},{prefillKey:"name",prefillValue:"B"}]));
});
