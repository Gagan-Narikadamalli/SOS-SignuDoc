import type { IEditorResult, IElement } from "@hufe921/canvas-editor";
import {
  AlignmentType,
  Document,
  ExternalHyperlink,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  HorizontalPositionRelativeFrom,
  VerticalPositionRelativeFrom,
  TextWrappingType,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  type ParagraphChild,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";

// Convert CSS pixels to Word's twentieths of a point.
const twips = (n = 0) => Math.round(n * 15);
function color(css?: string) {
  if (!css) return undefined;
  const context = document.createElement("canvas").getContext("2d")!;
  context.fillStyle = css;
  return context.fillStyle.toString().replace("#", "");
}
const headings = {
  first: HeadingLevel.HEADING_1,
  second: HeadingLevel.HEADING_2,
  third: HeadingLevel.HEADING_3,
  fourth: HeadingLevel.HEADING_4,
  fifth: HeadingLevel.HEADING_5,
  sixth: HeadingLevel.HEADING_6,
};

export async function exportWord(
  { data, options }: IEditorResult,
  name: string,
) {
  function run(e: IElement, text: string) {
    return new TextRun({
      text,
      font: e.font ?? options.defaultFont,
      size: Math.round((e.size ?? options.defaultSize ?? 16) * 1.5),
      characterSpacing: e.letterSpacing ? twips(e.letterSpacing) : undefined,
      bold: e.bold,
      italics: e.italic,
      strike: e.strikeout,
      underline: e.underline ? {} : undefined,
      color: color(e.color),
      shading: e.highlight ? { fill: color(e.highlight) } : undefined,
      superScript: e.type === "superscript",
      subScript: e.type === "subscript",
    });
  }
  function blocks(elements: IElement[] = []): (Paragraph | Table)[] {
    const result: (Paragraph | Table)[] = [];
    let children: ParagraphChild[] = [];
    let paragraph: IElement = { value: "" };
    function flush(blank = false) {
      if (!blank && !children.length) return;
      const e = paragraph;
      result.push(
        new Paragraph({
          children,
          heading: e.level ? headings[e.level] : undefined,
          alignment:
            e.rowFlex === "center"
              ? AlignmentType.CENTER
              : e.rowFlex === "right"
                ? AlignmentType.RIGHT
                : e.rowFlex === "justify" || e.rowFlex === "alignment"
                  ? AlignmentType.JUSTIFIED
                  : AlignmentType.LEFT,
          indent: {
            left: twips(e.indentLeft),
            right: twips(e.indentRight),
            firstLine: twips(e.indentFirstLine),
          },
          spacing: {
            before: twips(e.spacingBefore),
            after: twips(e.spacingAfter),
            line:
              e.rowMargin === 0
                ? twips((e.size ?? 16) * 1.07)
                : Math.round(240 * (e.rowMargin ?? 1)),
            lineRule: e.rowMargin === 0 ? "exact" : undefined,
          },
        }),
      );
      children = [];
    }
    for (const e of elements) {
      if (e.hide) continue;
      if (!children.length) paragraph = e;
      if (e.type === "pageBreak") {
        children.push(new PageBreak());
        flush();
      } else if (e.type === "table" && e.trList?.length) {
        flush();
        result.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            columnWidths: e.colgroup?.map((col) => twips(col.width)),
            rows: e.trList.map(
              (row) =>
                new TableRow({
                  children: row.tdList.map((cell) => {
                    const content = blocks(cell.value);
                    return new TableCell({
                      children: content.length ? content : [new Paragraph("")],
                      columnSpan: cell.colspan,
                      rowSpan: cell.rowspan,
                      shading: cell.backgroundColor
                        ? { fill: color(cell.backgroundColor) }
                        : undefined,
                    });
                  }),
                }),
            ),
          }),
        );
      } else if (e.type === "image" && e.value.startsWith("data:image/")) {
        children.push(
          new ImageRun({
            data: e.value,
            floating:
              e.imgDisplay === "float-bottom"
                ? {
                    horizontalPosition: {
                      relative: HorizontalPositionRelativeFrom.PAGE,
                      offset: 0,
                    },
                    verticalPosition: {
                      relative: VerticalPositionRelativeFrom.PAGE,
                      offset: 0,
                    },
                    behindDocument: true,
                    wrap: { type: TextWrappingType.NONE },
                  }
                : undefined,
            transformation: { width: e.width ?? 160, height: e.height ?? 100 },
          }),
        );
      } else if (
        e.type === "hyperlink" &&
        e.url &&
        /^https?:\/\//i.test(e.url)
      ) {
        children.push(
          new ExternalHyperlink({
            link: e.url,
            children: (e.valueList ?? [e]).map((item) => run(item, item.value)),
          }),
        );
      } else if (e.type === "separator") {
        flush();
        result.push(new Paragraph({ thematicBreak: true }));
      } else if (e.type === "list") {
        flush();
        const lines =
          e.valueList
            ?.map((item) => item.value)
            .join("")
            .replace(/^\n/, "")
            .split("\n") ?? [];
        lines.forEach((line, i) =>
          result.push(
            new Paragraph({
              children: [
                run(
                  e,
                  e.listType === "ol" ? String(i + 1) + ". " + line : line,
                ),
              ],
              bullet: e.listType === "ul" ? { level: 0 } : undefined,
            }),
          ),
        );
      } else if (e.type === "title" && e.valueList) {
        flush();
        paragraph = e;
        children = e.valueList.map((item) => run(item, item.value));
        flush();
      } else if (e.valueList?.length) {
        flush();
        result.push(...blocks(e.valueList));
      } else {
        const lines = (e.type === "tab" ? "\t" : e.value).split("\n");
        lines.forEach((line, i) => {
          if (i) {
            flush(true);
            paragraph = e;
          }
          if (line) children.push(run(e, line));
        });
      }
    }
    flush();
    return result;
  }
  const [top, right, bottom, left] = (options.margins ?? [96, 96, 96, 96]).map(
    twips,
  );
  const footer = blocks(data.footer);
  if (!options.pageNumber?.disabled)
    footer.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ children: [PageNumber.CURRENT] })],
      }),
    );
  const file = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top, right, bottom, left },
            size: {
              width: twips(options.width),
              height: twips(options.height),
              orientation:
                options.paperDirection === "horizontal"
                  ? PageOrientation.LANDSCAPE
                  : PageOrientation.PORTRAIT,
            },
          },
          column: {
            count: options.column?.count ?? 1,
            space: twips(options.column?.gap),
          },
        },
        headers: { default: new Header({ children: blocks(data.header) }) },
        footers: { default: new Footer({ children: footer }) },
        children: blocks(data.main),
      },
    ],
  });
  const url = URL.createObjectURL(await Packer.toBlob(file));
  const link = document.createElement("a");
  link.href = url;
  link.download = name + ".docx";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
