import { describe, expect, it } from "vitest";
import { FUGAS } from "@/lib/diagnostico/fugas";
import {
  FUGA_ICONS,
  FUGA_NAMES,
  pageType,
  renderBlocks,
  splitPages,
  stripConfirmMarkers,
} from "../../scripts/metodo/markdown.mjs";

describe("splitPages", () => {
  it("parte nas linhas ===", () => {
    expect(splitPages("a\n===\nb")).toEqual(["a", "b"]);
  });

  it("ignora páginas vazias e espaços à volta", () => {
    expect(splitPages("a\n\n===\n\n===\n  b  \n")).toEqual(["a", "b"]);
  });
});

describe("stripConfirmMarkers", () => {
  it("retira a marca e o espaço duplo", () => {
    expect(stripConfirmMarkers("Taxa [CONFIRMAR: x — fonte: y] fixa.")).toBe("Taxa fixa.");
  });

  it("retira marcas no fim da frase e com URLs", () => {
    const md = "Mínimo. [CONFIRMAR: de 10.000 Kz — fonte: https://a.ao/b.pdf e https://c.ao/d]\nOutra linha.";
    expect(stripConfirmMarkers(md)).toBe("Mínimo.\nOutra linha.");
  });

  it("não deixa nenhuma marca no conteúdo real do livro", async () => {
    const { readFile } = await import("node:fs/promises");
    const md = await readFile("content/metodo/03-multiplicar.md", "utf8");
    expect(md).toContain("[CONFIRMAR");
    expect(stripConfirmMarkers(md)).not.toContain("CONFIRMAR");
  });
});

describe("renderBlocks", () => {
  it("transforma :::exemplo num cartão com o rótulo Exemplo", () => {
    const html = renderBlocks(":::exemplo\nA Joana\n:::");
    expect(html).toContain('class="card card--exemplo"');
    expect(html).toContain("Exemplo");
    expect(html).toContain("A Joana");
  });

  it("transforma :::fuga <id> num cartão com o nome da fuga", () => {
    const html = renderBlocks(":::fuga impulsivo\nx\n:::");
    expect(html).toContain('data-fuga="impulsivo"');
    expect(html).toContain("O Impulsivo");
    expect(html).toContain("<svg");
  });

  it("transforma :::mensagem num cartão com o rótulo e o balão", () => {
    const html = renderBlocks(':::mensagem\n**Para quem já te conhece**\n\n"Olá, Ana!"\n:::');
    expect(html).toContain('class="card card--mensagem"');
    expect(html).toContain('<div class="card__label">Para quem já te conhece</div>');
    expect(html).toContain("Olá, Ana!");
  });

  it("recusa uma :::mensagem sem rótulo", () => {
    expect(() => renderBlocks(":::mensagem\nSó texto\n:::")).toThrow(/Situação/);
  });

  it("transforma :::nota num cartão de nota", () => {
    expect(renderBlocks(":::nota\nAtenção\n:::")).toContain('class="card card--nota"');
  });

  it("recusa uma fuga desconhecida", () => {
    expect(() => renderBlocks(":::fuga outra\nx\n:::")).toThrow();
  });

  it("transforma as linhas → Ficha em chips", () => {
    const html = renderBlocks("Texto\n\n→ Ficha 3: Mapa do salário");
    expect(html).toContain('class="ficha-chip"');
    expect(html).toContain("Ficha 3");
    expect(html).toContain("Mapa do salário");
    expect(html).not.toContain("→");
  });

  it("desenha as caixas de verificação sem inputs", () => {
    const html = renderBlocks("- [ ] Uma frase");
    expect(html).toContain('class="box"');
    expect(html).not.toContain("<input");
  });
});

describe("livros", () => {
  it("cada livro tem os ficheiros, uma capa e não deixa marcas [CONFIRMAR] no texto", async () => {
    const { readFile } = await import("node:fs/promises");
    const { LIVROS } = await import("../../scripts/metodo/livros.mjs");
    for (const livro of Object.values(LIVROS)) {
      const texts = await Promise.all(livro.ficheiros.map((f) => readFile(`${livro.pasta}/${f}`, "utf8")));
      const pages = texts.flatMap((t) => splitPages(stripConfirmMarkers(t)));
      expect(pageType(pages[0], 0)).toBe("capa");
      expect(pages.join("\n")).not.toContain("CONFIRMAR");
    }
  });

  it("o 1M segue o plano de 7 dias, por ordem", async () => {
    const { readFile } = await import("node:fs/promises");
    const { LIVROS } = await import("../../scripts/metodo/livros.mjs");
    const livro = LIVROS["1m"];
    expect(livro.saida).toBe("data/guia-1m-em-uma-semana.pdf");
    const md = (await Promise.all(livro.ficheiros.map((f) => readFile(`${livro.pasta}/${f}`, "utf8")))).join("\n");
    const dias = [...md.matchAll(/^## Dia (\d+):/gm)].map((m) => Number(m[1]));
    expect(dias).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});

describe("pageType", () => {
  it("reconhece os tipos de página", () => {
    expect(pageType("# Riqueza Oculta: O Método", 0)).toBe("capa");
    expect(pageType("# Parte 1: Ver\n\nDias 1 a 7", 5)).toBe("parte");
    expect(pageType("## Dia 3: As ajudas\n\n**Tarefa:** x", 9)).toBe("dia");
    expect(pageType("### O Generoso\n\n:::fuga generoso\nx\n:::", 20)).toBe("fuga");
    expect(pageType("### Como usar este livro\n\nTexto", 1)).toBe("texto");
  });
});

describe("mapa de fugas", () => {
  it("bate com FUGAS de lib/diagnostico/fugas.ts", () => {
    expect(Object.keys(FUGA_NAMES).sort()).toEqual(FUGAS.map((f) => f.id).sort());
    for (const f of FUGAS) {
      expect(FUGA_NAMES[f.id]).toBe(f.nome);
      expect(FUGA_ICONS[f.id]).toBe(f.icone);
    }
  });
});
