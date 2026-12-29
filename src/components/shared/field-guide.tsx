"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Check,
  Minus,
  Plus,
} from "lucide-react";

export function FieldGuide({
  remaining,
  page,
  total,
  fieldTotal,
  completed,
  label,
  hint,
  onNext,
  onPrevious,
  startLabel = "Next field",
  onComplete,
  completionLabel = "Review",
  insidePanel = false,
}: {
  remaining: number;
  page: number;
  total: number;
  fieldTotal: number;
  completed: number;
  label?: string;
  hint?: string;
  onNext: () => void;
  onPrevious: () => void;
  startLabel?: string;
  onComplete?: () => void;
  completionLabel?: string;
  insidePanel?: boolean;
}) {
  const [minimized, setMinimized] = useState(false);
  const percentage = fieldTotal
    ? Math.min(100, Math.max(0, (100 * completed) / fieldTotal))
    : 100;
  return (
    <section
      aria-label="Guided fields"
      className={`sticky ${insidePanel ? "top-0" : "top-[4.5rem]"} z-10 rounded-xl border border-sky-200 bg-white px-3 py-2.5 shadow-sm`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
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
            title="Previous incomplete field"
            disabled={!remaining}
            onClick={onPrevious}
          >
            <ChevronLeft className="size-4" />
          </button>
        )}
        <button
          type="button"
          className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg bg-sky-800 px-3 text-sm font-bold text-white transition hover:bg-sky-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={!remaining && !onComplete}
          onClick={remaining ? onNext : onComplete}
        >
          {remaining ? startLabel : onComplete ? completionLabel : "Complete"}
          {remaining ? (
            <ChevronRight className="size-4" />
          ) : (
            <Check className="size-4" />
          )}
        </button>
        <button
          type="button"
          className="btn-quiet min-h-9 px-2 text-xs"
          aria-label={minimized ? "Expand field guide" : "Minimize field guide"}
          aria-expanded={!minimized}
          title={minimized ? "Expand" : "Minimize"}
          onClick={() => setMinimized((v) => !v)}
        >
          {minimized ? (
            <Plus className="size-4" />
          ) : (
            <Minus className="size-4" />
          )}
        </button>
      </div>
      {!minimized && (
        <div className="mt-2">
          <div className="flex items-center justify-between gap-2 text-xs text-(--secondary)">
            <span>
              {completed} of {fieldTotal} completed
            </span>
            {hint && remaining > 0 && (
              <span className="text-right">{hint}</span>
            )}
          </div>
          <div
            role="progressbar"
            aria-label="Required field progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(percentage)}
            className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"
          >
            <div
              className={`h-full rounded-full ${remaining ? "bg-sky-700" : "bg-emerald-600"} motion-safe:transition-[width]`}
              style={{ width: `${percentage}%` }}
            />
          </div>
        </div>
      )}
    </section>
  );
}

export function FieldGuideMarker({
  field,
  label = "Fill here",
  related = false,
}: {
  field: { x: number; y: number; width: number; height: number };
  label?: string;
  related?: boolean;
}) {
  const below = field.y < 0.055 && field.y + field.height < 0.94;
  const right = field.x > 0.7;
  return (
    <div
      data-guide-marker
      aria-hidden="true"
      className={`pointer-events-none absolute z-10 rounded-sm ${related ? "ring-2 ring-sky-400/70" : "ring-[3px] ring-sky-500 motion-safe:animate-[pulse_1s_ease-in-out_2]"}`}
      style={{
        left: `${field.x * 100}%`,
        top: `${field.y * 100}%`,
        width: `${field.width * 100}%`,
        height: `${field.height * 100}%`,
      }}
    >
      {!related && (
        <span
          className={`absolute ${right ? "right-0" : "left-0"} flex items-center gap-1 whitespace-nowrap rounded bg-sky-800 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm ${below ? "top-full" : "bottom-full"}`}
        >
          <ArrowDown className={`size-3 ${below ? "rotate-180" : ""}`} />{" "}
          {label}
        </span>
      )}
    </div>
  );
}

export type GuideTarget = {
  id: string;
  request: number;
  advanceOnCommit?: boolean;
};
// Wait for both the actual field and its rendered PDF. Never focus an
// overlay from a previous page or refocus a user just because they zoomed.
export function useGuidedFieldFocus(target: GuideTarget | null, ready = true) {
  const focused = useRef<GuideTarget | null>(null);
  useEffect(() => {
    if (!target || !ready || focused.current === target) return;
    let frame = 0;
    let timer = 0;
    const deadline = performance.now() + 15000;
    const locate = () => {
      const element = document.querySelector<HTMLElement>(
        `[data-guide-field="${CSS.escape(target.id)}"]`,
      );
      const viewport = element?.closest("[data-field-viewport]");
      const page = viewport?.querySelector("[data-pdf-ready]");
      if (!element || !page || page.getAttribute("data-pdf-ready") !== "true") {
        if (performance.now() < deadline) timer = window.setTimeout(locate, 60);
        return;
      }
      const control = element.matches("button,input,textarea,select")
        ? element
        : element.querySelector<HTMLElement>(
            "textarea,input,select,button:not([aria-label^='Resize'])",
          );
      // Scroll first, then focus without causing a competing scroll.
      element.scrollIntoView({
        block: "center",
        inline: "nearest",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
      (control ?? element).focus({ preventScroll: true });
      focused.current = target;
    };
    frame = requestAnimationFrame(locate);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [target, ready]);
}
