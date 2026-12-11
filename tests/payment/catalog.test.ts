import { describe, expect, it } from "vitest";
import { CURRENT_CATALOG, catalogOf, isPaidForCurrentCatalog, productNames } from "@/lib/catalog";

describe("catalogOf", () => {
  it("devolve v2 só quando o payload diz catalog: v2", () => {
    expect(catalogOf({ catalog: "v2" })).toBe("v2");
  });

  it("payloads sem catálogo válido são v1", () => {
    expect(catalogOf({})).toBe("v1");
    expect(catalogOf(null)).toBe("v1");
    expect(catalogOf(undefined)).toBe("v1");
    expect(catalogOf({ catalog: "v3" })).toBe("v1");
    expect(catalogOf("v2")).toBe("v1");
  });

  it("o catálogo atual é v2", () => {
    expect(CURRENT_CATALOG).toBe("v2");
  });
});

describe("productNames", () => {
  it("v2: Riqueza Oculta é o principal e 1M é o bump", () => {
    expect(productNames("v2")).toEqual({ main: "Riqueza Oculta: O Método", bump: "1M em Uma Semana" });
  });

  it("v1: mantém os nomes antigos", () => {
    expect(productNames("v1")).toEqual({ main: "Guia 1M em Uma Semana", bump: "Guia Riqueza Oculta" });
  });
});

describe("isPaidForCurrentCatalog", () => {
  it("só conta como pago se o catálogo gravado for o atual", () => {
    expect(isPaidForCurrentCatalog(true, CURRENT_CATALOG)).toBe(true);
    expect(isPaidForCurrentCatalog(true, "v1")).toBe(false);
  });

  it("ebookPaid antigo sem catálogo (compra v1) não conta como pago", () => {
    expect(isPaidForCurrentCatalog(true, undefined)).toBe(false);
    expect(isPaidForCurrentCatalog(true, null)).toBe(false);
  });

  it("não pago nunca conta", () => {
    expect(isPaidForCurrentCatalog(false, CURRENT_CATALOG)).toBe(false);
  });
});
