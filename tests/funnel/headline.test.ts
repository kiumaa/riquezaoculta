import { describe, expect, it } from "vitest";
import { headlineWords, splitHeadline } from "@/lib/headline";

describe("splitHeadline", () => {
  it("texto por defeito: destaca a frase depois das reticências", () => {
    expect(splitHeadline("Ganhas dinheiro todos os meses… e no fim não sobra nada?")).toEqual([
      { text: "Ganhas dinheiro todos os meses… ", highlight: false },
      { text: "e no fim não sobra nada?", highlight: true }
    ]);
  });

  it("asteriscos mandam: destaca só o que está entre eles e tira os asteriscos", () => {
    expect(splitHeadline("Ganhas *todos os meses* e não sobra nada")).toEqual([
      { text: "Ganhas ", highlight: false },
      { text: "todos os meses", highlight: true },
      { text: " e não sobra nada", highlight: false }
    ]);
  });

  it("sem separador nem asteriscos: nada destacado", () => {
    expect(splitHeadline("Descobre para onde vai o teu dinheiro")).toEqual([
      { text: "Descobre para onde vai o teu dinheiro", highlight: false }
    ]);
  });

  it("separador no fim não deixa destaque vazio", () => {
    expect(splitHeadline("Ganhas bem…")).toEqual([{ text: "Ganhas bem…", highlight: false }]);
  });

  it("o texto junto é sempre o original, sem asteriscos", () => {
    for (const t of ["A, b, c", "Um — dois", "x *y* z *w*"]) {
      expect(splitHeadline(t).map(p => p.text).join("")).toBe(t.replace(/\*/g, ""));
    }
  });
});

describe("headlineWords", () => {
  it("divide em palavras, marca o destaque e guarda os espaços", () => {
    const w = headlineWords("Ganhas dinheiro… e no fim?");
    expect(w.map(x => x.word)).toEqual(["Ganhas", "dinheiro…", "e", "no", "fim?"]);
    expect(w.map(x => x.highlight)).toEqual([false, false, true, true, true]);
    expect(w.map(x => x.space)).toEqual([true, true, true, true, false]);
  });

  it("asterisco colado à palavra seguinte não ganha espaço falso", () => {
    const w = headlineWords("Sobra *nada*?");
    expect(w.map(x => [x.word, x.highlight, x.space])).toEqual([
      ["Sobra", false, true],
      ["nada", true, false],
      ["?", false, false]
    ]);
  });

  it("reconstrói o texto original sem asteriscos", () => {
    const t = "Ganhas dinheiro todos os meses… e no fim não sobra nada?";
    expect(headlineWords(t).map(x => x.word + (x.space ? " " : "")).join("")).toBe(t);
  });
});
