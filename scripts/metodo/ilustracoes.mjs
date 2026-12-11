// Ilustrações do livro do método: cenas em SVG feitas com ícones Lucide (ISC) e formas simples,
// nas cores da marca. Uso no Markdown, logo a seguir ao título da página:
//
//   :::ilustracao mapa
//   :::
//
// Cada cena ocupa a largura do texto (864 px) e 320 px de altura. Sem números inventados: as cenas
// mostram ideias (fluxos, proporções, hábitos), nunca valores. Servem os dois livros (Método e 1M).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ICONS = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "icones-lucide.json"), "utf8"));

const W = 864;
const H = 320;
const C = {
  bg: "#030806",
  panel: "#0a1712",
  card: "#0f241b",
  brand: "#20e67e",
  dark: "#15b663",
  bright: "#9bffcb",
  ink: "#ebfff3",
  soft: "#9cb8ab",
  muted: "#3d5a4f",
  line: "rgba(155,255,203,0.16)",
};

const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Ícone Lucide centrado em (x, y), com `size` px e traço visual de ~`stroke` px. */
function ic(name, x, y, size, color = C.brand, stroke = 3.2) {
  const paths = ICONS[name];
  if (!paths) throw new Error(`Ícone Lucide em falta: ${name}`);
  const s = size / 24;
  return (
    `<g transform="translate(${x - size / 2} ${y - size / 2}) scale(${s})" fill="none" stroke="${color}" ` +
    `stroke-width="${(stroke / s).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`
  );
}

/** Círculo com ícone. `hero` tem brilho e anel da marca; `dim` fica apagado. */
function badge(x, y, r, name, variant = "normal") {
  const hero = variant === "hero";
  const dim = variant === "dim";
  const ring = hero ? C.brand : dim ? C.muted : "rgba(32,230,126,0.45)";
  const fill = hero ? "url(#il-hero)" : C.card;
  const color = dim ? C.soft : hero ? C.bright : C.brand;
  return (
    (hero ? `<circle cx="${x}" cy="${y}" r="${r * 1.55}" fill="url(#il-glow)"/>` : "") +
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${ring}" stroke-width="${hero ? 3 : 2}"/>` +
    ic(name, x, y, r * (hero ? 1.05 : 1.0), color, hero ? 3.6 : 3)
  );
}

function label(x, y, text, { size = 28, color = C.ink, weight = 500, anchor = "middle" } = {}) {
  return `<text x="${x}" y="${y}" font-family="Inter" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${esc(text)}</text>`;
}

const sub = (x, y, text, o = {}) => label(x, y, text, { size: 23, color: C.soft, weight: 400, ...o });

/** Seta de (x1,y1) a (x2,y2), tracejada ou cheia. */
function arrow(x1, y1, x2, y2, { dashed = true, color = C.brand, width = 3 } = {}) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const h = 13;
  const p1 = [x2 - h * Math.cos(a - 0.5), y2 - h * Math.sin(a - 0.5)];
  const p2 = [x2 - h * Math.cos(a + 0.5), y2 - h * Math.sin(a + 0.5)];
  return (
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"${dashed ? ' stroke-dasharray="2 10"' : ""}/>` +
    `<polyline points="${p1.join(",")} ${x2},${y2} ${p2.join(",")}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
  );
}


/** Linha de texto fingida (barra arredondada). */
const skel = (x, y, w, color = C.muted, h = 12) => `<rect x="${x}" y="${y - h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="${color}"/>`;

function card(x, y, w, h, { fill = C.card, stroke = C.line, r = 22 } = {}) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
}

// ---------- Moldes ----------

/** Passos em linha, ligados por setas. `hi` = índice em destaque. */
function steps(items, { hi = -1, y = 138 } = {}) {
  const n = items.length;
  const gap = W / n;
  let out = "";
  items.forEach((it, i) => {
    const x = gap * (i + 0.5);
    if (i < n - 1) out += arrow(x + 66, y, x + gap - 66, y);
    out += badge(x, y, 54, it.icon, i === hi ? "hero" : it.dim ? "dim" : "normal");
    out += label(x, y + 104, it.label, { weight: 600, color: i === hi ? C.bright : C.ink });
    if (it.sub) out += sub(x, y + 136, it.sub);
  });
  return out;
}

