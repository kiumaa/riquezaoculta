import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FUGAS } from "@/lib/diagnostico/fugas";
import { amostrasPara, custoPara, METODO_PARTES, METODO_PERGUNTAS, todasAsAmostras } from "@/lib/metodo-amostras";
import { stripEmoji } from "@/lib/no-emoji";

describe("amostrasPara", () => {
  it.each(FUGAS.map(f => f.id))("%s: seis amostras, a primeira é o custo escondido da própria fuga", id => {
    const a = amostrasPara(id);
    expect(a).toHaveLength(6);
    expect(a[0].id).toBe(`livro-custo-${id}`);
    expect(a[1].id).toBe(`livro-regra-${id}`);
    expect(a[1].cortada).toBe(true);
    expect(new Set(a.map(x => x.id)).size).toBe(6);
  });

  it("o Adiador leva a ficha do plano de 15 minutos; as outras fugas a ficha das regras", () => {
    expect(amostrasPara("adiador").map(a => a.id)).toContain("ficha-plano-15");
    expect(amostrasPara("generoso").map(a => a.id)).toContain("ficha-regras");
  });

  it("fuga desconhecida cai no Invisível em vez de deixar a secção vazia", () => {
    expect(amostrasPara("nao-existe")[0].id).toBe("livro-custo-invisivel");
  });

  it.each(FUGAS.map(f => f.id))("%s: tem o custo do exemplo do livro, em Kz", id => {
    const c = custoPara(id);
    expect(c.frase).toMatch(/^No exemplo do manual/);
    expect(c.destaque).toMatch(/^Num ano: .*Kz/);
  });

  it("todos os ficheiros existem em public/ e são leves", () => {
    for (const id of todasAsAmostras()) {
      const file = join(process.cwd(), "public/images/metodo", `${id}.webp`);
      expect(existsSync(file), file).toBe(true);
      expect(statSync(file).size).toBeLessThan(120 * 1024);
    }
  });

  it("legendas, textos alternativos e perguntas sem emojis", () => {
    const textos = [
      ...FUGAS.flatMap(f => amostrasPara(f.id).flatMap(a => [a.legenda, a.alt])),
      ...FUGAS.flatMap(f => [custoPara(f.id).frase, custoPara(f.id).destaque]),
      ...METODO_PARTES.map(p => p.texto),
      ...METODO_PERGUNTAS.flatMap(q => [q.pergunta, q.resposta])
    ];
    for (const t of textos) expect(stripEmoji(t), t).toBe(t);
  });
});
