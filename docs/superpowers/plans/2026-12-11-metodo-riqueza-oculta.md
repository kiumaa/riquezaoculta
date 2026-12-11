# Riqueza Oculta: O Método (entregável) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Write the 30-day method book and its printable sheets, export them as two PDFs in the site's visual identity, and deliver them in place of the old `Riqueza_Oculta.pdf`.

**Architecture:** The text lives in Markdown under `content/metodo/`. A Node script (`scripts/metodo/build.mjs`) turns it into HTML with page templates and CSS, then prints PDFs with `playwright-core` driving the system Chrome. The output goes to `data/`. `lib/fulfillment.ts` gains a `fichas` deliverable and points `riqueza` at the new book.

**Tech Stack:** Markdown (`marked`, devDependency), HTML/CSS, `playwright-core` (devDependency, `channel: "chrome"`, no browser download), Inter (embedded from `@fontsource/inter` or from the Next font files, subsetted by Chrome when printing), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-11-metodo-riqueza-oculta-design.md`. Read it entirely before any task; its "O método" and "Decisões tomadas depois da revisão" sections are binding.

## Global Constraints

- **Language:** Angolan Portuguese, always addressing the reader as "tu". Local examples: candongueiro, saldo da Unitel, kixikila, Multicaixa Express, Luanda. No Brazilian or Portugal-only forms.
- **No promised returns or result numbers.** Interest rates only as "as taxas mudam, confirma no teu banco".
- **Examples:** every person or number example is visibly labelled "Exemplo". Never a real-looking testimonial.
- **Tone:** practical and measured in Kz. No law-of-attraction, "vibração", "universo", "manifestar".
- **No emojis** anywhere in the PDFs.
- **Approved promise, verbatim, on the cover or opening page:** "Riqueza Oculta: o método definitivo para parar de perder o dinheiro que já ganhas e pô-lo a render, em 30 dias, com o salário que tens hoje."
- **Product name:** "Riqueza Oculta: O Método" (capital O).
- **The four fugas:** use the names and ids from `lib/diagnostico/fugas.ts`: generoso "O Generoso", impulsivo "O Impulsivo", adiador "O Adiador", invisivel "O Invisível".
- **Part names, exactly:**
  - "Parte 1: Ver para onde o dinheiro foge" (dias 1 a 7)
  - "Parte 2: Prender o dinheiro" (dias 8 a 21)
  - "Parte 3: Multiplicá-lo" (dias 22 a 30)
- **Book visual:**
  - page 1080×1920 CSS px, PDF page set to the same size (9:16);
  - background `#030806`; greens `#20e67e` / `#15b663` / `#9bffcb`; text `#ebfff3`; muted `#9cb8ab`;
  - font Inter; body 30 to 34 px;
  - dark glass cards and a soft CSS radial green glow; no raster backgrounds.
- **Sheets visual:** A4, light background (white or `#F4F5F7`), Inter, green `#0B7A47` accent, print-friendly, each sheet says "ou copia para um caderno".
- **Size budgets:** book ≤ 8 MB, sheets ≤ 2 MB.
- **Output files:** `data/riqueza-oculta-o-metodo.pdf` and `data/riqueza-oculta-fichas.pdf`.
- **Bank facts:** any Angolan bank or market fact (minimums, terms, taxes, early withdrawal, Treasury access) carries an inline marker `[CONFIRMAR: …]` in the Markdown. The build strips these markers from the PDF and lists them in `content/metodo/factos-a-confirmar.md`.
- **Repo rules:**
  - never read or print `.env.local`;
  - don't touch `main`, don't push;
  - before committing, run `git checkout -- data/runtime.json tsconfig.tsbuildinfo` if they changed;
  - commit messages in Portuguese, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Markdown conventions (shared by Tasks 1–4)

- `===` on its own line: page break. Each book page holds one idea.
- `# Título`: a part-opening page. It stands alone on its page.
- `## Dia N: título`: a day-task page. The body has a block `**Tarefa:**`, a block `**Porquê:**` and a block `**Feito quando:**`, plus an optional `→ Ficha N: nome`.
- `:::exemplo` … `:::`: an example card, labelled "Exemplo".
- `:::fuga <id>` … `:::`: a fuga card. `<id>` is one of the four ids.
- `:::nota` … `:::`: a highlighted note card.
- Sheets live in `content/metodo/fichas.md`. Each sheet starts with `## Ficha N: nome`, and sheets are separated by `===`. Empty table rows and lines are written as Markdown tables or `____` lines.

