// Gera as amostras do Método mostradas no /resultado (public/images/metodo/*.webp), a partir dos PDFs
// que se entregam ao comprador. Volta a correr sempre que o livro ou as fichas mudarem:
//
//   npm run metodo:amostras
//
// Precisa do pdftoppm (poppler) no sistema. Cada amostra fica em 3:4 (900×1200): o livro é 9:16 e a parte
// de baixo das páginas está quase sempre vazia, por isso o corte mantém o texto legível no telemóvel.
// As páginas das regras são cortadas a meio NO PRÓPRIO FICHEIRO, para a página completa não ficar pública.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "public/images/metodo");
const LIVRO = join(ROOT, "data/riqueza-oculta-o-metodo.pdf");
const FICHAS = join(ROOT, "data/riqueza-oculta-fichas.pdf");

const W = 900;
const H = 1200;
const BOOK_BG = { r: 3, g: 8, b: 6 }; // #030806, fundo do livro

/**
 * `corte`: fração da altura da amostra a partir da qual a página se desvanece para o fundo
 * (só nas regras: o resto fica para quem compra).
 */
const AMOSTRAS = [
  { id: "livro-dia-1", pdf: LIVRO, pagina: 9 },
  { id: "livro-mapa-joana", pdf: LIVRO, pagina: 17 },
  { id: "livro-custo-generoso", pdf: LIVRO, pagina: 20 },
  { id: "livro-custo-impulsivo", pdf: LIVRO, pagina: 22 },
  { id: "livro-custo-adiador", pdf: LIVRO, pagina: 24 },
  { id: "livro-custo-invisivel", pdf: LIVRO, pagina: 26 },
  { id: "livro-regra-generoso", pdf: LIVRO, pagina: 38, corte: 0.42 },
  { id: "livro-regra-impulsivo", pdf: LIVRO, pagina: 40, corte: 0.4 },
  { id: "livro-regra-invisivel", pdf: LIVRO, pagina: 42, corte: 0.42 },
  { id: "livro-regra-adiador", pdf: LIVRO, pagina: 44, corte: 0.42 },
  { id: "ficha-mapa-salario", pdf: FICHAS, pagina: 3 },
  { id: "ficha-regras", pdf: FICHAS, pagina: 5 },
  { id: "ficha-plano-15", pdf: FICHAS, pagina: 6 }
];

/** Página do PDF em PNG com 1080 px de largura (a altura segue a proporção da página). */
function renderPage(pdf, pagina, dir) {
  const prefix = join(dir, `p${pagina}`);
  execFileSync("pdftoppm", ["-f", String(pagina), "-l", String(pagina), "-scale-to-x", "1080", "-scale-to-y", "-1", "-png", pdf, prefix]);
  const file = readdirSync(dir).find(f => f.startsWith(`p${pagina}-`) || f === `p${pagina}.png`);
  if (!file) throw new Error(`pdftoppm não gerou a página ${pagina} de ${pdf}`);
  return join(dir, file);
}

/** Gradiente vertical: transparente até `corte`, opaco (cor do fundo) 12% abaixo. */
function fadeSvg(corte) {
  const start = Math.round(corte * 100);
  const end = Math.min(100, start + 12);
  const { r, g, b } = BOOK_BG;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">` +
      `<defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="${start}%" stop-color="rgb(${r},${g},${b})" stop-opacity="0"/>` +
      `<stop offset="${end}%" stop-color="rgb(${r},${g},${b})" stop-opacity="1"/>` +
      `</linearGradient></defs><rect width="100%" height="100%" fill="url(#f)"/></svg>`
  );
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const tmp = mkdtempSync(join(tmpdir(), "amostras-"));
  try {
    for (const a of AMOSTRAS) {
      const png = renderPage(a.pdf, a.pagina, tmp);
      const meta = await sharp(png).metadata();
      const cropH = Math.round((meta.width * H) / W);
      if (meta.height < cropH) throw new Error(`${a.id}: página mais baixa do que o corte 3:4`);
      let img = sharp(png).extract({ left: 0, top: 0, width: meta.width, height: cropH }).resize(W, H);
      if (a.corte) {
        img = sharp(await img.png().toBuffer()).composite([{ input: fadeSvg(a.corte) }]);
      }
      const out = join(OUT, `${a.id}.webp`);
      const info = await img.webp({ quality: 82 }).toFile(out);
      console.log(`${a.id}.webp  ${Math.round(info.size / 1024)} KB`);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
