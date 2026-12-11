// Markdown do método -> HTML das páginas do livro e das fichas.
// Convenções: content/metodo/*.md e o relatório da Task 4 (=== quebra de página,
// # capa/parte, ## Dia N, ### página normal, :::exemplo / :::fuga <id> / :::nota / :::ilustracao <id>, → Ficha N).
// O livro 1M (content/1m) usa também :::mensagem (rótulo "**Situação**" e o texto num balão).
import { Marked } from "marked";
import { ilustracao } from "./ilustracoes.mjs";

/** Espelho de lib/diagnostico/fugas.ts (o teste garante que bate). */
export const FUGA_NAMES = {
  generoso: "O Generoso",
  impulsivo: "O Impulsivo",
  adiador: "O Adiador",
  invisivel: "O Invisível",
};

/** Chave do ícone de cada fuga, como em lib/diagnostico/fugas.ts (`icone`). */
export const FUGA_ICONS = {
  generoso: "handshake",
  impulsivo: "zap",
  adiador: "hourglass",
  invisivel: "search",
};

// Os mesmos traços de components/ui/icons.tsx (estilo lucide, viewBox 24, traço 2).
const ICON_PATHS = {
  handshake:
    '<path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/>',
  hourglass:
    '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.17a2 2 0 0 0-.59-1.42L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22"/><path d="M7 2v4.17a2 2 0 0 0 .59 1.42L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
};

