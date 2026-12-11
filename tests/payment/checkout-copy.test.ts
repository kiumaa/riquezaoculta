import { describe, expect, it, vi } from "vitest";
import { bumpDeliverableId, checkoutCopy, mainDeliverableId } from "@/lib/catalog";

vi.mock("@/lib/db", () => ({ db: null }));

async function produtoDefaults() {
  const { FUNNEL_CONTENT_DEFAULTS } = await import("@/lib/storage");
  return FUNNEL_CONTENT_DEFAULTS.produto;
}

describe("checkoutCopy", () => {
  it("v2: Riqueza Oculta é o principal, 1M é o bump, capas trocadas", async () => {
    const copy = checkoutCopy("v2", await produtoDefaults());
    expect(copy.mainName).toBe("Riqueza Oculta: o método");
    expect(copy.mainCover).toBe("riqueza");
    expect(copy.bumpCover).toBe("guia1m");
    expect(copy.bumpTitle).toBe("+999 Kz · 1M em Uma Semana");
    expect(copy.bumpSubtitle).toBe("Acelera: lança uma renda extra em 7 dias.");
    expect(copy.benefit1).toBe("Acesso imediato ao método Riqueza Oculta");
  });

  it("v2 com campos vazios ou em falta usa os textos v2 por omissão, nunca os do 1M como principal", () => {
    const copy = checkoutCopy("v2", { main_name: "  ", bump_title: "" });
    expect(copy.mainName).toBe("Riqueza Oculta: o método");
    expect(copy.bumpTitle).toContain("1M em Uma Semana");
    expect(copy.bumpSubtitle).toBeTruthy();
    expect(copy.benefit1).toContain("Riqueza Oculta");
  });

  it("v2 respeita textos editados no admin para produto", () => {
    const copy = checkoutCopy("v2", { main_name: "Outro nome", bump_title: "T", bump_subtitle: "S", benefit_1: "B" });
    expect(copy).toMatchObject({ mainName: "Outro nome", bumpTitle: "T", bumpSubtitle: "S", benefit1: "B" });
  });

  it("v1: mantém os textos de hoje (1M principal, Riqueza Oculta bump)", () => {
    const copy = checkoutCopy("v1", {});
    expect(copy.mainName).toBe("Guia 1M em Uma Semana");
    expect(copy.mainCover).toBe("guia1m");
    expect(copy.bumpCover).toBe("riqueza");
    expect(copy.bumpTitle).toContain("Riqueza Oculta");
  });
});

describe("ids dos entregáveis por catálogo", () => {
  it("v2: principal riqueza, bump guia1m", () => {
    expect(mainDeliverableId("v2")).toBe("riqueza");
    expect(bumpDeliverableId("v2")).toBe("guia1m");
  });
  it("v1: principal guia1m, bump riqueza", () => {
    expect(mainDeliverableId("v1")).toBe("guia1m");
    expect(bumpDeliverableId("v1")).toBe("riqueza");
  });
});
