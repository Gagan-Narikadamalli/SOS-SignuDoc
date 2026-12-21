import JSZip from "jszip";
import type { IElement } from "@hufe921/canvas-editor";

const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const attr = (node: Element | undefined | null, key = "val") =>
  node?.getAttributeNS(ns, key);
const all = (el: Element, key: string) =>
  Array.from(el.getElementsByTagNameNS(ns, key));

// The canvas reader tests pageBreakBefore for presence, even when Word
// explicitly disables it. Section starts are stored on the following section.
export async function prepareDocx(file: File) {
  const bytes = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file("word/document.xml")?.async("string");
  if (!xml) throw Error("Missing document");
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const body = doc.getElementsByTagNameNS(ns, "body")[0];
  if (!body || doc.querySelector("parsererror"))
    throw Error("Invalid document");
  let changed = false;
  for (const flag of all(body, "pageBreakBefore")) {
    if (/^(false|0|off)$/i.test(attr(flag) ?? "")) {
      flag.remove();
      changed = true;
    }
  }
  const sections = all(body, "sectPr").filter(
    (el) =>
      el.parentElement === body ||
      el.parentElement?.parentElement?.parentElement === body,
  );
  for (let i = 0; i < sections.length - 1; i++) {
    const paragraph = sections[i]!.parentElement?.parentElement;
    const next = paragraph?.nextElementSibling;
    const type = attr(all(sections[i + 1]!, "type")[0]);
    if (
      !paragraph ||
      !next ||
      next.localName === "sectPr" ||
      type === "continuous" ||
      type === "nextColumn" ||
      all(next, "pageBreakBefore").length ||
      all(paragraph, "br").some((el) => attr(el, "type") === "page")
    )
      continue;
    const run = doc.createElementNS(ns, "w:r"),
      br = doc.createElementNS(ns, "w:br");
    br.setAttributeNS(ns, "w:type", "page");
    run.append(br);
    paragraph.append(run);
    changed = true;
  }
  // Preserve a text-only recovery copy for complex drawings and unsupported tables.
  const text: IElement[] = [];
  for (const p of all(body, "p")) {
    if (all(p, "pageBreakBefore").length && text.length)
      text.push({ type: "pageBreak" as IElement["type"], value: "\n" });
    for (const node of p.getElementsByTagNameNS(ns, "*")) {
      if (node.localName === "t" && node.textContent)
        text.push({ value: node.textContent });
      if (node.localName === "br")
        text.push(
          attr(node, "type") === "page"
            ? { type: "pageBreak" as IElement["type"], value: "\n" }
            : { value: "\n" },
        );
      if (node.localName === "tab") text.push({ value: "\t" });
    }
    text.push({ value: "\n" });
  }
  if (!changed) return { bytes, text };
  zip.file("word/document.xml", new XMLSerializer().serializeToString(doc));
  return {
    bytes: await zip.generateAsync({
      type: "arraybuffer",
      compression: "DEFLATE",
    }),
    text,
  };
}
