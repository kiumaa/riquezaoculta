import { describe, expect, it } from "vitest";
import { computeCharge } from "@/lib/payment/pricing";

const settings = { pricePromo: 2499, priceQuiz: 1000, priceOrderBump: 999, priceVipBump: 999 };

describe("computeCharge — v1", () => {
  it("ebook sem bump", () => {
    expect(computeCharge({ product: "ebook", orderBump: false, settings, catalog: "v1" })).toEqual({
      amount: 2499,
      description: "Guia 1M Em Uma Semana",
    });
  });

  it("ebook com bump soma o preço do bump e acrescenta o guia", () => {
    const r = computeCharge({ product: "ebook", orderBump: true, settings, catalog: "v1" });
    expect(r.amount).toBe(3498);
    expect(r.description.endsWith(" + Guia Riqueza Oculta")).toBe(true);
  });

  it("quiz", () => {
    expect(computeCharge({ product: "quiz", orderBump: false, settings, catalog: "v1" })).toEqual({
      amount: 1000,
      description: "Análise Completa do Quiz - 1M Em Uma Semana",
    });
  });

  it("ebook_upsell", () => {
    expect(computeCharge({ product: "ebook_upsell", orderBump: false, settings, catalog: "v1" })).toEqual({
      amount: 2499,
      description: "Guia 1M Em Uma Semana (Upsell Especial)",
    });
  });
});

describe("computeCharge — v2", () => {
  it("é o catálogo por defeito", () => {
    expect(computeCharge({ product: "ebook", orderBump: false, settings })).toEqual({
      amount: 2499,
      description: "Riqueza Oculta: O Método",
    });
  });

  it("ebook com bump", () => {
    expect(computeCharge({ product: "ebook", orderBump: true, settings, catalog: "v2" })).toEqual({
      amount: 3498,
      description: "Riqueza Oculta: O Método + 1M em Uma Semana",
    });
  });

  it("grupo VIP soma o preço do bump VIP e entra na descrição", () => {
    expect(computeCharge({ product: "ebook", orderBump: false, vipBump: true, settings, catalog: "v2" })).toEqual({
      amount: 3498,
      description: "Riqueza Oculta: O Método + Grupo VIP",
    });
  });

  it("os dois bumps somam-se", () => {
    expect(computeCharge({ product: "ebook", orderBump: true, vipBump: true, settings, catalog: "v2" })).toEqual({
      amount: 4497,
      description: "Riqueza Oculta: O Método + 1M em Uma Semana + Grupo VIP",
    });
  });

  it("o preço do VIP vem das settings", () => {
    expect(computeCharge({ product: "ebook", orderBump: false, vipBump: true, settings: { ...settings, priceVipBump: 1500 } }).amount).toBe(3999);
  });

  it("quiz e catálogo v1 ignoram o grupo VIP", () => {
    expect(computeCharge({ product: "quiz", orderBump: false, vipBump: true, settings, catalog: "v2" }).amount).toBe(1000);
    expect(computeCharge({ product: "ebook", orderBump: false, vipBump: true, settings, catalog: "v1" }).amount).toBe(2499);
  });

  it("ebook_upsell usa o nome principal", () => {
    expect(computeCharge({ product: "ebook_upsell", orderBump: false, settings, catalog: "v2" })).toEqual({
      amount: 2499,
      description: "Riqueza Oculta: O Método",
    });
  });

  it("quiz mantém o texto de hoje", () => {
    expect(computeCharge({ product: "quiz", orderBump: false, settings, catalog: "v2" })).toEqual({
      amount: 1000,
      description: "Análise Completa do Quiz - 1M Em Uma Semana",
    });
  });
});