export function icon(name, className = "icon") {
  const paths = ICON_PATHS[name];
  if (!paths) throw new Error(`Ícone desconhecido: ${name}`);
  return `<svg class="${className}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

const marked = new Marked({ gfm: true, breaks: false });

export function escapeHtml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Tipografia: aspas curvas e palavras com hífen sem quebra ("põe-na", "pô-lo").
 * Corre sobre o Markdown, antes de haver HTML.
 */
export function typo(text) {
  return text
    .replace(/(^|[\s(\[*_])"(?=\S)/gm, "$1\u201C")
    .replace(/"/g, "\u201D")
    .replace(/\p{L}+(?:-\p{L}+)+/gu, (w) => `<span class="nw">${w}</span>`);
}

/** Markdown em linha (sem <p>). */
export function inline(md) {
  return marked.parseInline(typo(md.trim()));
}

/** Campos para preencher: linhas só de "_" viram uma linha de escrita; "____" no texto, um traço. */
function blanks(text) {
  return text
    .replace(/^[ \t]*_{4,}[ \t]*$/gm, '<div class="line"></div>')
    .replace(/_{3,}/g, (m) => `<span class="blank" style="--n:${m.length}"></span>`);
}

function md(text) {
  return marked
    .parse(blanks(typo(text)))
    .replace(/<input[^>]*type="checkbox"[^>]*>\s*/g, '<span class="box"></span>')
    .replace(/<li><span class="box"><\/span>/g, '<li class="task"><span class="box"></span>')
    .replace(/(<td[^>]*>)\[ \]\s*/g, '$1<span class="box"></span>');
}

/** Retira as marcas [CONFIRMAR: …] e o espaço que ficava antes delas. */
export function stripConfirmMarkers(text) {
  return text.replace(/[ \t]*\[CONFIRMAR[^\]]*\]/g, "");
}

/** Divide nas linhas `===` e devolve as páginas não vazias, sem espaços à volta. */
export function splitPages(text) {
  return text
    .split(/^[ \t]*===[ \t]*$/m)
    .map((p) => p.trim())
    .filter(Boolean);
}

/** capa (página 1), parte (# …), dia (## Dia …), fuga (tem :::fuga) ou texto. */
export function pageType(page, index) {
  if (index === 0) return "capa";
  if (/^# /m.test(page)) return "parte";
  if (/^## Dia \d+/m.test(page)) return "dia";
  if (/^:::fuga\s/m.test(page)) return "fuga";
  return "texto";
}

const FICHA_LINE = /^→\s*Ficha\s+(\d+):\s*(.+)$/;

function fichaChips(items) {
  const chips = items
    .map(
      ({ num, name }) =>
        `<div class="ficha-chip">${icon("file", "icon ficha-chip__icon")}<span class="ficha-chip__num">Ficha ${num}</span><span class="ficha-chip__name">${inline(name)}</span></div>`,
    )
    .join("");
  return `<div class="fichas">${chips}</div>`;
}

function card(kind, arg, inner) {
  if (kind === "exemplo") {
    return `<div class="card card--exemplo"><div class="card__label">Exemplo</div><div class="card__body">${renderBlocks(inner)}</div></div>`;
  }
  if (kind === "ilustracao") {
    if (inner.trim()) throw new Error(`:::ilustracao ${arg} não leva conteúdo`);
    return ilustracao(arg);
  }
  if (kind === "mensagem") {
    // Mensagem pronta a copiar: "**Situação**" na primeira linha vira o rótulo; o resto fica num balão.
    const lines = inner.trim().split("\n");
    const head = lines[0]?.match(/^\*\*(.+)\*\*$/);
    if (!head) throw new Error(`:::mensagem começa com "**Situação**":\n${inner}`);
    return (
      `<div class="card card--mensagem"><div class="card__label">${inline(head[1])}</div>` +
      `<div class="card__body">${renderBlocks(lines.slice(1).join("\n"))}</div></div>`
    );
  }
  if (kind === "nota") {
    return `<div class="card card--nota"><div class="card__body">${renderBlocks(inner)}</div></div>`;
  }
  if (kind === "fuga") {
    const name = FUGA_NAMES[arg];
    if (!name) throw new Error(`Fuga desconhecida: ${arg}`);
    return (
      `<div class="card card--fuga" data-fuga="${arg}">` +
      `<div class="fuga__head"><div class="fuga__icon">${icon(FUGA_ICONS[arg])}</div>` +
      `<div><div class="fuga__eyebrow">A fuga</div><h2 class="fuga__name">${escapeHtml(name)}</h2></div></div>` +
      `<div class="card__body">${renderBlocks(inner)}</div></div>`
    );
  }
  throw new Error(`Bloco desconhecido: :::${kind}`);
}

/**
 * Renderiza Markdown com os blocos do método: :::exemplo, :::fuga <id>, :::nota
 * (cartões), linhas "→ Ficha N: nome" (chips) e caixas "- [ ]" / "[ ]".
 */
export function renderBlocks(text) {
  const lines = text.split("\n");
  const out = [];
  let buffer = [];
  let chips = null;

  const flush = () => {
    if (buffer.join("").trim()) {
      if (chips) {
        out.push(fichaChips(chips));
        chips = null;
      }
      out.push(md(buffer.join("\n")));
    }
    buffer = [];
  };
  const flushChips = () => {
    if (chips) out.push(fichaChips(chips));
    chips = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const open = line.match(/^:::(\w+)(?:\s+(\S+))?\s*$/);
    if (open) {
      flush();
      flushChips();
      const inner = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ":::") inner.push(lines[i++]);
      if (i >= lines.length) throw new Error(`Bloco :::${open[1]} sem fecho`);
      out.push(card(open[1], open[2], inner.join("\n")));
      continue;
    }
    const ficha = line.trim().match(FICHA_LINE);
    if (ficha) {
      flush();
      (chips ??= []).push({ num: ficha[1], name: ficha[2] });
      continue;
    }
    buffer.push(line);
  }
  flush();
  flushChips();
  return out.join("\n");
}

const STEP_LINE = /^\*\*(Tarefa|Porquê|Feito quando):\*\*\s*(.*)$/;
const STEP_CLASS = { Tarefa: "tarefa", Porquê: "porque", "Feito quando": "feito" };

function renderDia(page) {
  const lines = page.split("\n");
  const heading = lines.shift().match(/^## Dia (\d+):\s*(.+)$/);
  if (!heading) throw new Error(`Página de dia sem título "## Dia N: …":\n${page}`);
  // A ilustração (logo a seguir ao título) fica entre o título e os passos.
  let figure = "";
  while (lines.length && !lines[0].trim()) lines.shift();
  const ilu = lines[0]?.match(/^:::ilustracao\s+(\S+)\s*$/);
  if (ilu) {
    if (lines[1]?.trim() !== ":::") throw new Error(`:::ilustracao ${ilu[1]} sem fecho logo a seguir`);
    figure = ilustracao(ilu[1]);
    lines.splice(0, 2);
  }
  const steps = [];
  const rest = [];
  let current = null;
  for (const line of lines) {
    const step = line.match(STEP_LINE);
    if (step) {
      current = { label: step[1], text: [step[2]] };
      steps.push(current);
    } else if (current && !FICHA_LINE.test(line.trim()) && !line.startsWith(":::")) {
      current.text.push(line);
    } else {
      current = null;
      rest.push(line);
    }
  }
  const stepsHtml = steps
    .map((s) => {
      const mark = s.label === "Feito quando" ? icon("check", "icon step__check") : "";
      return `<div class="step step--${STEP_CLASS[s.label]}"><div class="step__label">${mark}${s.label}</div><div class="step__body">${md(s.text.join("\n"))}</div></div>`;
    })
    .join("");
  return (
    `<div class="dia__badge">Dia ${heading[1]}</div>` +
    `<h2 class="page__title">${inline(heading[2])}</h2>` +
    figure +
    `<div class="steps">${stepsHtml}</div>` +
    renderBlocks(rest.join("\n"))
  );
}

function renderCapa(page) {
  const lines = page.split("\n").map((l) => l.trim()).filter(Boolean);
  const title = lines.shift().replace(/^#\s+/, "");
  const tag = lines.pop();
  const promise = lines.join(" ");
  const [first, ...more] = title.split(":");
  const titleHtml = more.length
    ? `${escapeHtml(first)}:<br><span class="accent">${escapeHtml(more.join(":").trim())}</span>`
    : escapeHtml(title);
  return (
    `<div class="capa__tag">${inline(tag)}</div>` +
    `<h1 class="capa__title">${titleHtml}</h1>` +
    `<div class="capa__rule"></div>` +
    `<p class="capa__promise">${inline(promise)}</p>`
  );
}

function renderParte(page) {
  const lines = page.split("\n").map((l) => l.trim()).filter(Boolean);
  const h1 = lines.shift().match(/^# Parte (\d+):\s*(.+)$/);
  if (!h1) throw new Error(`Abertura de parte inválida:\n${page}`);
  return (
    `<div class="parte__num">${h1[1]}</div>` +
    `<h1 class="parte__title"><span class="parte__eyebrow">Parte ${h1[1]}:</span> <span class="parte__name">${inline(h1[2])}</span></h1>` +
    `<div class="parte__rule"></div>` +
    lines.map((l) => `<p class="parte__dias">${inline(l)}</p>`).join("")
  );
}

function renderTexto(page, type) {
  const lines = page.split("\n");
  let title = "";
  const heading = lines[0]?.match(/^###\s+(.+)$/);
  if (heading) {
    lines.shift();
    title = heading[1];
  }
  // Na página de fuga, o cartão já mostra o nome em grande: o ### repetido sai.
  if (type === "fuga") {
    const id = page.match(/^:::fuga\s+(\S+)/m)?.[1];
    if (FUGA_NAMES[id] === title) title = "";
  }
  return (title ? `<h2 class="page__title">${inline(title)}</h2>` : "") + renderBlocks(lines.join("\n"));
}

/** HTML do conteúdo de uma página do livro, conforme o tipo. */
export function renderPage(page, index) {
  const type = pageType(page, index);
  let html;
  if (type === "capa") html = renderCapa(page);
  else if (type === "parte") html = renderParte(page);
  else if (type === "dia") html = renderDia(page);
  else html = renderTexto(page, type);
  return { type, html };
}

// "**Título**" seguido de uma lista: junta os pares num grupo (a Ficha 4 põe-nos em colunas).
function groupLists(html) {
  const grouped = html.replace(
    /<p><strong>[^<]+<\/strong><\/p>\s*<ul>[\s\S]*?<\/ul>/g,
    (m) => `<div class="group">${m}</div>`,
  );
  return grouped.replace(/(?:<div class="group">[\s\S]*?<\/ul><\/div>\s*){2,}/g, (m) => `<div class="groups">${m}</div>`);
}

/** HTML de uma ficha (## Ficha N: nome). */
export function renderFicha(page) {
  const lines = page.split("\n");
  const h = lines.shift().match(/^## Ficha (\d+):\s*(.+)$/);
  if (!h) throw new Error(`Ficha sem título "## Ficha N: …":\n${page}`);
  const body = lines.join("\n").trim();
  const [intro, ...rest] = body.split(/\n\s*\n/);
  return {
    num: Number(h[1]),
    html:
      `<header class="sheet__head"><div class="sheet__num">Ficha ${h[1]}</div><h1 class="sheet__title">${inline(h[2])}</h1>` +
      `<p class="sheet__intro">${inline(intro)}</p></header>` +
      `<div class="sheet__body">${groupLists(renderBlocks(rest.join("\n\n")))}</div>`,
  };
}
