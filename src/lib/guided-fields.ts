import { senderVariableKey } from "./sender-variables.ts";

type Position = { page: number; x: number; y: number; id?: string };

export function compareFieldPosition(a: Position, b: Position) {
  return (
    a.page - b.page ||
    a.y - b.y ||
    a.x - b.x ||
    (a.id ?? "").localeCompare(b.id ?? "")
  );
}

// Match send validation: every occurrence of a sender variable must agree
// and be nonblank. Sender prefills don't use the signer's required flag.
export function pendingSenderFields<
  T extends Position & { prefillKey?: string; prefillValue?: string },
>(fields: readonly T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const field of [...fields].sort(compareFieldPosition)) {
    if (!field.prefillKey) continue;
    const key = senderVariableKey(field.prefillKey);
    const group = groups.get(key);
    if (group) group.push(field);
    else groups.set(key, [field]);
  }
  return [...groups.values()].flatMap((group) => {
    const value = group[0]!.prefillValue?.trim() ?? "";
    return !value || group.some((f) => (f.prefillValue?.trim() ?? "") !== value)
      ? [group[0]!]
      : [];
  });
}

export function nextPendingField<T extends Position>(
  pending: readonly T[],
  current: Position | undefined,
  backward = false,
): T | undefined {
  const ordered = [...pending].sort(compareFieldPosition);
  if (!current) return backward ? ordered.at(-1) : ordered[0];
  const matches = (f: T) =>
    backward
      ? compareFieldPosition(f, current) < 0
      : compareFieldPosition(f, current) > 0;
  return (
    (backward ? ordered.findLast(matches) : ordered.find(matches)) ??
    (backward ? ordered.at(-1) : ordered[0])
  );
}

export function pendingSignerFields<
  T extends Position & { type: string; groupId?: string; required: boolean },
>(fields: readonly T[], needsAnswer: (field: T) => boolean): T[] {
  const seen = new Set<string>();
  return [...fields].sort(compareFieldPosition).filter((field) => {
    if (!needsAnswer(field)) return false;
    if (
      (field.type === "radio" || field.type === "checkbox") &&
      field.groupId
    ) {
      const key = field.type + ":" + field.groupId;
      if (seen.has(key)) return false;
      seen.add(key);
    }
    return true;
  });
}

export function sameAnswerField(
  a: { id?: string; groupId?: string; type: string },
  b: { id?: string; groupId?: string; type: string },
) {
  return (
    (!!a.id && a.id === b.id) ||
    (a.type === b.type &&
      (a.type === "radio" || a.type === "checkbox") &&
      !!a.groupId &&
      a.groupId === b.groupId)
  );
}
