// Transpile deck/diagram/theme/pdf to /tmp/decktest for footing-layout unit tests; expo-print/expo-sharing/react-native stubbed.
const ts = require("/app/frontend/node_modules/typescript");
const fs = require("fs");
fs.mkdirSync("/tmp/decktest", { recursive: true });
for (const f of ["deck", "diagram", "theme", "pdf"]) {
  let src = fs.readFileSync(`/app/frontend/src/${f}.ts`, "utf8");
  src = src.replace(/@\/src\/(\w+)/g, "./$1.mjs");
  src = src.replace(/from "expo-print"/g, 'from "./stub.mjs"').replace(/from "expo-sharing"/g, 'from "./stub.mjs"').replace(/from "react-native"/g, 'from "./stub.mjs"');
  const out = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  fs.writeFileSync(`/tmp/decktest/${f}.mjs`, out);
}
fs.writeFileSync("/tmp/decktest/stub.mjs", 'export const Platform = { OS: "node" }; export const printToFileAsync = async () => ({}); export const isAvailableAsync = async () => false; export const shareAsync = async () => {};\n');
console.log("built");
