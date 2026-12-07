// Transpile deck.ts + diagram.ts to /tmp/decktest for node unit tests (beam inset / post color).
const ts = require("/app/frontend/node_modules/typescript");
const fs = require("fs");
fs.mkdirSync("/tmp/decktest", { recursive: true });
for (const f of ["deck", "diagram", "theme", "custom-shape"]) {
  let src = fs.readFileSync(`/app/frontend/src/${f}.ts`, "utf8");
  src = src.replace(/@\/src\/([\w-]+)/g, "./$1.mjs");
  const out = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  fs.writeFileSync(`/tmp/decktest/${f}.mjs`, out);
}
console.log("built");
