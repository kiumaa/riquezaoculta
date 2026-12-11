import { describe, expect, it } from "vitest";
import { computeCharge } from "@/lib/payment/pricing";

const settings = { pricePromo: 2499, priceQuiz: 1000, priceOrderBump: 999 };

describe("computeCharge", () => {
  it("ebook sem bump", () => {
    expect(computeCharge({ product: "ebook", orderBump: false, settings })).toEqual({
      amount: 2499,
      description: "Guia 1M Em Uma Semana",
    });
  });

  it("ebook com bump soma o preço do bump e acrescenta o guia", () => {
    const r = computeCharge({ product: "ebook", orderBump: true, settings });
    expect(r.amount).toBe(3498);
    expect(r.description.endsWith(" + Guia Riqueza Oculta")).toBe(true);
  });

  it("quiz", () => {
    expect(computeCharge({ product: "quiz", orderBump: false, settings })).toEqual({
      amount: 1000,
      description: "Análise Completa do Quiz - 1M Em Uma Semana",
    });
  });

  it("ebook_upsell", () => {
    expect(computeCharge({ product: "ebook_upsell", orderBump: false, settings })).toEqual({
      amount: 2499,
      description: "Guia 1M Em Uma Semana (Upsell Especial)",
    });
  });
});
