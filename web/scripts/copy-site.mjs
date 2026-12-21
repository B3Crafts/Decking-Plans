// Copies the built website (dist/, which publishing leaves out) into site/, which is published.
// Runs after every `yarn build`, so the live server always gets the latest pages.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const site = join(root, "site");

if (!existsSync(join(dist, "index.html"))) {
  console.error("copy-site: dist/index.html not found - run vite build first");
  process.exit(1);
}
mkdirSync(site, { recursive: true });
for (const name of readdirSync(site)) rmSync(join(site, name), { recursive: true, force: true }); // drop old hashed assets
cpSync(dist, site, { recursive: true });
console.log("copy-site: dist/ -> site/ done");
