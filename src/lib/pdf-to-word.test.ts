import test from "node:test";
import assert from "node:assert/strict";
import { matchPdfFont, rebuildWordPages } from "./pdf-to-word.ts";
import {
  prepareWordFields,
  mergeWordFields,
  type WordBox,
} from "./word-prefills.ts";
import { senderVariables } from "./sender-variables.ts";

test("PDF subsets map to the bundled family and weight", () => {
  assert.deepEqual(matchPdfFont("ABCDEF+Inter-Ultra-Bold", "sans-serif"), {
    font: "Inter",
    bold: true,
    italic: false,
  });
  assert.deepEqual(matchPdfFont("TimesNewRomanPS-ItalicMT", "serif"), {
    font: "Tinos",
    bold: false,
    italic: true,
  });
  assert.equal(matchPdfFont("Unknown", "monospace").font, "Cousine");
});
test("PDF lines remain editable and artwork and explicit page boundaries survive", () => {
  const run = {
    font: "Inter",
    size: 14,
    x: 32,
    y: 52,
    width: 48,
    value: "First",
  };
  const sheet = {
    width: 816,
    height: 1056,
    runs: [{ ...run, value: "Second", y: 86 }, run],
    art: "data:image/png;base64,AA",
  };
  const { data, options } = rebuildWordPages([sheet, sheet]);
  assert.equal(options.width, 816);
  assert.deepEqual(
    data.main
      .filter((e) => e.type === "image")
      .map((e) => e.imgFloatPosition?.pageNo),
    [0, 1],
  );
  assert.equal(data.main.filter((e) => e.type === "pageBreak").length, 1);
  assert.deepEqual(
    data.main.filter((e) => !e.type && e.value.trim()).map((e) => e.value),
    ["First", "Second", "First", "Second"],
  );
});
const content = {
  options: { defaultSize: 16 },
  data: {
    main: [
      {
        value: "Dear {{Name}}, {{name}}",
        font: "Inter",
        bold: true,
        color: "#556677",
      },
    ],
  },
};
test("each occurrence gets its own field and a shared name, and the source is never cleared", () => {
  const { markers, printData } = prepareWordFields(content);
  assert.deepEqual(
    markers.map((m) => m.wordAnchor),
    ["name#0", "name#1"],
  );
  assert.equal(markers[0]!.textStyle.size, 12);
  assert.equal(markers[0]!.textStyle.bold, true);
  assert.equal(markers[0]!.textStyle.font, "Inter");
  assert.equal(
    printData.main.filter((e) => e.color === "rgba(0,0,0,0)").length,
    2,
  );
  assert.equal(content.data.main[0]?.value, "Dear {{Name}}, {{name}}");
  assert.throws(
    () =>
      prepareWordFields({
        options: {},
        data: { main: [{ value: "{{Name" }, { value: "}}" }] },
      }),
    /mixed formatting/,
  );
});
test("re-editing Word preserves manual fields, positions, values, and removed boxes", () => {
  const boxes: WordBox[] = prepareWordFields(content).markers.map(
    ({ wordAnchor, textStyle, prefillKey }, i) => ({
      wordAnchor,
      textStyle,
      prefillKey,
      page: i + 1,
      x: 0.1,
      y: 0.2,
      width: 0.3,
      height: 0.05,
    }),
  );
  const fields = mergeWordFields([], boxes, "employee", []);
  assert.equal(senderVariables(fields).length, 1);
  const restored = mergeWordFields(
    [
      { ...fields[0]!, x: 0.4, prefillValue: "Alex" },
      {
        ...fields[0]!,
        type: "signature",
        prefillKey: undefined,
        wordAnchor: undefined,
      },
    ],
    boxes,
    "employee",
    boxes,
  );
  assert.equal(restored.length, 2);
  assert.equal(restored[0]!.type, "signature");
  assert.equal(restored[1]!.prefillValue, "Alex");
  assert.equal(restored[1]!.x, 0.4);
  assert.equal(restored[1]!.required, false);
});
