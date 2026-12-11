// Gera a capa do Método a partir de scripts/capa/capa.html.
// Uso (na raiz do repo): node scripts/capa/render.mjs
// Saída: public/images/capa-metodo.{png,webp} (maquete 3D, fundo transparente)
//        public/images/capa-metodo-plana.{png,webp} (capa plana, para miniaturas)
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs/promises";
import { chromium } from "playwright-core";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const outDir = path.join(root, "public/images");
const html = pathToFileURL(path.join(here, "capa.html")).href;

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ deviceScaleFactor: 2 });

async function shoot(mode, name) {
  await page.goto(`${html}?mode=${mode}`);
  await page.evaluate(() => document.fonts.ready);
  const el = await page.$("#shot");
  const raw = await el.screenshot({ omitBackground: true });
  const png = await sharp(raw).png({ palette: true, quality: 90, effort: 10, compressionLevel: 9 }).toBuffer();
  const webp = await sharp(raw).webp({ quality: 86, alphaQuality: 90, effort: 6 }).toBuffer();
  await fs.writeFile(path.join(outDir, `${name}.png`), png);
  await fs.writeFile(path.join(outDir, `${name}.webp`), webp);
  const meta = await sharp(raw).metadata();
  console.log(`${name}: ${meta.width}x${meta.height}  png ${Math.round(png.length / 1024)} KB  webp ${Math.round(webp.length / 1024)} KB`);
}

await fs.mkdir(outDir, { recursive: true });
await shoot("mockup", "capa-metodo");
await shoot("flat", "capa-metodo-plana");
await browser.close();
