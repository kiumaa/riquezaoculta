// Gera a capa do Grupo VIP do WhatsApp a partir de scripts/capa/vip.html.
// Uso (na raiz do repo): node scripts/capa/vip.mjs
// Saída: public/images/capa-vip.webp (quadrada, 720×720), usada no bump do checkout e na oferta do /acesso.
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs/promises";
import { chromium } from "playwright-core";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const outDir = path.join(root, "public/images");

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ deviceScaleFactor: 2 });
await page.goto(pathToFileURL(path.join(here, "vip.html")).href);
await page.evaluate(() => document.fonts.ready);
const raw = await (await page.$("#shot")).screenshot();
await browser.close();

const webp = await sharp(raw).webp({ quality: 88, effort: 6 }).toBuffer();
await fs.mkdir(outDir, { recursive: true });
await fs.writeFile(path.join(outDir, "capa-vip.webp"), webp);
const meta = await sharp(raw).metadata();
console.log(`capa-vip: ${meta.width}x${meta.height}  webp ${Math.round(webp.length / 1024)} KB`);
