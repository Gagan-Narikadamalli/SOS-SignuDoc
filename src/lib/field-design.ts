import type { FieldType } from "./types/domain.ts";

const labels: Record<FieldType, string> = {
  text: "Text",
  name: "Name",
  date: "Date",
  signature: "Signature",
  initials: "Initials",
  dropdown: "Dropdown",
  checkbox: "Checkbox",
  radio: "Radio button",
  number: "Number",
};

type Box = { type: FieldType; prefillKey?: string };

// Placement order is independent of page, signer and drag position. The
// ordinal is for people only. Database IDs and named links never use it.
export function numberedFields<T extends Box>(fields: readonly T[]) {
  const counts = new Map<string, number>();
  return fields.map((field) => {
    const kind = field.prefillKey ? "Prefilled" : labels[field.type];
    const index = (counts.get(kind) ?? 0) + 1;
    counts.set(kind, index);
    return { field, name: kind + " " + index };
  });
}

// An automatic variable follows its first remaining box. Change all its
// occurrences together, even when two automatic names swap in a single edit.
export function renumberPrefills<T extends Box>(fields: T[]): T[] {
  const names = new Map<string, string>();
  for (const { field, name } of numberedFields(fields)) {
    const key = field.prefillKey?.toLowerCase();
    if (key && /^prefilled [1-9]\d*$/.test(key) && !names.has(key))
      names.set(key, name);
  }
  return fields.map((field) => {
    const name = field.prefillKey && names.get(field.prefillKey.toLowerCase());
    return name && name !== field.prefillKey
      ? { ...field, prefillKey: name }
      : field;
  });
}
export function nextPrefill(fields: readonly Box[]) {
  return "Prefilled " + (fields.filter((f) => f.prefillKey).length + 1);
}
