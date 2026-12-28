"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ChevronLeft, ChevronRight } from "lucide-react";

export function FieldGuide({
  remaining,
  page,
  total,
  label,
  onNext,
  onPrevious,
  startLabel = "Next field",
}: {
  remaining: number;
  page: number;
  total: number;
  label?: string;
  onNext: () => void;
  onPrevious: () => void;
  startLabel?: string;
}) {
  const [minimized, setMinimized] = useState(false);
  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-sky-200 bg-white px-3 py-2 shadow-sm">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-sky-900" aria-live="polite">
          {remaining
            ? `${remaining} field${remaining === 1 ? "" : "s"} remaining`
            : "All required fields complete"}
        </p>
        {!minimized && (
          <p className="truncate text-xs text-(--secondary)">
            Page {page} of {total}
            {label ? ` · ${label}` : ""}
          </p>
        )}
      </div>
      {!minimized && (
        <button
          type="button"
          className="btn-quiet min-h-9 px-2"
          aria-label="Previous field"
          disabled={!remaining}
          onClick={onPrevious}
        >
          <ChevronLeft className="size-4" />
        </button>
      )}
      <button
        type="button"
        className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg bg-sky-800 px-3 text-sm font-bold text-white transition hover:bg-sky-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
        disabled={!remaining}
        onClick={onNext}
      >
        {startLabel}
        <ChevronRight className="size-4" />
      </button>
      <button
        type="button"
        className="btn-quiet min-h-9 px-2 text-xs"
        aria-expanded={!minimized}
        onClick={() => setMinimized((v) => !v)}
      >
        {minimized ? "Expand" : "Minimize"}
      </button>
    </div>
  );
}

export function FieldGuideMarker({
  field,
}: {
  field: { x: number; y: number; width: number; height: number };
}) {
  const below = field.y < 0.055;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute z-10 rounded-sm ring-[3px] ring-sky-500 motion-safe:animate-[pulse_1s_ease-in-out_2]"
      style={{
        left: `${field.x * 100}%`,
        top: `${field.y * 100}%`,
        width: `${field.width * 100}%`,
        height: `${field.height * 100}%`,
      }}
    >
      <span
        className={`absolute left-0 flex items-center gap-1 whitespace-nowrap rounded bg-sky-800 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm ${below ? "top-full" : "bottom-full"}`}
      >
        <ArrowDown className={`size-3 ${below ? "rotate-180" : ""}`} /> Fill
        here
      </span>
    </div>
  );
}

export type GuideTarget = { id: string; request: number };
export function useGuidedFieldFocus(target: GuideTarget | null, ready = true) {
  useEffect(() => {
    if (!target || !ready) return;
    let frame = 0;
    let attempts = 0;
    const locate = () => {
      const element = document.querySelector<HTMLElement>(
        `[data-guide-field="${CSS.escape(target.id)}"]`,
      );
      if (!element) {
        if (++attempts < 120) frame = requestAnimationFrame(locate);
        return;
      }
      const control = element.matches("button,input,textarea,select")
        ? element
        : element.querySelector<HTMLElement>(
            "textarea,input,select,button:not([aria-label^='Resize'])",
          );
      (control ?? element).focus({ preventScroll: true });
      element.scrollIntoView({
        block: "center",
        inline: "nearest",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    };
    frame = requestAnimationFrame(locate);
    return () => cancelAnimationFrame(frame);
  }, [target, ready]);
}
