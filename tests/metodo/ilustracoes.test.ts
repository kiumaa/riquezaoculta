import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ILUSTRACOES, ilustracao } from "../../scripts/metodo/ilustracoes.mjs";
import { LIVROS } from "../../scripts/metodo/livros.mjs";
import { renderBlocks, renderPage } from "../../scripts/metodo/markdown.mjs";

describe("ilustracao", () => {
  it("devolve um SVG dentro de uma figura, para cada cena", () => {
    for (const id of ILUSTRACOES) {
      const html = ilustracao(id);
      expect(html).toContain(`data-ilustracao="${id}"`);
      expect(html).toMatch(/<svg [^>]*viewBox="0 0 864 320"/);
    }
  });

  it("recusa uma cena desconhecida", () => {
    expect(() => ilustracao("nao-existe")).toThrow(/desconhecida/);
  });
});

describe(":::ilustracao no Markdown", () => {
  it("vira a figura no meio do texto", () => {
    const html = renderBlocks("Antes.\n\n:::ilustracao mapa\n:::\n\nDepois.");
    expect(html.indexOf("Antes")).toBeLessThan(html.indexOf('data-ilustracao="mapa"'));
    expect(html.indexOf('data-ilustracao="mapa"')).toBeLessThan(html.indexOf("Depois"));
  });

  it("numa página de dia fica entre o título e os passos", () => {
    const md = "## Dia 8: Paga-te primeiro\n\n:::ilustracao pagar-primeiro\n:::\n\n**Tarefa:** Faz.\n\n**Porquê:** Porque sim.";
    const { html } = renderPage(md, 5);
    const fig = html.indexOf('data-ilustracao="pagar-primeiro"');
    expect(html.indexOf("page__title")).toBeLessThan(fig);
    expect(fig).toBeLessThan(html.indexOf('class="steps"'));
  });

  for (const livro of Object.values(LIVROS)) {
    it(`todas as cenas usadas no livro ${livro.id} existem`, () => {
      const used = livro.ficheiros.flatMap((f) =>
        [...readFileSync(`${livro.pasta}/${f}`, "utf8").matchAll(/^:::ilustracao\s+(\S+)/gm)].map((m) => m[1]),
      );
      expect(used.length).toBeGreaterThan(0);
      for (const id of used) expect(ILUSTRACOES).toContain(id);
    });
  }
});
