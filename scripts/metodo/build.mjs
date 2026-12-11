// Gera os PDFs dos livros a partir de content/<livro>/*.md (ver scripts/metodo/livros.mjs):
//   Método: data/riqueza-oculta-o-metodo.pdf (livro, 1080×1920) e data/riqueza-oculta-fichas.pdf (A4)
//   1M:     data/guia-1m-em-uma-semana.pdf (livro, 1080×1920)
// Usa o Google Chrome do sistema via playwright-core (channel "chrome"); não descarrega browsers.
// Falha se alguma página transbordar.
//
//   npm run metodo:build            -> Método (livro e fichas)
//   npm run 1m:build                -> 1M em Uma Semana
//   ... -- --qa                     -> também gera PNGs de controlo em .superpowers/<livro>-qa/
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";
import { escapeHtml, renderFicha, renderPage, splitPages, stripConfirmMarkers } from "./markdown.mjs";
import { LIVROS } from "./livros.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");

function bookArg() {
  const i = process.argv.indexOf("--book");
  const id = i === -1 ? "metodo" : process.argv[i + 1];
  const livro = LIVROS[id];
  if (!livro) throw new Error(`Livro desconhecido: ${id} (há: ${Object.keys(LIVROS).join(", ")})`);
  return livro;
}

const LIVRO = bookArg();
const CONTENT = join(ROOT, LIVRO.pasta);
const BOOK_FILES = LIVRO.ficheiros;
const PRODUCT = LIVRO.produto;
const OUT_BOOK = join(ROOT, LIVRO.saida);
const OUT_FICHAS = LIVRO.fichas ? join(ROOT, LIVRO.fichas.saida) : null;
const QA_DIR = join(ROOT, LIVRO.qa);
const BUDGET = { book: LIVRO.orcamento, fichas: 2 * 1024 * 1024 };

const require = createRequire(import.meta.url);

// Inter (latin + latin-ext, 400/500/600) embutida em base64.
function fontFaces() {
  const dir = join(dirname(require.resolve("@fontsource/inter/package.json")), "files");
  const ranges = {
    latin:
      "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
    "latin-ext":
      "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
  };
  const faces = [];
  for (const subset of ["latin-ext", "latin"]) {
    for (const weight of [400, 500, 600]) {
      const data = readFileSync(join(dir, `inter-${subset}-${weight}-normal.woff2`)).toString("base64");
      faces.push(
        `@font-face{font-family:"Inter";font-style:normal;font-weight:${weight};font-display:block;` +
          `src:url(data:font/woff2;base64,${data}) format("woff2");unicode-range:${ranges[subset]};}`,
      );
    }
  }
  return faces.join("\n");
}

function htmlDocument(title, css, body) {
  return `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>${fontFaces()}\n${css}</style></head><body>${body}</body></html>`;
}

function read(file) {
  return readFileSync(join(CONTENT, file), "utf8");
}

