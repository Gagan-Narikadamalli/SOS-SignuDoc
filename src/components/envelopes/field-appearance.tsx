import { validationKinds } from "@/lib/text-rules";
import { setGeometryPoint } from "@/lib/field-operations";
import { autoSizes } from "@/lib/prefill-size";
import { FontPicker } from "@/components/ui/font-picker";
import { documentFontCss } from "@/lib/document-fonts";
import { useRef, useLayoutEffect, type CSSProperties } from "react";
import {
  AlignJustify,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Bold,
  Italic,
  Underline,
  Strikethrough,
} from "lucide-react";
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
    fontFamily: documentFontCss(style.font),
    color: style.color,
    backgroundColor: style.highlight,
    textDecoration:
      [style.underline ? "underline" : "", style.strike ? "line-through" : ""]
        .join(" ")
        .trim() || "none",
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
    document.fonts?.addEventListener("loadingdone", fit);
    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener("loadingdone", fit);
    };
  }, [text, style, pageWidth]);
  return (
    <span
      ref={boxRef}
      style={{ ...fontCss(style, pageWidth), backgroundColor: undefined }}
      className="pointer-events-none flex size-full items-center overflow-hidden px-[2px] text-[#1f1f1f]"
    >
      <span className="w-full whitespace-pre-wrap [overflow-wrap:anywhere]">
        <span style={{ backgroundColor: style.highlight }}>{text}</span>
      </span>
    </span>
  );
}

type Change = Pick<
  Partial<FieldPlacement>,
  "x" | "y" | "width" | "height" | "textStyle"