## Review Focus

1. **A reader on a cheap Android opens the PDF over mobile data:** the file stays under budget, and the text is readable without zooming. Task 5 asserts size and page dimensions.
2. **A buyer from the old catalog (v1) who bought the extra** downloads the new book and the sheets, not the old PDF. Task 6 tests it.
3. **Old links `?item=bonus`** still download the book. Task 6 tests it.
4. **`[CONFIRMAR]` markers never reach the PDF.** Task 5 tests it on the extracted text.
5. **A fuga name or part name drifts between the book, the result page and the diagnostic.** Task 6 asserts that `fugas.ts` `parteMetodoTexto` equals "Parte 2: Prender o dinheiro" for all four. Tasks 1–3 use the exact names.

---

### Task 1: Manuscript — abertura and Parte 1

**Files:**
- Create: `content/metodo/00-abertura.md`, `content/metodo/01-ver.md`

**Interfaces:**
- Produces: Markdown that follows the conventions above. Day numbering starts at Dia 1. The "Dia 0" setup goes in the abertura.

- [ ] **Step 1: Write `00-abertura.md`.** Pages, in order:
  1. capa (title, promise, "30 dias · com o salário que tens hoje");
  2. como usar o livro (one task a day, 10 to 15 minutes, the three parts);
  3. the central idea (the problem is where money leaves without a decision, not how much you earn);
  4. Dia 0 (salário líquido, dia em que cai, saldo no fim do mês passado), linked to "Ficha 1: O meu ponto de partida".
- [ ] **Step 2: Write `01-ver.md`.**
  - Part opening, then Dias 1 to 7. Days 1 to 6 are the 7-day spending log, each day adding one focus: small spends, family help, impulse, salary day. Dia 7 is the salary map in % and Kz.
  - Then the four `:::fuga` cards. Each has: sinais, custo escondido (an `:::exemplo` calculated in Kz) and "a regra que a fecha está na Parte 2".
  - Then the paper fuga test (a checklist of signs per fuga), with the rule: if it disagrees with the online diagnosis, the Dia 7 map decides; the main fuga is the one that costs most in Kz.
  - Link the relevant sheets: "Ficha 2: Registo de 7 dias", "Ficha 3: Mapa do salário", "Ficha 4: Teste das fugas".
- [ ] **Step 3: Self-check** against Global Constraints (language, no emojis, examples labelled, exact names).
- [ ] **Step 4: Commit** `docs(metodo): abertura e Parte 1`.

### Task 2: Manuscript — Parte 2

**Files:**
- Create: `content/metodo/02-prender.md`

**Interfaces:**
- Consumes: the fuga cards and sheet numbers from Task 1 (Fichas 1 to 4).
- Produces: Fichas 5 and 6, referenced by name.

- [ ] **Step 1: Write the part opening and Dias 8 to 21.** It must contain:
  - **Pagar-te primeiro:** start at 5 to 10%, taken on salary day.
  - **Separar o dinheiro:** two places, one to spend and one to keep. A second account or a savings account; no bank named as a recommendation.
  - **One rule per fuga, each with ready-made words or steps:**
    - Generoso: a fixed monthly help budget plus "sim, mas até aqui", with 3 ready phrases for family.
    - Impulsivo: the 24-hour rule plus the list "quando tiver dinheiro guardado para isso".
    - Invisível: a daily cap for small spends, in cash or on a separate card.
    - Adiador: the 15-minute salary-day plan with a fixed checklist.
  - **Dia 21:** review, how much was kept compared with last month.
  - Days alternate between setting up a rule and practising or checking it. The reader applies their main fuga's rule first; the others are optional.
  - Link "Ficha 5: As minhas regras" and "Ficha 6: O plano de 15 minutos".
- [ ] **Step 2: Self-check and commit** `docs(metodo): Parte 2`.

### Task 3: Manuscript — Parte 3, fecho, fichas, factos

**Files:**
- Create: `content/metodo/03-multiplicar.md`, `content/metodo/04-fecho.md`, `content/metodo/fichas.md`, `content/metodo/factos-a-confirmar.md`

**Interfaces:**
- Consumes: Fichas 1 to 6 from Tasks 1 and 2.
- Produces: `fichas.md` with Fichas 1 to 8:
  1. O meu ponto de partida
  2. Registo de 7 dias
  3. Mapa do salário
  4. Teste das fugas
  5. As minhas regras
  6. O plano de 15 minutos
  7. O meu fundo de emergência
  8. Checklist dos 30 dias

