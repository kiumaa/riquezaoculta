import { describe, expect, it } from "vitest";
import { normalizePartName, promiseWithoutName } from "@/lib/offer-copy";

describe("promiseWithoutName", () => {
  it("tira o nome do produto do início e põe maiúscula", () => {
    expect(promiseWithoutName("Riqueza Oculta: o método definitivo para parar")).toBe("O método definitivo para parar");
  });
  it("deixa intacto um texto sem o nome", () => {
    expect(promiseWithoutName("Para quem ganha todos os meses.")).toBe("Para quem ganha todos os meses.");
  });
});

describe("normalizePartName", () => {
  it("troca o travessão por dois pontos e o nome antigo da Parte 1", () => {
    expect(normalizePartName("Parte 1 — Descobrir para onde o dinheiro foge")).toBe("Parte 1: Ver para onde o dinheiro foge");
    expect(normalizePartName("Parte 2 — Prender o dinheiro")).toBe("Parte 2: Prender o dinheiro");
  });
  it("não mexe noutros textos", () => {
    expect(normalizePartName("Acesso imediato depois do pagamento")).toBe("Acesso imediato depois do pagamento");
  });
});