/** Ícone central com satélites à volta; `leaks` liga o centro aos satélites com setas para fora. */
function orbit(center, sats, { leaks = false, label: lab, dist = 250, ry = 0.5 } = {}) {
  const cx = W / 2;
  const cy = lab ? 140 : 160;
  let out = `<ellipse cx="${cx}" cy="${cy}" rx="${dist}" ry="${dist * ry}" fill="none" stroke="${C.line}" stroke-width="2" stroke-dasharray="3 9"/>`;
  const n = sats.length;
  sats.forEach((s, i) => {
    // satélites espalhados por uma elipse inteira, começando à esquerda
    const ang = (360 * i) / n + 200;
    const x = cx + dist * Math.cos((ang * Math.PI) / 180);
    const y = cy + dist * ry * Math.sin((ang * Math.PI) / 180);
    if (leaks) {
      const d = Math.hypot(x - cx, y - cy);
      const ux = (x - cx) / d;
      const uy = (y - cy) / d;
      out += arrow(cx + ux * 86, cy + uy * 86, x - ux * 46, y - uy * 46);
    }
    out += badge(x, y, 36, s, "normal");
  });
  out += badge(cx, cy, 64, center, "hero");
  if (lab) out += label(cx, 300, lab, { size: 22, color: C.soft, weight: 500 });
  return out;
}

/** Fichas lado a lado com ícone e nome; `mark` põe um selo (check, lock) no canto. */
function tiles(items, { mark } = {}) {
  const n = items.length;
  const gap = 20;
  const w = (W - gap * (n - 1)) / n;
  let out = "";
  items.forEach((it, i) => {
    const x = i * (w + gap);
    out += card(x, 24, w, 272);
    out += badge(x + w / 2, 124, 50, it.icon, it.hi ? "hero" : "normal");
    out += label(x + w / 2, 226, it.label, { weight: 600, size: n > 3 ? 26 : 28 });
    if (it.sub) out += sub(x + w / 2, 260, it.sub, { size: 22 });
    if (mark) {
      out += `<circle cx="${x + w - 30}" cy="54" r="18" fill="${C.brand}"/>` + ic(mark, x + w - 30, 54, 20, C.bg, 3.2);
    }
  });
  return out;
}

/** Donut com fatias (frações que somam 1); a fatia `hi` sai em destaque. */
function donut(cx, cy, r, parts, { hi = -1, width = 46 } = {}) {
  const circ = 2 * Math.PI * r;
  let acc = 0;
  let out = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.card}" stroke-width="${width}"/>`;
  const shades = [C.brand, C.dark, "#2f8f62", "#2a6b50", "#24503f", "#1d3d31"];
  parts.forEach((p, i) => {
    const len = p * circ;
    const color = i === hi ? C.bright : shades[i % shades.length];
    out +=
      `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${i === hi ? width + 10 : width}" ` +
      `stroke-dasharray="${(len - 6).toFixed(1)} ${(circ - len + 6).toFixed(1)}" stroke-dashoffset="${(-acc).toFixed(1)}" ` +
      `transform="rotate(-90 ${cx} ${cy})"/>`;
    acc += len;
  });
  return out;
}

/** Legenda com ícone e linha fingida. */
function legend(x, y, items, { step = 56 } = {}) {
  return items
    .map((it, i) => {
      const yy = y + i * step;
      return (
        `<circle cx="${x + 20}" cy="${yy}" r="20" fill="${C.card}" stroke="${it.color || C.line}" stroke-width="2"/>` +
        ic(it.icon, x + 20, yy, 22, it.color || C.brand, 2.6) +
        label(x + 56, yy + 8, it.label, { anchor: "start", size: 26, color: it.color === C.bright ? C.bright : C.ink })
      );
    })
    .join("");
}

/** Barras (alturas 0..1) com rótulos opcionais por baixo. */
function bars(x, y0, items, { w = 44, gap = 18, maxH = 200, hi = -1 } = {}) {
  return items
    .map((it, i) => {
      const h = Math.max(10, it.h * maxH);
      const xx = x + i * (w + gap);
      const color = i === hi ? C.brand : it.color || C.dark;
      return (
        `<rect x="${xx}" y="${y0 - h}" width="${w}" height="${h}" rx="10" fill="${color}"/>` +
        (it.label ? sub(xx + w / 2, y0 + 34, it.label, { size: 22 }) : "")
      );
    })
    .join("");
}