- [ ] **Step 1: Research public sources** before writing: BNA, BODIVA, and the retail pages of large Angolan banks. Look for how a person buys Treasury bonds (OT/BT) through a bank and how term deposits work. Keep the claims conservative. Mark every specific fact `[CONFIRMAR: <fact> — fonte: <url or "não encontrada">]`.
- [ ] **Step 2: Write `03-multiplicar.md`.** Part opening, then Dias 22 to 30:
  - **Emergency fund:** 1 month of essential expenses, then 3.
  - **Depósito a prazo and títulos do Tesouro through the bank:** how, risks and terms, with "as taxas mudam, confirma no teu banco".
  - **Kixikila:** as a savings discipline, with its risks.
  - **One bridge page to "1M em Uma Semana":** the extra in the purchase, not an aggressive sell.
  - **Dia 30:** the new map against the first, and the commitment for next month. Link "Ficha 7" and "Ficha 8".
- [ ] **Step 3: Write `04-fecho.md`:**
  - the one-page summary (ver, prender, multiplicar);
  - the VIP group: the literal placeholder text "Grupo VIP no WhatsApp: o link está na tua página de acesso";
  - the legal note: "Conteúdo educativo. Não é aconselhamento financeiro personalizado."
- [ ] **Step 4: Write `fichas.md`** (8 sheets, printable, each with "ou copia para um caderno").
- [ ] **Step 5: Write `factos-a-confirmar.md`** by listing every `[CONFIRMAR]` marker with its file and the sentence it sits in.
- [ ] **Step 6: Commit** `docs(metodo): Parte 3, fecho e fichas`.

### Task 4: Manuscript editorial pass

**Files:**
- Modify: `content/metodo/*.md`

- [ ] **Step 1:** Read all the files in order as the reader would.
  - Fix inconsistencies: sheet numbers, day numbers 0 to 30 with no gaps or repeats, exact part and fuga names.
  - Fix the promise text and any forbidden vocabulary (grep for `vibra|universo|manifest|garant|lucro certo` and emojis).
- [ ] **Step 2:** Count the book pages (`===` blocks plus 1). Target 50 to 70; report the count. If it is above 80, tighten the text.
- [ ] **Step 3: Commit** `docs(metodo): revisão editorial`.

### Task 5: PDF build system and export

**Files:**
- Create: `scripts/metodo/build.mjs`, `scripts/metodo/markdown.mjs`, `scripts/metodo/templates/book.css`, `scripts/metodo/templates/fichas.css`, `tests/metodo/markdown.test.ts`
- Modify: `package.json` (devDependencies `marked`, `playwright-core`; script `"metodo:build": "node scripts/metodo/build.mjs"`)
- Output: `data/riqueza-oculta-o-metodo.pdf`, `data/riqueza-oculta-fichas.pdf`

**Interfaces:**
- Produces:
  - `export function splitPages(md: string): string[]`
  - `export function stripConfirmMarkers(md: string): string`
  - `export function renderBlocks(md: string): string`. It turns the `:::exemplo|fuga <id>|nota` containers into `<div class="card card--exemplo">…` etc., with the "Exemplo" label injected, and renders the rest with `marked`.

- [ ] **Step 1: Write failing tests** in `tests/metodo/markdown.test.ts`:
  - `splitPages("a\n===\nb")` returns `["a","b"]`.
  - `stripConfirmMarkers("Taxa [CONFIRMAR: x — fonte: y] fixa.")` returns `"Taxa fixa."`. Collapse the double space left behind.
  - `renderBlocks(":::exemplo\nA Joana\n:::")` contains `class="card card--exemplo"` and the text `Exemplo`.
  - `renderBlocks(":::fuga impulsivo\nx\n:::")` contains `data-fuga="impulsivo"` and the name `O Impulsivo`, read from `lib/diagnostico/fugas.ts` or a mirrored map tested to match it.
- [ ] **Step 2: Run** `npx vitest run tests/metodo`. Expect FAIL. Implement `markdown.mjs`, then run again and expect PASS.
- [ ] **Step 3: Build `build.mjs`.**
  - Concatenate `00`–`04` in order, then strip the markers, split the pages and wrap each page in a `<section class="page page--{tipo}">`. The type is inferred: capa for page 1, parte for H1, dia for H2 "Dia", fuga, or texto.
  - Embed Inter as base64 `@font-face`, weights 400, 500 and 600.
  - Print with `chromium.launch({ channel: "chrome" })`, `page.pdf({ width: "1080px", height: "1920px", printBackground: true })`.
  - Then do the same for the sheets with `format: "A4"`.
  - Glow and cards are CSS-only.
  - Add a light footer with the page number and "Riqueza Oculta: O Método".
