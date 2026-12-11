// Galeria de controlo de todas as ilustrações: .superpowers/metodo-qa/ilustracoes.png
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";
import { ILUSTRACOES, ilustracao } from "./ilustracoes.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const require = createRequire(import.meta.url);
const fontDir = join(dirname(require.resolve("@fontsource/inter/package.json")), "files");
const faces = [400, 500, 600]
  .map((w) => `@font-face{font-family:"Inter";font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(join(fontDir, `inter-latin-${w}-normal.woff2`)).toString("base64")}) format("woff2");}`)
  .join("");
const css = readFileSync(join(HERE, "templates/book.css"), "utf8");
const cells = ILUSTRACOES.map((id) => `<div class="cell"><div class="id">${id}</div>${ilustracao(id)}</div>`).join("");
const html = `<!doctype html><html><head><meta charset="utf-8"><style>${faces}${css}
body{width:1900px;padding:40px;display:grid;grid-template-columns:repeat(2,864px);gap:40px 60px;font-size:24px}
.cell .id{color:#9cb8ab;font-size:22px;margin-bottom:10px}.ilustracao{margin:0}</style></head><body>${cells}</body></html>`;
const out = join(ROOT, ".superpowers/metodo-qa");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1900, height: 1000 } });
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
const only = process.argv[2];
if (only) {
  const ids = only.split(",");
  for (const id of ids) await page.locator(`[data-ilustracao="${id}"]`).screenshot({ path: join(out, `ilu-${id}.png`) });
} else {
  await page.screenshot({ path: join(out, "ilustracoes.png"), fullPage: true });
}
await browser.close();
console.log("ok");
