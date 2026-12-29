// Only names in this catalog can resolve to a font file. The three original
// PDF names retain their original encoding for existing envelopes.
export const bundledFonts = [
  "Arimo",
  "Caladea",
  "Carlito",
  "Cousine",
  "DM Sans",
  "EB Garamond",
  "Gelasio",
  "Inter",
  "Lato",
  "Libre Baskerville",
  "Lora",
  "Merriweather",
  "Montserrat",
  "Noto Sans",
  "Nunito",
  "Open Sans",
  "PT Sans",
  "PT Serif",
  "Playfair Display",
  "Poppins",
  "Raleway",
  "Roboto",
  "Roboto Mono",
  "Source Sans 3",
  "Source Serif 4",
  "Tinos",
  "Ubuntu",
  "Work Sans",
] as const;
type BundledFont = (typeof bundledFonts)[number];

// Display the substitution before selection. Never depend on fonts
// installed on the sender's machine when stamping a signed field.
export const alternatives = {
  Arial: "Arimo",
  "Arial Narrow": "Arimo",
  "Arial Black": "Arimo",
  "Calibri Light": "Carlito",
  "Aptos Display": "Source Sans 3",
  "Century Gothic": "Montserrat",
  "Book Antiqua": "Lora",
  "Palatino Linotype": "Lora",
  "Segoe UI": "Source Sans 3",
  "Times New Roman": "Tinos",
  "Courier New": "Cousine",
  Calibri: "Carlito",
  Cambria: "Caladea",
  Georgia: "Gelasio",
  Garamond: "EB Garamond",
  Aptos: "Source Sans 3",
  Verdana: "Open Sans",
  Tahoma: "Noto Sans",
  "Trebuchet MS": "Lato",
} as const satisfies Record<string, BundledFont>;

export const standardFonts = ["Helvetica", "Times", "Courier"] as const;
export const documentFonts = [
  ...standardFonts,
  ...bundledFonts,
  ...(Object.keys(alternatives) as (keyof typeof alternatives)[]),
] as const;
export type DocumentFont = (typeof documentFonts)[number];
export function bundledFamily(name: string): BundledFont | undefined {
  if (Object.hasOwn(alternatives, name))
    return alternatives[name as keyof typeof alternatives];
  return bundledFonts.find((f) => f === name);
}
export function fontFile(family: BundledFont, bold: boolean, italic: boolean) {
  return (
    family.toLowerCase().replaceAll(" ", "-") +
    "-" +
    (bold ? "700" : "400") +
    (italic ? "i" : "") +
    ".ttf"
  );
}
export function documentFontCss(name: DocumentFont) {
  const family = bundledFamily(name);
  if (family) return '"' + family + '", sans-serif';
  if (name === "Times") return "'Times New Roman', Times, serif";
  if (name === "Courier") return "'Courier New', Courier, monospace";
  return "Arial, Helvetica, sans-serif";
}