/** Curva suave de crescimento, de (x1,y1) a (x2,y2), com área por baixo. */
function curve(x1, y1, x2, y2) {
  const d = `M${x1},${y1} C${x1 + (x2 - x1) * 0.55},${y1} ${x1 + (x2 - x1) * 0.7},${y2 + 40} ${x2},${y2}`;
  return (
    `<path d="${d} L${x2},${y1 + 4} L${x1},${y1 + 4} Z" fill="url(#il-area)"/>` +
    `<path d="${d}" fill="none" stroke="${C.brand}" stroke-width="5" stroke-linecap="round"/>`
  );
}

const plus = (x, y) => label(x, y + 12, "+", { size: 44, color: C.soft, weight: 400 });

// ---------- Cenas ----------

const SCENES = {
  percurso: () =>
    steps([
      { icon: "eye", label: "Ver", sub: "Dias 1 a 7" },
      { icon: "lock", label: "Prender", sub: "Dias 8 a 21" },
      { icon: "sprout", label: "Multiplicar", sub: "Dias 22 a 30" },
    ], { hi: 2 }),

  resultado: () =>
    tiles(
      [
        { icon: "file-text", label: "O mapa", sub: "do teu salário" },
        { icon: "lock", label: "Uma regra", sub: "que te protege" },
        { icon: "trending-up", label: "Uma reserva", sub: "a render", hi: true },
      ],
      { mark: "check" },
    ),

  "salario-foge": () => orbit("wallet", ["bus", "smartphone", "shopping-bag", "users", "utensils", "receipt"], { leaks: true, dist: 300, ry: 0.42 }),

  "ponto-partida": () =>
    `<path d="M110,236 C260,236 300,96 450,110 S640,220 754,92" fill="none" stroke="${C.muted}" stroke-width="4" stroke-dasharray="2 12" stroke-linecap="round"/>` +
    badge(110, 236, 46, "map-pin", "hero") +
    label(110, 312, "Dia 0", { weight: 600, color: C.bright }) +
    badge(754, 92, 46, "flag", "dim") +
    label(754, 172, "Dia 30", { weight: 600 }) +
    `<circle cx="450" cy="110" r="10" fill="${C.muted}"/><circle cx="300" cy="170" r="8" fill="${C.muted}"/><circle cx="610" cy="160" r="8" fill="${C.muted}"/>`,

  observar: () => orbit("eye", ["receipt", "bus", "smartphone", "coins", "utensils"], { dist: 290, ry: 0.42 }),

  registo: () => {
    const rows = ["bus", "utensils", "smartphone", "gift"];
    let out = card(120, 18, 520, 284);
    rows.forEach((r, i) => {
      const y = 76 + i * 64;
      out += `<circle cx="178" cy="${y}" r="24" fill="${C.panel}" stroke="${C.line}" stroke-width="2"/>` + ic(r, 178, y, 26, C.brand, 2.6);
      out += skel(222, y - 8, 170 + ((i * 53) % 90), C.muted) + skel(222, y + 14, 90, "#1d3d31", 10);
      out += skel(540, y, 70, i === 1 ? C.brand : C.dark);
    });
    out += badge(700, 220, 62, "notebook-pen", "hero");
    return out;
  },

  "gastos-pequenos": () => {
    const small = Array.from({ length: 7 }, (_, i) => ({ h: 0.12 + ((i * 37) % 10) / 100 }));
    return (
      bars(40, 250, small, { w: 34, gap: 16 }) +
      sub(200, 292, "um gasto pequeno por dia") +
      arrow(410, 170, 520, 170, { dashed: true }) +
      bars(586, 250, [{ h: 1.0 }], { w: 130, maxH: 210, hi: 0 }) +
      sub(651, 292, "o mesmo num mês") +
      ic("coins", 651, 96, 56, C.bg, 4)
    );
  },

  ajudas: () => orbit("hand-coins", ["users", "heart-handshake", "gift", "house", "user"], { leaks: true, dist: 290, ry: 0.42 }),

  vontade: () => orbit("shopping-bag", ["zap", "sparkles", "smartphone", "utensils"], { dist: 270, ry: 0.42 }),

  "dia-salario": () => orbit("calendar-days", ["house", "zap", "droplet", "scroll-text", "landmark", "users"], { leaks: true, dist: 300, ry: 0.42 }),

  extrato: () => {
    const col = (x, title, icon, missing) => {
      let out = card(x, 20, 300, 280) + `<circle cx="${x + 46}" cy="66" r="24" fill="${C.panel}" stroke="${C.line}" stroke-width="2"/>` + ic(icon, x + 46, 66, 26, C.brand, 2.6) + label(x + 84, 76, title, { anchor: "start", size: 25, weight: 600 });
      [0, 1, 2, 3].forEach((i) => {
        const y = 136 + i * 42;
        if (missing && i === 2) out += `<rect x="${x + 30}" y="${y - 14}" width="240" height="28" rx="14" fill="none" stroke="${C.soft}" stroke-width="2" stroke-dasharray="6 8"/>`;
        else out += skel(x + 30, y, 150 + ((i * 41) % 60), C.muted) + skel(x + 210, y, 60, i === 2 ? C.brand : C.dark);
      });
      return out;
    };
    return col(40, "O teu registo", "notebook-pen", true) + col(524, "O extrato", "landmark", false) + badge(432, 160, 52, "search", "hero");
  },

  mapa: () =>
    donut(230, 160, 110, [0.34, 0.24, 0.16, 0.14, 0.12]) +
    ic("wallet", 230, 160, 56, C.bright, 3.4) +
    legend(430, 60, [
      { icon: "house", label: "Casa e contas fixas" },
      { icon: "utensils", label: "Comida e dia a dia" },
      { icon: "bus", label: "Transporte" },
      { icon: "users", label: "Ajudas à família" },
      { icon: "shopping-bag", label: "Compras por vontade" },
    ]),

  "quatro-fugas": () =>
    tiles([
      { icon: "handshake", label: "O Generoso" },
      { icon: "zap", label: "O Impulsivo" },
      { icon: "hourglass", label: "O Adiador" },
      { icon: "search", label: "O Invisível" },
    ]),

  teste: () => {
    let out = card(150, 18, 470, 284);
    [true, false, true, true].forEach((on, i) => {
      const y = 78 + i * 62;
      out += `<rect x="196" y="${y - 20}" width="40" height="40" rx="10" fill="${on ? C.brand : "none"}" stroke="${on ? C.brand : C.soft}" stroke-width="2.5"/>`;
      if (on) out += ic("check", 216, y, 28, C.bg, 3.6);
      out += skel(258, y, 180 + ((i * 67) % 120), on ? C.dark : C.muted);
    });
    out += badge(700, 200, 62, "list-checks", "hero");
    return out;
  },

  "pagar-primeiro": () =>
    steps([
      { icon: "banknote", label: "O salário cai" },
      { icon: "piggy-bank", label: "Tu primeiro", sub: "antes de tudo" },
      { icon: "wallet", label: "O resto", sub: "para o mês", dim: true },
    ], { hi: 1 }),

  "dois-sitios": () =>
    badge(170, 160, 58, "banknote", "normal") +
    label(170, 258, "Salário", { weight: 600 }) +
    arrow(240, 140, 560, 84) +
    arrow(240, 180, 560, 236) +
    badge(640, 76, 50, "wallet", "dim") +
    label(712, 86, "Gastar", { anchor: "start", weight: 600 }) +
    badge(640, 244, 50, "lock", "hero") +
    label(712, 254, "Guardar", { anchor: "start", weight: 600, color: C.bright }),

  transferencia: () =>
    steps([
      { icon: "calendar-days", label: "Dia do salário" },
      { icon: "repeat", label: "Transferência", sub: "marcada" },
      { icon: "piggy-bank", label: "Guardado", sub: "sem pensar" },
    ], { hi: 2 }),

  regra: () =>
    tiles(
      [
        { icon: "handshake", label: "Generoso" },
        { icon: "zap", label: "Impulsivo" },
        { icon: "hourglass", label: "Adiador" },
        { icon: "search", label: "Invisível" },
      ],
      { mark: "lock" },
    ),

  "a-vista": () => {
    let out = `<g transform="rotate(-4 300 160)">` + card(170, 34, 260, 252, { fill: "#16352a", stroke: "rgba(32,230,126,0.5)", r: 14 });
    out += ic("pencil", 220, 84, 30, C.brand, 2.8) + skel(250, 84, 140, C.brand) + skel(200, 150, 200, C.soft) + skel(200, 196, 160, C.muted) + skel(200, 240, 120, C.muted) + `</g>`;
    out += badge(600, 104, 46, "smartphone", "normal") + badge(720, 196, 46, "bell", "normal") + badge(580, 244, 40, "eye", "normal");
    return out;
  },

  revisao: () =>
    `<circle cx="432" cy="160" r="128" fill="none" stroke="${C.line}" stroke-width="3"/>` +
    `<path d="M560,160 A128,128 0 1 1 497,50" fill="none" stroke="${C.brand}" stroke-width="5" stroke-linecap="round"/>` +
    `<polyline points="478,36 499,50 486,72" fill="none" stroke="${C.brand}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>` +
    badge(432, 160, 70, "list-checks", "hero") +
    label(170, 140, "Ver", { weight: 600 }) + sub(170, 172, "o que correu") +
    label(694, 140, "Ajustar", { weight: 600 }) + sub(694, 172, "o que falhou"),

  recomecar: () => {
    const d = "M60,262 C170,250 250,160 340,146 S420,222 470,226 S580,170 640,140 S750,84 800,70";
    return (
      `<path d="${d} L800,282 L60,282 Z" fill="url(#il-area)"/>` +
      `<path d="${d}" fill="none" stroke="${C.brand}" stroke-width="5" stroke-linecap="round"/>` +
      `<circle cx="470" cy="226" r="12" fill="${C.bg}" stroke="${C.soft}" stroke-width="4"/>` +
      sub(470, 272, "falhaste um dia") +
      badge(800, 70, 40, "rotate-ccw", "hero") +
      label(600, 92, "recomeças", { anchor: "end", weight: 600, color: C.bright })
    );
  },

  preso: () =>
    bars(120, 262, [{ h: 0.3, label: "Semana 1" }, { h: 0.55, label: "Semana 2" }, { h: 0.85, label: "Semana 3" }], { w: 110, gap: 50, maxH: 220, hi: 2 }) +
    badge(720, 150, 70, "lock", "hero"),

  "mes-essencial": () => {
    const items = ["house", "utensils", "bus", "zap"];
    let out = "";
    items.forEach((it, i) => {
      const x = 70 + i * 150;
      out += badge(x, 140, 44, it, "normal");
      if (i < items.length - 1) out += plus(x + 75, 140);
    });
    out += label(670, 152, "=", { size: 48, color: C.soft, weight: 400 });
    out += badge(770, 140, 60, "calendar", "hero");
    out += label(770, 250, "Um mês", { weight: 600, color: C.bright }) + sub(770, 282, "essencial");
    out += sub(295, 250, "o que não podes deixar de pagar");
    return out;
  },

  escudo: () => {
    let out = `<path d="M290,40 A200,200 0 0 1 290,280" fill="none" stroke="${C.brand}" stroke-width="5" stroke-dasharray="2 12" stroke-linecap="round"/>`;
    out += badge(200, 160, 80, "shield", "hero");
    [[480, 70], [530, 160], [480, 250]].forEach(([x, y]) => {
      out += arrow(x - 56, y + (160 - y) * 0.15, 350, 160 + (y - 160) * 0.55, { color: C.muted }) + badge(x, y, 38, "circle-alert", "dim");
    });
    out += label(532, 79, "Doença", { anchor: "start", size: 25, color: C.soft }) + label(582, 169, "Perder o emprego", { anchor: "start", size: 25, color: C.soft }) + label(532, 259, "Reparação em casa", { anchor: "start", size: 25, color: C.soft });
    return out;
  },

  meta: () => {
    const x = 120;
    const w = 520;
    return (
      badge(740, 150, 72, "target", "hero") +
      `<rect x="${x}" y="134" width="${w}" height="34" rx="17" fill="${C.card}" stroke="${C.line}" stroke-width="2"/>` +
      `<rect x="${x}" y="134" width="${w * 0.42}" height="34" rx="17" fill="${C.brand}"/>` +
      [0.25, 0.5, 0.75].map((f) => `<line x1="${x + w * f}" y1="120" x2="${x + w * f}" y2="182" stroke="${C.muted}" stroke-width="2"/>`).join("") +
      label(x, 104, "Hoje", { anchor: "start", weight: 600 }) +
      label(x + w, 104, "A tua reserva", { anchor: "end", weight: 600 }) +
      sub(x, 222, "um pouco por mês", { anchor: "start" })
    );
  },

  deposito: () =>
    steps([
      { icon: "landmark", label: "O banco", sub: "guarda" },
      { icon: "clock", label: "O prazo", sub: "sem mexer" },
      { icon: "coins", label: "Os juros", sub: "no fim" },
    ], { hi: 2 }),

  titulos: () =>
    steps([
      { icon: "scroll-text", label: "O título", sub: "do Estado" },
      { icon: "calendar", label: "O prazo", sub: "até vencer" },
      { icon: "trending-up", label: "O rendimento", sub: "e o capital" },
    ], { hi: 2 }),

  kixikila: () => {
    const cx = 432;
    const cy = 160;
    let out = `<ellipse cx="${cx}" cy="${cy}" rx="250" ry="118" fill="none" stroke="${C.brand}" stroke-width="3" stroke-dasharray="2 12" stroke-linecap="round"/>`;
    for (let i = 0; i < 6; i++) {
      const ang = (360 * i) / 6 - 90;
      const x = cx + 250 * Math.cos((ang * Math.PI) / 180);
      const y = cy + 118 * Math.sin((ang * Math.PI) / 180);
      out += badge(x, y, 34, "user", i === 0 ? "hero" : "normal");
    }
    out += badge(cx, cy, 58, "coins", "normal");
    return out;
  },

  crescer: () =>
    curve(60, 276, 760, 70) +
    [140, 300, 460, 620].map((x) => `<line x1="${x}" y1="276" x2="${x}" y2="290" stroke="${C.muted}" stroke-width="2"/>`).join("") +
    badge(760, 70, 46, "sprout", "hero") +
    sub(60, 312, "o que guardas", { anchor: "start" }) +
    sub(800, 312, "a render com o tempo", { anchor: "end" }),

  "mapa-novo": () =>
    donut(220, 150, 96, [0.4, 0.24, 0.16, 0.12, 0.08], { width: 40 }) +
    ic("wallet", 220, 150, 46, C.soft, 3.2) +
    label(220, 300, "Dia 1", { weight: 600 }) +
    arrow(360, 150, 500, 150) +
    donut(640, 150, 96, [0.16, 0.34, 0.2, 0.14, 0.1, 0.06], { hi: 0, width: 40 }) +
    ic("piggy-bank", 640, 150, 46, C.bright, 3.2) +
    label(640, 300, "Dia 30", { weight: 600, color: C.bright }),
  // ---------- Livro 1M em Uma Semana ----------

  semana: () => {
    const gap = W / 7;
    const xs = Array.from({ length: 7 }, (_, i) => gap * (i + 0.5));
    const groups = [
      { from: 0, to: 1, name: "Montar" },
      { from: 2, to: 4, name: "Preparar" },
      { from: 5, to: 6, name: "Vender", hi: true },
    ];
    let out = `<line x1="${xs[0]}" y1="118" x2="${xs[6]}" y2="118" stroke="${C.muted}" stroke-width="3" stroke-dasharray="2 10" stroke-linecap="round"/>`;
    groups.forEach((g) => {
      for (let i = g.from; i <= g.to; i++) {
        out += `<circle cx="${xs[i]}" cy="118" r="42" fill="${g.hi ? "url(#il-hero)" : C.card}" stroke="${g.hi ? C.brand : "rgba(32,230,126,0.45)"}" stroke-width="${g.hi ? 3 : 2}"/>`;
        out += label(xs[i], 129, String(i + 1), { size: 32, weight: 600, color: g.hi ? C.bright : C.ink });
      }
      const x1 = xs[g.from] - 40;
      const x2 = xs[g.to] + 40;
      out += `<path d="M${x1},190 V202 H${x2} V190" fill="none" stroke="${g.hi ? C.brand : C.muted}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
      out += label((x1 + x2) / 2, 252, g.name, { weight: 600, color: g.hi ? C.bright : C.ink });
    });
    return out;
  },

  "quatro-fatores": () =>
    tiles([
      { icon: "package", label: "A oferta" },
      { icon: "tag", label: "O preço" },
      { icon: "users", label: "Quem ouve" },
      { icon: "rocket", label: "O que fazes", hi: true },
    ]),

  "cem-ou-dez": () => {
    let out = "";
    for (let i = 0; i < 100; i++) {
      const x = 113 + (i % 10) * 20;
      const y = 34 + Math.floor(i / 10) * 20;
      out += `<circle cx="${x}" cy="${y}" r="6" fill="${C.dark}"/>`;
    }
    out += label(203, 268, "Preço baixo", { weight: 600 }) + sub(203, 300, "muitas vendas");
    out += label(432, 136, "ou", { size: 34, color: C.soft, weight: 400 });
    for (let i = 0; i < 10; i++) {
      const x = 572 + (i % 5) * 46;
      const y = 97 + Math.floor(i / 5) * 54;
      out += `<circle cx="${x}" cy="${y}" r="18" fill="${C.brand}"/>`;
    }
    out += label(664, 268, "Preço alto", { weight: 600, color: C.bright }) + sub(664, 300, "poucas vendas");
    return out;
  },

  "resultado-1m": () =>
    tiles(
      [
        { icon: "package", label: "Uma oferta", sub: "pronta a vender" },
        { icon: "contact", label: "Uma lista", sub: "de contactos" },
        { icon: "message-circle", label: "Conversas", sub: "e primeiras vendas", hi: true },
      ],
      { mark: "check" },
    ),

  "publico-dor": () =>
    steps([
      { icon: "users", label: "Quem", sub: "o teu público" },
      { icon: "circle-alert", label: "O problema", sub: "urgente" },
      { icon: "lightbulb", label: "A solução", sub: "que sabes dar" },
    ], { hi: 2 }),

  caminhos: () => orbit("lightbulb", ["briefcase", "package", "layout-template", "presentation", "building-2"], { dist: 290, ry: 0.42 }),

  "produto-minimo": () =>
    tiles([
      { icon: "file-text", label: "Um guia", sub: "curto" },
      { icon: "layout-template", label: "Modelos", sub: "prontos a usar" },
      { icon: "video", label: "Uma aula", sub: "gravada" },
    ]),

  pacote: () => {
    const items = [
      { icon: "package", name: "O produto" },
      { icon: "gift", name: "Os bónus" },
      { icon: "timer", name: "Um prazo" },
    ];
    let out = "";
    items.forEach((it, i) => {
      const x = 100 + i * 190;
      out += badge(x, 130, 46, it.icon, "normal") + label(x, 234, it.name, { weight: 600, size: 26 });
      if (i < items.length - 1) out += plus(x + 95, 130);
    });
    out += label(600, 142, "=", { size: 48, color: C.soft, weight: 400 });
    out += badge(740, 130, 62, "gem", "hero") + label(740, 248, "A oferta", { weight: 600, color: C.bright });
    return out;
  },

  niveis: () =>
    bars(110, 262, [{ h: 0.3, label: "Entrada" }, { h: 0.55, label: "Completo" }, { h: 0.88, label: "Premium" }], { w: 110, gap: 50, maxH: 220, hi: 2 }) +
    badge(720, 150, 70, "gem", "hero"),

  "lista-contactos": () => {
    const rows = [
      { icon: "user", tone: C.brand },
      { icon: "user", tone: C.brand },
      { icon: "building-2", tone: C.dark },
      { icon: "handshake", tone: C.muted },
    ];
    let out = card(120, 18, 520, 284);
    rows.forEach((r, i) => {
      const y = 76 + i * 64;
      out += `<circle cx="178" cy="${y}" r="24" fill="${C.panel}" stroke="${C.line}" stroke-width="2"/>` + ic(r.icon, 178, y, 26, C.brand, 2.6);
      out += skel(222, y - 8, 160 + ((i * 53) % 90), C.muted) + skel(222, y + 14, 90, "#1d3d31", 10);
      out += `<circle cx="590" cy="${y}" r="13" fill="${r.tone}"/>`;
    });
    out += badge(700, 220, 62, "contact", "hero");
    return out;
  },

  temperatura: () =>
    tiles([
      { icon: "flame", label: "Quente", sub: "já te conhece", hi: true },
      { icon: "sun", label: "Morno", sub: "conhece de vista" },
      { icon: "snowflake", label: "Frio", sub: "ainda não te conhece" },
    ]),

  criativos: () => {
    const phones = [
      { x: 200, icon: "image", name: "A capa" },
      { x: 432, icon: "play", name: "Vídeo curto", hi: true },
      { x: 664, icon: "message-circle", name: "Estado" },
    ];
    return phones
      .map((p) => {
        const x = p.x - 72;
        return (
          card(x, 14, 144, 232, { r: 24, stroke: p.hi ? C.brand : C.line }) +
          `<rect x="${p.x - 22}" y="28" width="44" height="8" rx="4" fill="${C.muted}"/>` +
          `<rect x="${x + 16}" y="52" width="112" height="100" rx="14" fill="${p.hi ? "url(#il-hero)" : C.panel}"/>` +
          ic(p.icon, p.x, 102, 44, p.hi ? C.bright : C.brand, 3.2) +
          skel(x + 16, 182, 96, C.muted, 11) +
          skel(x + 16, 208, 64, "#1d3d31", 10) +
          label(p.x, 296, p.name, { weight: 600, size: 26, color: p.hi ? C.bright : C.ink })
        );
      })
      .join("");
  },

  pagamento: () =>
    steps([
      { icon: "message-circle", label: "A conversa" },
      { icon: "credit-card", label: "O pagamento", sub: "em Kz" },
      { icon: "package-check", label: "A entrega", sub: "no mesmo dia" },
    ], { hi: 2 }),

  entrega: () =>
    steps([
      { icon: "badge-check", label: "Confirmado" },
      { icon: "message-square-text", label: "Boas-vindas" },
      { icon: "send", label: "O acesso" },
      { icon: "users", label: "O apoio" },
    ], { hi: 2 }),

  conversas: () => orbit("message-circle", ["user", "users", "building-2", "handshake", "user"], { leaks: true, dist: 290, ry: 0.42 }),

  "follow-up": () => {
    const names = ["Interesse", "Dúvida", "Prova", "Prazo", "Último aviso"];
    const gap = W / names.length;
    let out = "";
    names.forEach((n, i) => {
      const x = gap * (i + 0.5);
      const y = 190 - i * 22;
      if (i < names.length - 1) out += arrow(x + 48, y - 4, x + gap - 48, y - 18);
      out += badge(x, y, 38, "message-circle", i === names.length - 1 ? "hero" : "normal");
      out += sub(x, y + 78, n, { size: 24, color: i === names.length - 1 ? C.bright : C.soft });
    });
    return out;
  },

  prazo: () => {
    let out = `<line x1="80" y1="170" x2="700" y2="170" stroke="${C.muted}" stroke-width="3" stroke-dasharray="2 10" stroke-linecap="round"/>`;
    for (let i = 0; i < 6; i++) {
      const x = 80 + i * 104;
      out += `<circle cx="${x}" cy="170" r="16" fill="${C.card}" stroke="rgba(32,230,126,0.45)" stroke-width="2"/>`;
    }
    out += sub(80, 230, "Dia 1") + sub(600, 230, "Dia 6");
    out += badge(770, 150, 64, "alarm-clock", "hero");
    out += label(770, 270, "Último dia", { weight: 600, color: C.bright });
    return out;
  },

  funil: () => {
    const rows = [
      { w: 700, name: "Conversas", icon: "message-circle" },
      { w: 520, name: "Links enviados", icon: "send" },
      { w: 340, name: "Vendas", icon: "circle-dollar-sign", hi: true },
    ];
    return rows
      .map((r, i) => {
        const y = 30 + i * 94;
        const x = (W - r.w) / 2;
        return (
          `<rect x="${x}" y="${y}" width="${r.w}" height="72" rx="36" fill="${r.hi ? C.brand : C.card}" stroke="${r.hi ? C.brand : C.line}" stroke-width="2"/>` +
          ic(r.icon, x + 48, y + 36, 30, r.hi ? C.bg : C.brand, 3) +
          label(W / 2 + 12, y + 46, r.name, { size: 27, weight: 600, color: r.hi ? C.bg : C.ink })
        );
      })
      .join("");
  },

  "nome-limpo": () => orbit("shield-check", ["receipt", "lock", "badge-check", "handshake", "file-text"], { dist: 290, ry: 0.42 }),
};

export const ILUSTRACOES = Object.keys(SCENES);

/** SVG da ilustração `id` (lança erro se não existir). */
export function ilustracao(id) {
  const scene = SCENES[id];
  if (!scene) throw new Error(`Ilustração desconhecida: ${id}`);
  const defs =
    `<defs>` +
    `<radialGradient id="il-glow"><stop offset="0" stop-color="${C.brand}" stop-opacity="0.28"/><stop offset="1" stop-color="${C.brand}" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="il-hero" cx="0.35" cy="0.3"><stop offset="0" stop-color="#1d5a3f"/><stop offset="1" stop-color="#0d281d"/></radialGradient>` +
    `<linearGradient id="il-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.brand}" stop-opacity="0.22"/><stop offset="1" stop-color="${C.brand}" stop-opacity="0"/></linearGradient>` +
    `</defs>`;
  return (
    `<figure class="ilustracao" data-ilustracao="${id}">` +
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-hidden="true">${defs}${scene()}</svg>` +
    `</figure>`
  );
}