>;
export function FieldAppearance({
  toolbar = false,
  field,
  page,
  onChange,
}: {
  toolbar?: boolean;
  field: FieldPlacement;
  page: PageSize;
  onChange: (patch: Change) => void;
}) {
  const style = field.textStyle ?? initialStyle(field.type);
  const patch = (part: Partial<FieldTextStyle>) =>
    onChange({
      textStyle: {
        ...style,
        ...part,
        ...(field.prefillKey ? { matchDocument: false } : {}),
      },
    });
  const textual = ["text", "name", "date", "number", "dropdown"].includes(
    field.type,
  );
  return (
    <div
      className={
        toolbar ? "flex items-center justify-center gap-4" : "space-y-3"
      }
      role={toolbar ? "toolbar" : undefined}
      aria-label={toolbar ? "Field formatting" : undefined}
    >
      {textual && (
        <>
          <div className={toolbar ? "contents" : "space-y-3 lg:hidden"}>
            <div
              className={
                "grid grid-cols-[minmax(0,1fr)_7rem] gap-2 " +
                (toolbar ? "w-[340px]" : "")
              }
            >
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-semibold">Font</div>
                <FontPicker
                  value={style.font}
                  onChange={(font) => patch({ font })}
                />
              </div>
              <label className="text-xs font-semibold">
                Size (pt)
                <input
                  className="field-input mt-1 px-2!"
                  type="number"
                  min="1"
                  step="0.5"
                  max="200"
                  list="field-point-sizes"
                  key={style.size}
                  defaultValue={style.size}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  onBlur={(e) => {
                    const size = Math.min(
                      200,
                      Math.max(
                        1,
                        Math.round(
                          (Number(e.target.value) || style.size) * 100,
                        ) / 100,
                      ),
                    );
                    e.target.value = String(size);
                    if (size !== style.size) patch({ size });
                  }}
                />
              </label>
            </div>
            {toolbar && (
              <datalist id="field-point-sizes">
                {[
                  8, 9, 10, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 16, 18, 20,
                  24, 28, 32, 36, 48, 72,
                ].map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            )}
            <div className="segmented flex">
              {(
                [
                  "bold",
                  "italic",
                  "underline",
                  "strike",
                  "left",
                  "center",
                  "right",
                  "justify",
                ] as const
              ).map((action) => {
                const Icon = {
                  bold: Bold,
                  italic: Italic,
                  underline: Underline,
                  strike: Strikethrough,
                  left: AlignLeft,
                  center: AlignCenter,
                  right: AlignRight,
                  justify: AlignJustify,
                }[action];
                const toggle =
                  action !== "left" &&
                  action !== "center" &&
                  action !== "right" &&
                  action !== "justify";
                return (
                  <button
                    type="button"
                    key={action}
                    title={action}
                    aria-label={action}
                    aria-pressed={
                      toggle ? style[action] : style.align === action
                    }
                    className="segmented-item flex min-w-0 flex-1 justify-center px-1!"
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
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <label className="flex items-center gap-1">
                Text color
                <input
                  className="size-6"
                  type="color"
                  value={style.color ?? "#1f1f1f"}
                  onChange={(e) => patch({ color: e.target.value })}
                />
              </label>
              <label className="flex items-center gap-1">
                Highlight
                <input
                  className="size-6"
                  type="color"
                  value={style.highlight ?? "#ffffff"}
                  onChange={(e) => patch({ highlight: e.target.value })}
                />
              </label>
              {style.highlight && (
                <button
                  className="underline"
                  type="button"
                  onClick={() => patch({ highlight: undefined })}
                >
                  Clear highlight
                </button>
              )}
            </div>
            <button
              type="button"
              className="btn-quiet text-xs"
              onClick={() =>
                patch({
                  ...initialStyle(field.type),
                  highlight: undefined,
                  color: undefined,
                  strike: false,
                  underline: false,
                })
              }
              title="Reset font and alignment"
            >
              Clear formatting
            </button>
          </div>
          {!toolbar && (
            <>
              {field.type === "text" && !field.prefillKey && (
                <div className="space-y-2 text-xs font-semibold">
                  <label className="block">
                    Validation type
                    <select
                      className="field-input mt-1"
                      value={style.validation ?? "None"}
                      onChange={(e) =>
                        patch({
                          validation: e.target
                            .value as FieldTextStyle["validation"],
                        })
                      }
                    >
                      {validationKinds.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  {style.validation === "Custom mask" && (
                    <label className="block">
                      Mask · # digit, A letter, * any
                      <input
                        className="field-input"
                        maxLength={100}
                        value={style.mask ?? ""}
                        placeholder="AAA-####"
                        onChange={(e) => patch({ mask: e.target.value })}
                      />
                    </label>
                  )}
                  <label className="block">
                    Placeholder
                    <input
                      className="field-input mt-1"
                      maxLength={120}
                      value={style.placeholder ?? ""}
                      onChange={(e) => patch({ placeholder: e.target.value })}
                    />
                  </label>
                  <label className="block">
                    Help text
                    <input
                      className="field-input mt-1"
                      maxLength={300}
                      value={style.help ?? ""}
                      onChange={(e) => patch({ help: e.target.value })}
                    />
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={!!style.multiline}
                      onChange={(e) => patch({ multiline: e.target.checked })}
                    />
                    Multiple lines
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(["minChars", "maxChars"] as const).map((key) => (
                      <label key={key}>
                        {key === "minChars" ? "Min length" : "Max length"}
                        <input
                          className="field-input mt-1"
                          type="number"
                          min={key === "minChars" ? 0 : 1}
                          max={5000}
                          key={style[key]}
                          defaultValue={style[key]}
                          onBlur={(e) => {
                            const n =
                              key === "minChars"
                                ? Math.min(
                                    style.maxChars ?? 5000,
                                    Math.max(0, Math.floor(+e.target.value)),
                                  )
                                : Math.max(
                                    style.minChars ?? 1,
                                    1,
                                    Math.min(5000, Math.floor(+e.target.value)),
                                  );
                            const value = e.target.value ? n : undefined;
                            e.target.value = String(value ?? "");
                            if (value !== style[key]) patch({ [key]: value });
                          }}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {field.prefillKey && (
                <label className="block text-sm font-semibold">
                  Resize field
                  <select
                    className="field-input mt-1"
                    value={
                      autoSizes(field)
                        ? (style.resizeMode ?? "automatic")
                        : style.resizeMode === "shrink"
                          ? "shrink"
                          : "fixed"
                    }
                    onChange={(e) => {
                      const resizeMode = e.target
                        .value as FieldTextStyle["resizeMode"];
                      onChange({
                        textStyle: {
                          ...style,
                          resizeMode,
                          autoSize:
                            resizeMode !== "fixed" && resizeMode !== "shrink",
                        },
                      });
                    }}
                  >
                    <option value="automatic">Automatic resize</option>
                    <option value="fixed">Fixed size</option>
                    <option value="wrap">Wrap text</option>
                    <option value="shrink">Shrink text to fit</option>
                    <option value="vertical">Expand vertically</option>
                  </select>
                </label>
              )}
              <p className="text-xs text-(--secondary)">
                {autoSizes(field)
                  ? "Boxes grow into available space. "
                  : !field.textStyle
                    ? "Automatic sizing until you set a style. "
                    : ""}
                Long text shrinks to fit. Check Preview before saving.
              </p>
            </>
          )}
        </>
      )}
      {!toolbar && (
        <details className="space-y-2 rounded-lg border border-(--border) p-2.5">
          <summary className="cursor-pointer text-xs font-bold">
            Advanced positioning
          </summary>
          <div className="grid grid-cols-2 gap-2">
            {(["x", "y", "width", "height"] as const).map((axis) => {
              const extent =
                axis === "x" || axis === "width" ? page.widthPt : page.heightPt;
              const position = axis === "x" || axis === "y";
              const limit =
                axis === "x"
                  ? 1 - field.width
                  : axis === "y"
                    ? 1 - field.height
                    : axis === "width"
                      ? 1 - field.x
                      : 1 - field.y;
              const points = Math.round(field[axis] * extent * 100) / 100;
              const label = {
                x: "Left",
                y: "Top",
                width: "Width",
                height: "Height",
              }[axis];
              return (
                <label key={axis} className="min-w-0 text-xs font-semibold">
                  {label} (pt)
                  <input
                    aria-label={label + " (pt)"}
                    className="field-input mt-1"
                    type="number"
                    min={position ? 0 : 1}
                    step="0.1"
                    max={Math.round(limit * extent * 100) / 100}
                    key={points}
                    defaultValue={points}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        e.currentTarget.blur();
                      }
                    }}
                    onBlur={(e) => {
                      const next =
                        e.target.value.trim() === ""
                          ? points
                          : Number(e.target.value);
                      if (next === points) {
                        e.target.value = String(points);
                        return;
                      }
                      const rect = setGeometryPoint(field, axis, next, page);
                      e.target.value = String(
                        Math.round(rect[axis] * extent * 100) / 100,
                      );
                      if (Math.abs(rect[axis] - field[axis]) < 0.000001) return;
                      onChange({
                        ...rect,
                        ...(!position && field.prefillKey
                          ? { textStyle: { ...style, autoSize: false } }
                          : {}),
                      });
                    }}
                  />
                </label>
              );
            })}
          </div>
          <p className="text-[11px] text-(--secondary)">
            Measured from the top-left of the page.
          </p>
        </details>
      )}
    </div>
  );
}
