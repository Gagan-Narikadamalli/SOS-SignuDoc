"use client";
import { useState } from "react";
import { isNamedSenderVariable } from "@/lib/document-assistant";
import { senderVariableKey, senderVariables } from "@/lib/sender-variables";
import type { FieldPlacement } from "@/lib/schemas/field";

export function SenderFieldList({
  fields,
  onValue,
  onJump,
  activeKey,
  template = false,
  disabled = false,
  recipientName,
  query = "",
}: {
  fields: readonly FieldPlacement[];
  onValue: (key: string, value: string) => void;
  onJump: (field: FieldPlacement) => void;
  activeKey?: string;
  template?: boolean;
  disabled?: boolean;
  recipientName?: string;
  query?: string;
}) {
  const groups = senderVariables(fields);
  const [search, setSearch] = useState("");
  if (!groups.length) return null;
  const q = (query || search).trim().toLowerCase();
  const items = groups
    .map((group, i) => ({ ...group, number: i + 1 }))
    .filter((g) => ("field " + g.number + " " + g.key).includes(q));
  return (
    <section className="min-w-0 space-y-3">
      <div className="flex items-center justify-between gap-1">
        <h2 className="text-sm font-extrabold">
          {template ? "Sender defaults" : "Personalize sender fields"}
        </h2>
        <span className="pill bg-sky-50 text-sky-800">{groups.length}</span>
      </div>
      <p className="text-xs leading-5 text-(--secondary)">
        {template
          ? "Defaults are saved in the template. Save a descriptive name in Field settings to enable chat updates and link matching names."
          : "Edit any value once to update its linked boxes. Only named fields are eligible for chat automation."}
      </p>
      {groups.length > 4 && !query && (
        <input
          type="search"
          aria-label="Find sender fields"
          className="field-input"
          placeholder="Find a field"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}
      {!items.length && (
        <p className="text-xs text-(--secondary)">No matching fields</p>
      )}
      {items.map((g) => {
        const linked = fields.filter(
          (f) => f.prefillKey && senderVariableKey(f.prefillKey) === g.key,
        );
        const label = "Field " + g.number + " · " + g.name;
        return (
          <div
            key={g.key}
            className={
              "rounded-xl border p-2.5 " +
              (activeKey === g.key
                ? "border-sky-400 bg-sky-50"
                : "border-(--border-strong) bg-white")
            }
          >
            <label className="block text-[13px] font-bold wrap-anywhere">
              {label}
              <span className="ml-1.5 rounded bg-(--page) px-1 py-0.5 text-[10px] font-semibold text-(--secondary)">
                {isNamedSenderVariable(g.name) ? "Named" : "Manual"}
              </span>
              <textarea
                aria-label={label}
                data-sender-key={g.key}
                className="field-input mt-1.5 min-h-10 w-full resize-y font-normal"
                rows={Math.min(5, Math.max(1, Math.ceil(g.value.length / 29)))}
                disabled={disabled}
                maxLength={5000}
                value={g.value}
                onFocus={() => {
                  if (activeKey !== g.key) onJump(linked[0]!);
                }}
                onChange={(e) => onValue(g.key, e.target.value)}
                placeholder={
                  template
                    ? "Optional shared default"
                    : "Enter value before sending"
                }
              />
            </label>
            <div className="mt-1.5 flex flex-wrap items-center gap-1 text-xs">
              {linked.length > 1 && (
                <span className="mr-1 text-(--secondary)">
                  {linked.length} linked
                </span>
              )}
              {linked.map((field, i) => (
                <button
                  type="button"
                  key={i}
                  className="cursor-pointer rounded-md bg-sky-100 px-1.5 py-1 font-semibold text-sky-900 hover:bg-sky-200"
                  aria-label={
                    "Show " +
                    g.name +
                    " on page " +
                    field.page +
                    ", occurrence " +
                    (i + 1)
                  }
                  onClick={() => onJump(field)}
                >
                  P. {field.page}
                </button>
              ))}
              {recipientName &&
                /^(?:employee |full |recipient |signer )?name$/i.test(
                  g.name,
                ) && (
                  <button
                    type="button"
                    className="ml-auto cursor-pointer font-bold text-(--accent-ink)"
                    disabled={disabled}
                    onClick={() => onValue(g.key, recipientName)}
                  >
                    Use recipient name
                  </button>
                )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
