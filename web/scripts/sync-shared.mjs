// Copies the deck engine from the phone app (../frontend/src) into src/shared so both stay identical.
// Run after changing deck math, drawings, pricing or the PDF in the phone app:  yarn sync
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, "../../frontend/src");
const OUT = path.resolve(here, "../src/shared");
const HEAD = (f) => `// AUTO-COPIED from frontend/src/${f} by scripts/sync-shared.mjs. Edit the phone app's file, then run \`yarn sync\`.\n`;

if (!fs.existsSync(SRC)) {
  console.log("sync-shared: ../frontend/src not found, keeping the copies already in src/shared");
  process.exit(0);
}
fs.mkdirSync(OUT, { recursive: true });
const read = (f) => fs.readFileSync(path.join(SRC, f), "utf8");
const write = (f, body) => fs.writeFileSync(path.join(OUT, f), HEAD(f) + body);
const cut = (text, marker, f) => {
  const i = text.indexOf(marker);
  if (i < 0) throw new Error(`sync-shared: marker "${marker}" not found in ${f}`);
  return text.slice(0, i);
};

// Pure modules: copied as they are.
for (const f of ["deck.ts", "diagram.ts", "elevation.ts", "custom-shape.ts", "trex.ts", "deck-params.ts", "legal.ts"]) write(f, read(f));

// pricing.ts: keep the pure helpers, drop the React Native hook at the end.
let pricing = read("pricing.ts");
pricing = pricing.replace(/^import \{ useFocusEffect \} from "expo-router";\n/m, "").replace(/^import \{ useCallback, useState \} from "react";\n/m, "").replace(/^import \{ useSession \} from "@\/src\/session";\n/m, "");
write("pricing.ts", cut(pricing, "// The team's price list", "pricing.ts"));

// pdf.ts: keep the blueprint HTML builder; the website prints it itself (src/lib/print.ts).
let pdf = read("pdf.ts");
pdf = pdf.replace(/^import \* as Print from "expo-print";\n/m, "").replace(/^import \* as Sharing from "expo-sharing";\n/m, "").replace(/^import \{ Platform \} from "react-native";\n/m, "");
write("pdf.ts", cut(pdf, "export async function exportBlueprintPdf", "pdf.ts"));

// theme.ts: only the colour tokens (used by drawings and the PDF).
const theme = read("theme.ts");
const m = theme.match(/const light = \{[\s\S]*?\n\};\n/);
if (!m) throw new Error("sync-shared: colour block not found in theme.ts");
write("theme.ts", `${m[0]}\nexport type ThemeColors = typeof light;\nexport const colors: ThemeColors = light;\n`);

console.log("sync-shared: copied deck engine into src/shared");
