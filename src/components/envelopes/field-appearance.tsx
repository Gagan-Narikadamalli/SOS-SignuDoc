import { useRef, useLayoutEffect, type CSSProperties } from "react";
import { AlignLeft, AlignCenter, AlignRight, Bold, Italic } from "lucide-react";
import type { FieldPlacement, FieldTextStyle } from "@/lib/schemas/field";

type PageSize = { widthPt: number; heightPt: number };
export function initialStyle(type: string): FieldTextStyle {
  return {
    font: "Helvetica",
    size: 12,
    bold: false,
    italic: false,
    align: type === "date" || type === "name" ? "center" : "left",
  };
}

export function fontCss(
  style: FieldTextStyle,
  pageWidth: number,
): CSSProperties {
  return {
    fontFamily: {
      Helvetica: "Arial, Helvetica, sans-serif",
      Times: "'Times New Roman', Times, serif",
      Courier: "'Courier New', Courier, monospace",
    }[style.font],
    fontWeight: style.bold ? 700 : 400,
    fontStyle: style.italic ? "italic" : "normal",
    fontSize: (style.size / pageWidth) * 100 + "cqw",
    textAlign: style.align,
    lineHeight: 1.15,
    letterSpacing: "normal",
  };
}

export function BoxText({
  style,
  text,
  pageWidth,
}: {
  style: FieldTextStyle;
  text: string;
  pageWidth: number;
}) {
  const boxRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const box = boxRef.current,
      content = box?.firstElementChild;
    if (!box || !(content instanceof HTMLElement)) return;
    // The field has a fixed size. Keep every word visible, also on the
    // read-only signing screen, as the document zoom or box changes.
    function fit() {
      if (!box || !(content instanceof HTMLElement)) return;
      content.style.fontSize = "inherit";
      const preferred = parseFloat(getComputedStyle(box).fontSize);
      let low = 0,
        high = preferred;
      if (
        content.scrollHeight <= box.clientHeight &&
        content.scrollWidth <= box.clientWidth
      )
        return;
      for (let i = 0; i < 10; i++) {
        const size = (high + low) / 2;
        content.style.fontSize = size + "px";
        if (
          content.scrollHeight > box.clientHeight ||
          content.scrollWidth > box.clientWidth
        )
          high = size;
        else low = size;
      }
      content.style.fontSize = low + "px";
    }
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, [text, style, pageWidth]);
  return (
    <span
      ref={boxRef}
      style={fontCss(style, pageWidth)}
      className="pointer-events-none flex size-full items-center overflow-hidden px-[2px] text-[#1f1f1f]"
    >
      <span className="w-full whitespace-pre-wrap [overflow-wrap:anywhere]">
        {text}
      </span>
    </span>
  );
}

type Change = Pick<Partial<FieldPlacement>, "width" | "height" | "textStyle">;
export function FieldAppearance({
  field,
  page,
  onChange,
}: {
  field: FieldPlacement;
  page: PageSize;
  onChange: (patch: Change) => void;
}) {
  const style = field.textStyle ?? initialStyle(field.type);
  const patch = (part: Partial<FieldTextStyle>) =>
    onChange({ textStyle: { ...style, ...part } });
  const textual = ["text", "name", "date", "number", "dropdown"].includes(
    field.type,
  );
  return (
    <div className="space-y-3">
      {textual && (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_4.75rem] gap-2">
            <label className="text-xs font-semibold">
              Font
              <select
                className="field-input mt-1"
                value={style.font}
                onChange={(e) =>
                  patch({ font: e.target.value as FieldTextStyle["font"] })
                }
              >
                <option>Helvetica</option>
                <option>Times</option>
                <option>Courier</option>
              </select>
            </label>
            <label className="text-xs font-semibold">
              Size (pt)
              <input
                className="field-input mt-1"
                type="number"
                min="6"
                max="72"
                key={style.size}
                defaultValue={style.size}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                onBlur={(e) => {
                  const size = Math.min(
                    72,
                    Math.max(
                      6,
                      Math.round(Number(e.target.value) || style.size),
                    ),
                  );
                  e.target.value = String(size);
                  patch({ size });
                }}
              />
            </label>
          </div>
          <div className="segmented flex">
            {(["bold", "italic", "left", "center", "right"] as const).map(
              (action) => {
                const Icon = {
                  bold: Bold,
                  italic: Italic,
                  left: AlignLeft,
                  center: AlignCenter,
                  right: AlignRight,
                }[action];
                const toggle = action === "bold" || action === "italic";
                return (
                  <button
                    type="button"
                    key={action}
                    title={action}
                    aria-label={action}
                    aria-pressed={
                      toggle ? style[action] : style.align === action
                    }
                    className="segmented-item flex flex-1 justify-center"
                    onClick={() =>
                      patch(
                        toggle
                          ? { [action]: !style[action] }
                          : { align: action },
                      )
                    }
                  >
                    <Icon className="size-4" />
                  </button>
                );
              },
            )}
          </div>
          <p className="text-xs text-(--secondary)">
            {!field.textStyle ? "Automatic sizing until you set a style. " : ""}
            Long text shrinks to fit. Check Preview before saving.
          </p>
        </>
      )}
      <div className="grid grid-cols-2 gap-2">
        {(["width", "height"] as const).map((axis) => {
          const extent = axis === "width" ? page.widthPt : page.heightPt;
          const limit = 1 - (axis === "width" ? field.x : field.y);
          const points = Math.round(field[axis] * extent * 10) / 10;
          return (
            <label key={axis} className="text-xs font-semibold">
              {axis === "width" ? "Width" : "Height"} (pt)
              <input
                className="field-input mt-1"
                type="number"
                min="1"
                step="0.5"
                max={limit * extent}
                key={points}
                defaultValue={points}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                onBlur={(e) => {
                  const size = Math.min(
                    limit,
                    Math.max(1, Number(e.target.value) || points) / extent,
                  );
                  e.target.value = String(Math.round(size * extent * 10) / 10);
                  onChange({ [axis]: size });
                }}
              />
            </label>
          );
        })}
      </div>
    </div>
  );
}
