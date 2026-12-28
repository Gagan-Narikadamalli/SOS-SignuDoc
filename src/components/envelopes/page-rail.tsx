"use client";

import { useEffect, useMemo, useRef } from "react";
import type { PdfDocumentProxy } from "./pdf-page-canvas";
import type { FieldPlacement } from "@/lib/schemas/field";
import type { PageSize } from "@/lib/nearby-text";

export type Paper = PageSize & { pageNumber: number };

// Thumbnails share the PDF.js document used by the full page. Keep only
// canvases in and near the visible strip allocated, even for long PDFs.
function MiniPage({
  pdf,
  index,
}: {
  pdf: PdfDocumentProxy | null;
  index: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !pdf) return;
    let cancel: (() => void) | undefined;
    let generation = 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const token = ++generation;
        cancel?.();
        if (!entry?.isIntersecting) {
          canvas.width = 0;
          canvas.height = 0;
          return;
        }
        void pdf
          .getPage(index)
          .then(
            async (page: Awaited<ReturnType<PdfDocumentProxy["getPage"]>>) => {
              if (generation !== token) return;
              const base = page.getViewport({ scale: 1 });
              const viewport = page.getViewport({
                scale: Math.min(400 / base.width, 560 / base.height),
              });
              canvas.width = Math.round(viewport.width);
              canvas.height = Math.round(viewport.height);
              const task = page.render({ canvas, viewport });
              cancel = () => task.cancel();
              await task.promise;
            },
          )
          .catch(() => {
            /* Keep the page button available during navigation. */
          });
      },
      { rootMargin: "240px" },
    );
    observer.observe(canvas);
    return () => {
      generation++;
      observer.disconnect();
      cancel?.();
    };
  }, [pdf, index]);
  return (
    <canvas
      ref={ref}
      width={0}
      height={0}
      aria-hidden="true"
      className="absolute inset-0 size-full"
    />
  );
}

export function PageRail({
  pdf,
  pages,
  active,
  fields,
  go,
}: {
  pdf: PdfDocumentProxy | null;
  pages: readonly Paper[];
  active: number;
  fields: readonly FieldPlacement[];
  go: (page: number) => void;
}) {
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = rail.current;
    const item = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !item) return;
    const view = list.getBoundingClientRect(),
      rect = item.getBoundingClientRect();
    if (rect.top < view.top || rect.bottom > view.bottom)
      list.scrollTop += rect.top - view.top - 8;
    if (rect.left < view.left || rect.right > view.right)
      list.scrollLeft += rect.left - view.left - 8;
  }, [active, pages.length]);
  const grouped = useMemo(() => {
    const map = new Map<number, FieldPlacement[]>();
    for (const f of fields) {
      const group = map.get(f.page) ?? [];
      group.push(f);
      map.set(f.page, group);
    }
    return map;
  }, [fields]);
  return (
    <section
      aria-label="Page previews"
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <strong className="text-sm">Pages</strong>
        <span className="text-xs text-(--secondary)">
          {pages.length} · {fields.length} fields
        </span>
      </div>
      <div
        ref={rail}
        className="flex min-h-0 gap-3 overflow-auto overscroll-contain p-2 lg:flex-col"
      >
        {pages.map((p) => {
          const num = p.pageNumber,
            boxes = grouped.get(num) ?? [];
          return (
            <button
              type="button"
              key={num}
              aria-current={num === active ? "page" : undefined}
              aria-label={"Go to page " + num}
              className="group w-20 shrink-0 cursor-pointer text-left lg:mx-auto lg:w-full lg:max-w-[142px]"
              onClick={() => go(num)}
            >
              <span
                className={
                  "relative block overflow-hidden rounded-md bg-white shadow-sm ring-2 " +
                  (num === active
                    ? "ring-(--accent)"
                    : "ring-slate-200 group-hover:ring-(--accent)")
                }
                style={{ aspectRatio: p.widthPt + "/" + p.heightPt }}
              >
                <MiniPage pdf={pdf} index={num} />
                {boxes.map((f, i) => (
                  <span
                    key={i}
                    className={
                      "absolute rounded-[1px] outline-1 " +
                      (f.prefillKey
                        ? "bg-sky-200/60 outline-sky-500"
                        : "bg-amber-200/60 outline-amber-500")
                    }
                    style={{
                      left: f.x * 100 + "%",
                      top: f.y * 100 + "%",
                      width: f.width * 100 + "%",
                      height: f.height * 100 + "%",
                    }}
                  />
                ))}
                <span
                  className={
                    "absolute left-0 top-0 rounded-br-md px-2 py-0.5 text-xs font-bold " +
                    (num === active
                      ? "bg-(--accent) text-white"
                      : "bg-slate-200 text-slate-800")
                  }
                >
                  {num}
                </span>
              </span>
              <span className="mt-1 block text-center text-xs text-(--secondary)">
                {boxes.length === 1 ? "1 field" : boxes.length + " fields"}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
