// Sender-only values are grouped by a case-insensitive variable name.
export type SenderVariableField = { prefillKey?: string; prefillValue?: string };
export function senderVariableKey(name: string): string {
  return name.trim().toLowerCase();
}
export function senderVariables(fields: readonly SenderVariableField[]) {
  const groups = new Map<string, { key: string; name: string; value: string; count: number }>();
  for (const field of fields) {
    if (!field.prefillKey) continue;
    const key = senderVariableKey(field.prefillKey);
    const current = groups.get(key);
    if (current) current.count++;
    else groups.set(key, { key, name: field.prefillKey.trim(), value: field.prefillValue ?? "", count: 1 });
  }
  return [...groups.values()];
}
export function senderVariableProblem(fields: readonly SenderVariableField[]): string | null {
  const values = new Map<string, string>();
  for (const field of fields) {
    if (!field.prefillKey) continue;
    const key = senderVariableKey(field.prefillKey), value = field.prefillValue?.trim() ?? "";
    if (!value) return "Fill the sender variable “" + field.prefillKey + "” before sending.";
    if (values.has(key) && values.get(key) !== value) return "Sender variable “" + field.prefillKey + "” has different values. Fill it once in Sender variables.";
    values.set(key, value);
  }
  return null;
}
export function setSenderVariableValue<T extends SenderVariableField>(fields: readonly T[], key: string, value: string): T[] {
  return fields.map(field => field.prefillKey && senderVariableKey(field.prefillKey) === senderVariableKey(key) ? { ...field, prefillValue: value } : field);
}