- [ ] **Step 4: Page types.**
  - Capa: big title and the promise.
  - Parte: a big part number and the name.
  - Dia: a "Dia N" badge, title, Tarefa / Porquê / Feito quando cards, and a "Ficha" chip.
  - Fuga: an icon (inline SVG matching the site's icons in `components/ui/icons.tsx` / `components/funnel/fuga-icon.tsx`), sinais, an Exemplo card and the rule pointer.
  - Text pages: a clean column.
- [ ] **Step 5: Run** `npm run metodo:build`, then verify:
  - `pdfinfo` shows 1080×1920 pt-equivalent pages for the book and A4 for the sheets;
  - the sizes fit the budgets (book ≤ 8 MB, sheets ≤ 2 MB);
  - `pdftotext` output contains no `CONFIRMAR` and no emoji code points (`grep -P "[\x{1F300}-\x{1FAFF}\x{2600}-\x{27BF}]"` finds nothing);
  - the promise sentence is present verbatim.
- [ ] **Step 6: Visual QA.** Render 6 representative pages to PNG with `pdftoppm -r 40` or Playwright screenshots of the HTML: capa, parte, a dia, a fuga, an exemplo and a ficha. Save them to `.superpowers/metodo-qa/`. Fix overflow: no text may be cut off at the page bottom. Script a check that every `.page` has `scrollHeight <= 1920`.
- [ ] **Step 7: Commit** the scripts, tests, package changes and both PDFs: `feat(metodo): livro e fichas em PDF`.

### Task 6: Delivery wiring

**Files:**
- Modify: `lib/fulfillment.ts`, `app/api/download/[reference]/route.ts` (only if it whitelists ids), `app/acesso/page.tsx` (only if it assumes one file per product), `lib/diagnostico/fugas.ts`, the copy that lists what you receive (grep `Riqueza-Oculta.pdf|Riqueza_Oculta.pdf`), `tests/payment/fulfillment.test.ts`, plus a new `tests/diagnostico/fugas-parte.test.ts`
- Delete: `data/Riqueza_Oculta.pdf` (it stays in git history)

**Interfaces:**
- `DeliverableId` = `"guia1m" | "riqueza" | "fichas"`.
- `FILES.riqueza = { file: "riqueza-oculta-o-metodo.pdf", downloadName: "Riqueza-Oculta-O-Metodo.pdf" }`.
- `FILES.fichas = { file: "riqueza-oculta-fichas.pdf", downloadName: "Riqueza-Oculta-Fichas.pdf" }`.
- `TITLES`:
  - `v1.fichas = "Bónus: Fichas do Método"`
  - `v2.fichas = "Fichas do Método"`
- `ID_ALIASES` adds `fichas: "fichas"`; `bonus` stays mapped to `"riqueza"`.

- [ ] **Step 1: Write failing tests.**
  - v2 without bump → ids `["riqueza","fichas"]`.
  - v2 with bump → `["riqueza","fichas","guia1m"]`.
  - v1 with bump → `["guia1m","riqueza","fichas"]`.
  - v1 without bump → `["guia1m"]`.
  - `getDeliverableById("bonus")?.file === "riqueza-oculta-o-metodo.pdf"`.
  - `getDeliverableById("fichas")` is defined.
  - For every fuga in `FUGAS`, `parteMetodo === 2` and `parteMetodoTexto === "Parte 2: Prender o dinheiro"`.
- [ ] **Step 2: Run, then implement.**
  - Update `lib/fulfillment.ts` and `lib/diagnostico/fugas.ts`.
  - Check `fs.existsSync(path.join(process.cwd(), "data", f.file))` for every file in a test.
  - Update `/acesso` and the download route so that each deliverable in `getDeliverables` gets a download button, with no hardcoded two-file assumption.
  - Update the result-page usages if any read `parteMetodo` numerically.
- [ ] **Step 3: Run** `npm test`, `npx tsc --noEmit` and `npm run lint`. All pass.
- [ ] **Step 4: Commit** `feat(entrega): livro novo do Método e fichas`.
