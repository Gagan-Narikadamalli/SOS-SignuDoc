"use client";

import { useState, useEffect } from "react";
import type { FieldPlacement } from "@/lib/schemas/field";
import { PdfPageCanvas } from "./pdf-page-canvas";
import { BoxText, initialStyle } from "./field-appearance";

export function PreviewLayer({
  fields,
  page,
  showGuides,
}: {
  fields: readonly (FieldPlacement & { id: string })[];
  page: { widthPt: number; heightPt: number };
  showGuides: boolean;
}) {
  const [rendered, setRendered] = useState<{ body: string; url: string }>();
  const [failure, setFailure] = useState<string>();
  const printed = fields.filter((f) => f.prefillKey && f.prefillValue?.trim());
  const body = printed.length
    ? JSON.stringify({
        widthPt: page.widthPt,
        heightPt: page.heightPt,
        fields: printed,
      })
    : "";
  const failed = failure === body;
  const url = rendered?.body === body ? rendered.url : undefined;
  useEffect(() => {
    if (!body) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    async function render() {
      try {
        const response = await fetch("/api/templates/preview", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
          signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setFailure(undefined);
        setRendered({ body, url: objectUrl });
      } catch {
        if (!controller.signal.aborted) setFailure(body);
      }
    }
    const timer = window.setTimeout(() => void render(), 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      setRendered(undefined);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [body]);

  return (
    <>
      {body &&
        (failed ? (
          <p
            role="alert"
            className="notice notice-danger absolute inset-x-0 top-0 z-10"
          >
            Could not render sender text. Return to editing and retry Preview.
          </p>
        ) : url ? (
          <PdfPageCanvas documentUrl={url} pageNumber={1} transparent />
        ) : (
          <p
            className="absolute inset-x-0 top-0 bg-white p-2 text-center"
            role="status"
          >
            Rendering sender text…
          </p>
        ))}
      {showGuides &&
        fields.map((field) => {
          const sender = Boolean(field.prefillKey);
          const answered = sender && field.prefillValue?.trim();
          const label = sender
            ? /^Prefilled \d+$/i.test(field.prefillKey!)
              ? "Prefilled"
              : field.prefillKey!
            : field.label ||
              {
                signature: "Sign here",
                initials: "Initials",
                checkbox: "",
                radio: "",
                date: "Date",
                text: "Text",
                dropdown: "Choose",
                name: "Name",
                number: "Number",
              }[field.type];
          return (
            <div
              key={field.id}
              className={
                "absolute overflow-hidden outline-1 " +
                (sender
                  ? "outline-sky-600"
                  : "bg-amber-100/70 outline-amber-600") +
                (field.type === "radio" ? " rounded-full" : " rounded-xs")
              }
              style={{
                top: field.y * 100 + "%",
                left: field.x * 100 + "%",
                height: field.height * 100 + "%",
                width: field.width * 100 + "%",
              }}
            >
              {!answered && (
                <BoxText
                  style={field.textStyle ?? initialStyle(field.type)}
                  text={label}
                  pageWidth={page.widthPt}
                />
              )}
            </div>
          );
        })}
    </>
  );
}