function bookPages() {
  const pages = [];
  for (const file of BOOK_FILES) {
    for (const md of splitPages(stripConfirmMarkers(read(file)))) pages.push({ file, md });
  }
  let section = "";
  return pages.map(({ file, md }, i) => {
    const { type, html } = renderPage(md, i);
    if (type === "parte") section = md.match(/^# (Parte \d+): (.+)$/m).slice(1).join(" · ");
    else if (file === BOOK_FILES[0]) section = "Começar";
    else if (file === BOOK_FILES[BOOK_FILES.length - 1]) section = "Fecho";
    const title = (md.match(/^#{1,3}\s+(.+)$/m) || [])[1] || "";
    return { type, html, section, title };
  });
}

function bookHtml(pages) {
  const sections = pages
    .map((p, i) => {
      const chrome =
        p.type === "capa"
          ? ""
          : (p.type === "parte" ? "" : `<div class="page__head">${escapeHtml(p.section)}</div>`) +
            `<div class="page__foot"><span>${PRODUCT}</span><span class="page__num">${i + 1}</span></div>`;
      const final = i === pages.length - 1 ? " page--final" : "";
      return `<section class="page page--${p.type}${final}" data-n="${i + 1}"><div class="page__body"><div class="page__inner">${p.html}</div></div>${chrome}</section>`;
    })
    .join("\n");
  return htmlDocument(PRODUCT, readFileSync(join(HERE, "templates/book.css"), "utf8"), sections);
}

function fichasPages() {
  if (!LIVRO.fichas) return [];
  return splitPages(stripConfirmMarkers(read(LIVRO.fichas.ficheiro))).map(renderFicha);
}

function fichasHtml(fichas) {
  const sections = fichas
    .map(
      (f, i) =>
        `<section class="page sheet sheet--${f.num}" data-n="${i + 1}">` +
        `<div class="page__head"><span><strong>${PRODUCT}</strong> · Fichas</span></div>` +
        `<div class="page__body">${f.html}</div>` +
        `<div class="page__foot"><span>${PRODUCT}</span><span>Ficha ${f.num} de ${fichas.length}</span></div></section>`,
    )
    .join("\n");
  return htmlDocument(`${PRODUCT}: Fichas`, readFileSync(join(HERE, "templates/fichas.css"), "utf8"), sections);
}

// Cada .page tem de caber na sua altura, e o conteúdo (.page__body) não pode ser cortado.
async function assertNoOverflow(page, label) {
  const problems = await page.evaluate(() =>
    [...document.querySelectorAll(".page")].flatMap((el) => {
      const out = [];
      const n = el.dataset.n;
      if (el.scrollHeight > el.clientHeight) out.push(`página ${n}: scrollHeight ${el.scrollHeight} > ${el.clientHeight}`);
      if (el.scrollWidth > el.clientWidth) out.push(`página ${n}: scrollWidth ${el.scrollWidth} > ${el.clientWidth}`);
      const body = el.querySelector(".page__body");
      if (body && body.scrollHeight > body.clientHeight)
        out.push(`página ${n}: conteúdo cortado (${body.scrollHeight - body.clientHeight}px a mais)`);
      if (body && body.scrollWidth > body.clientWidth)
        out.push(`página ${n}: conteúdo mais largo do que a página (${body.scrollWidth - body.clientWidth}px)`);
      return out;
    }),
  );
  if (problems.length) throw new Error(`Overflow em ${label}:\n  ${problems.join("\n  ")}`);
}

async function printPdf(browser, html, out, pdfOptions, label) {
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const missing = await page.evaluate(() => !document.fonts.check('600 34px "Inter"'));
  if (missing) throw new Error("A fonte Inter não carregou.");
  // Página com ilustração que não cabe: passa à versão apertada (ilustração e ritmo mais curtos).
  await page.evaluate(() => {
    for (const el of document.querySelectorAll(".page")) {
      const body = el.querySelector(".page__body");
      if (body && el.querySelector(".ilustracao") && body.scrollHeight > body.clientHeight) el.classList.add("page--apertada");
    }
  });
  await assertNoOverflow(page, label);
  await page.pdf({ path: out, printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 }, ...pdfOptions });
  await page.close();
}

function sizeOf(file) {
  return statSync(file).size;
}

async function qaPngs(pages, fichas) {
  rmSync(QA_DIR, { recursive: true, force: true });
  mkdirSync(QA_DIR, { recursive: true });
  const pick = (pred) => pages.findIndex(pred) + 1;
  const wanted = LIVRO.paginasQa(pages, pick);
  for (const [name, n] of Object.entries(wanted)) {
    execFileSync("pdftoppm", ["-png", "-r", "48", "-f", String(n), "-l", String(n), "-singlefile", OUT_BOOK, join(QA_DIR, `livro-${name}`)]);
  }
  for (let n = 1; n <= fichas; n++) {
    execFileSync("pdftoppm", ["-png", "-r", "60", "-f", String(n), "-l", String(n), "-singlefile", OUT_FICHAS, join(QA_DIR, `ficha-${n}`)]);
  }
  // Folha de contactos com todas as páginas do livro, para ver o ritmo de uma vez.
  const thumbs = join(QA_DIR, "thumbs");
  mkdirSync(thumbs);
  execFileSync("pdftoppm", ["-png", "-r", "14", OUT_BOOK, join(thumbs, "p")]);
  const imgs = readdirSync(thumbs)
    .sort()
    .map((f) => `<img src="data:image/png;base64,${readFileSync(join(thumbs, f)).toString("base64")}">`)
    .join("");
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 800 } });
    await page.setContent(
      `<body style="margin:0;background:#222;display:grid;grid-template-columns:repeat(13,1fr);gap:6px;padding:6px">${imgs}</body><style>img{width:100%}</style>`,
    );
    await page.screenshot({ path: join(QA_DIR, "livro-00-todas.png"), fullPage: true });
  } finally {
    await browser.close();
  }
  rmSync(thumbs, { recursive: true, force: true });
  writeFileSync(join(QA_DIR, "pages.json"), JSON.stringify(pages.map((p, i) => ({ n: i + 1, type: p.type, title: p.title })), null, 2));
}

async function main() {
  const qa = process.argv.includes("--qa");
  const pages = bookPages();
  const fichas = fichasPages();
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    await printPdf(browser, bookHtml(pages), OUT_BOOK, { width: "1080px", height: "1920px" }, "livro");
    if (OUT_FICHAS) await printPdf(browser, fichasHtml(fichas), OUT_FICHAS, { format: "A4" }, "fichas");
  } finally {
    await browser.close();
  }
  const sizes = { book: sizeOf(OUT_BOOK), ...(OUT_FICHAS && { fichas: sizeOf(OUT_FICHAS) }) };
  for (const key of Object.keys(sizes)) {
    if (sizes[key] > BUDGET[key]) throw new Error(`${key}: ${sizes[key]} bytes passa o orçamento de ${BUDGET[key]}`);
  }
  const mb = (b) => (b / 1024 / 1024).toFixed(2);
  console.log(`Livro:  ${OUT_BOOK} (${pages.length} páginas, ${mb(sizes.book)} MB)`);
  if (OUT_FICHAS) console.log(`Fichas: ${OUT_FICHAS} (${fichas.length} páginas, ${mb(sizes.fichas)} MB)`);
  if (qa) {
    await qaPngs(pages, fichas.length);
    console.log(`QA: ${QA_DIR}`);
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
