import { describe, expect, it, vi } from "vitest";
import { bumpDeliverableId, checkoutCopy, mainDeliverableId, paidCheckoutView } from "@/lib/catalog";

vi.mock("@/lib/db", () => ({ db: null }));

async function produtoDefaults() {
  const { FUNNEL_CONTENT_DEFAULTS } = await import("@/lib/storage");
  return FUNNEL_CONTENT_DEFAULTS.produto;
}

describe("checkoutCopy", () => {
  it("v2: Riqueza Oculta é o principal, 1M é o bump, capas trocadas", async () => {
    const copy = checkoutCopy("v2", await produtoDefaults());
    expect(copy.mainName).toBe("Riqueza Oculta: O Método");
    expect(copy.mainCover).toBe("riqueza");
    expect(copy.bumpCover).toBe("guia1m");
    expect(copy.bumpTitle).toBe("Junta o 1M em Uma Semana");
    expect(copy.bumpSubtitle).toBe("Acelera: lança uma renda extra em 7 dias.");
    expect(copy.benefit1).toBe("Acesso imediato ao método Riqueza Oculta");
  });

  it("v2 com campos vazios ou em falta usa os textos v2 por omissão, nunca os do 1M como principal", () => {
    const copy = checkoutCopy("v2", { main_name: "  ", bump_title: "" });
    expect(copy.mainName).toBe("Riqueza Oculta: O Método");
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

describe("paidCheckoutView (ecrã de sucesso do checkout)", () => {
  const v2Items = [
    { id: "riqueza", title: "Riqueza Oculta: O Método" },
    { id: "guia1m", title: "Bónus: 1M em Uma Semana" }
  ];

  it("sem resposta do verify (DB em baixo, sem ref) → texto neutro, sem capa e sem bump", () => {
    for (const r of [null, undefined, {}, { paid: false, items: [], catalog: null }, { paid: true, items: v2Items }]) {
      const v = paidCheckoutView(r);
      expect(v.heading).toBe("Bem-vindo!");
      expect(v.mainLabel).toBe("Descarregar o teu guia");
      expect(v.mainCover).toBeNull();
      expect(v.bump).toBeNull();
    }
  });

  it("compra v1 antiga → nomes e capa do 1M, nunca do Riqueza Oculta como principal", () => {
    const v = paidCheckoutView({ paid: true, catalog: "v1", items: [{ id: "guia1m", title: "Guia 1M em Uma Semana" }] });
    expect(v.heading).toBe("Bem-vindo ao Guia 1M em Uma Semana!");
    expect(v.mainLabel).toBe("Descarregar Guia 1M em Uma Semana");
    expect(v.mainCover).toBe("guia1m");
    expect(v.bump).toBeNull();
  });

  it("compra v1 com bump → botão de bónus para riqueza", () => {
    const v = paidCheckoutView({
      paid: true,
      catalog: "v1",
      items: [{ id: "guia1m", title: "Guia 1M em Uma Semana" }, { id: "riqueza", title: "Bónus: Riqueza Oculta" }]
    });
    expect(v.bump).toEqual({ id: "riqueza", label: "Descarregar Bónus: Riqueza Oculta" });
  });

  it("compra v2 com bump → principal Riqueza Oculta e bónus 1M, vindo do verify (não do estado em memória)", () => {
    const v = paidCheckoutView({ paid: true, catalog: "v2", items: v2Items });
    expect(v.heading).toBe("Bem-vindo ao Riqueza Oculta: O Método!");
    expect(v.mainCover).toBe("riqueza");
    expect(v.bump).toEqual({ id: "guia1m", label: "Descarregar Bónus: 1M em Uma Semana" });
  });

  it("compra v2 com fichas → botão extra para as Fichas do Método", () => {
    const v = paidCheckoutView({
      paid: true,
      catalog: "v2",
      items: [v2Items[0], { id: "fichas", title: "Fichas do Método" }]
    });
    expect(v.bump).toBeNull();
    expect(v.extras).toEqual([{ id: "fichas", label: "Descarregar Fichas do Método" }]);
  });

  it("compra v2 sem bump → sem botão de bónus", () => {
    const v = paidCheckoutView({ paid: true, catalog: "v2", items: [v2Items[0]] });
    expect(v.bump).toBeNull();
  });
});
