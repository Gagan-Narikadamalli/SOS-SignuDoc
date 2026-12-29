"use client";
import { useState } from "react";
import { Search, X } from "lucide-react";
import {
  alternatives,
  bundledFonts,
  standardFonts,
  documentFonts,
  documentFontCss,
  type DocumentFont,
} from "@/lib/document-fonts";

const recent: DocumentFont[] = [];
function description(font: DocumentFont) {
  return Object.hasOwn(alternatives, font)
    ? font + " (" + alternatives[font as keyof typeof alternatives] + ")"
    : font;
}
export function FontPicker({
  value,
  onChange,
  writer = false,
}: {
  value: string;
  onChange: (name: DocumentFont) => void;
  writer?: boolean;
}) {
  const [query, setQuery] = useState<string | null>(null);
  const [last, setLast] = useState(() => [...recent]);
  const matches = (f: DocumentFont) =>
    description(f)
      .toLowerCase()
      .includes(query?.trim().toLowerCase() ?? "");
  function choose(name: DocumentFont) {
    recent.splice(
      0,
      recent.length,
      name,
      ...recent.filter((n) => n !== name).slice(0, 3),
    );
    setLast([...recent]);
    setQuery(null);
    onChange(name);
  }
  function group(label: string, items: readonly DocumentFont[]) {
    const filtered = items.filter(matches);
    if (!filtered.length) return null;
    return (
      <optgroup label={label}>
        {filtered.map((f) => (
          <option key={f} value={f} style={{ fontFamily: documentFontCss(f) }}>
            {description(f)}
          </option>
        ))}
      </optgroup>
    );
  }
  const found = documentFonts.filter(matches);
  const known = documentFonts.find((f) => f === value);
  return (
    <div className={writer ? "relative flex items-center" : "min-w-0"}>
      <div className="flex items-center gap-1">
        <select
          aria-label={writer ? "Font family" : "Font"}
          title={known ? description(known) : value}
          className={writer ? "w-40" : "field-input min-w-0 flex-1"}
          value={query === null ? value : ""}
          onChange={(e) => choose(e.target.value as DocumentFont)}
        >
          {query !== null ? (
            <option disabled value="">
              {found.length ? found.length + " matches" : "No matches"}
            </option>
          ) : !known ? (
            <option value={value}>{value}</option>
          ) : null}
          {query === null && group("Recently used", last)}
          {group("Document fonts", bundledFonts)}
          {group(
            "Desktop names · alternative in parentheses",
            Object.keys(alternatives) as DocumentFont[],
          )}
          {group("PDF standard", standardFonts)}
        </select>
        <button
          type="button"
          className="rounded p-1.5 hover:bg-slate-100"
          aria-label={query === null ? "Search fonts" : "Close font search"}
          title="Search fonts"
          onClick={() => setQuery(query === null ? "" : null)}
        >
          {query === null ? (
            <Search className="size-4" />
          ) : (
            <X className="size-4" />
          )}
        </button>
      </div>
      {query !== null && (
        <div
          className={
            writer
              ? "absolute top-full left-0 z-50 w-52 rounded-lg border bg-white p-2 shadow-lg"
              : "mt-2"
          }
        >
          <input
            autoFocus
            type="search"
            placeholder="Find a font"
            aria-label="Find a font"
            className="field-input w-full"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" || e.key === "Enter") {
                e.preventDefault();
                e.stopPropagation();
                if (e.key === "Enter" && found.length) choose(found[0]!);
                else setQuery(null);
              }
            }}
          />
          <div
            className="max-h-40 overflow-y-auto"
            role="group"
            aria-label="Matching fonts"
          >
            {found.map((f) => (
              <button
                key={f}
                type="button"
                className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-slate-100"
                style={{ fontFamily: documentFontCss(f) }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(f)}
              >
                {description(f)}
              </button>
            ))}
            {!found.length && <p className="p-2 text-sm">No matches</p>}
          </div>
        </div>
      )}
    </div>
  );
}
