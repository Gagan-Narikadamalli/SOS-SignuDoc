import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { bundledFonts, fontFile } from "../src/lib/document-fonts.ts";

// Publish only the four styles supported by both renderers and their
// licenses. No requests to third-party servers from a signing session.
export function prepareFonts() {
  const dest = join(process.cwd(), "public", "document-fonts");
  mkdirSync(dest, { recursive: true });
  const rules = [];
  for (const family of bundledFonts) {
    const slug = family.toLowerCase().replaceAll(" ", "-");
    const dir = join(process.cwd(), "node_modules", "@expo-google-fonts", slug);
    copyFileSync(join(dir, "LICENSE_FONT"), join(dest, slug + "-license.txt"));
    for (const bold of [false, true])
      for (const italic of [false, true]) {
        const folder = join(
          dir,
          (bold ? "700Bold" : "400Regular") + (italic ? "_Italic" : ""),
        );
        const file = readdirSync(folder).find((f) => f.endsWith(".ttf"));
        if (!file) throw new Error("Missing font in " + folder);
        const name = fontFile(family, bold, italic);
        copyFileSync(join(folder, file), join(dest, name));
        rules.push(
          `@font-face{font-family:"${family}";src:url("./${name}") format("truetype");font-weight:${bold ? 700 : 400};font-style:${italic ? "italic" : "normal"};font-display:swap}`,
        );
      }
  }
  writeFileSync(join(dest, "catalog.css"), rules.join("\n"));
}
