import fs from "fs";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({ getSettings: vi.fn() }));
vi.mock("@/lib/storage", () => storage);

import { getDeliverableById, getDeliverables, hasVipAccess } from "@/lib/fulfillment";

const ids = async (payload: unknown, amount: number) =>
  (await getDeliverables(payload, amount)).map(d => d.id);

beforeEach(() => {
  vi.clearAllMocks();
  storage.getSettings.mockResolvedValue({ priceOriginal: 4500, pricePromo: 2499, priceQuiz: 1000, priceOrderBump: 999 });
});

describe("getDeliverables — v1 (checkouts antigos)", () => {
  it("sem bump dá só o guia 1M", async () => {
    expect(await ids({ product: "ebook", orderBump: false }, 2499)).toEqual(["guia1m"]);
  });

  it("com bump numérico dá o guia 1M, o livro novo e as fichas", async () => {
    expect(await ids({ product: "ebook", orderBump: 999 }, 3498)).toEqual(["guia1m", "riqueza", "fichas"]);
  });

  it("sem flag recorre ao valor pago", async () => {
    expect(await ids({ product: "ebook" }, 3498)).toEqual(["guia1m", "riqueza", "fichas"]);
    expect(await ids({}, 3498)).toEqual(["guia1m", "riqueza", "fichas"]);
  });

  it("mantém os títulos de hoje", async () => {
    const items = await getDeliverables({ product: "ebook", orderBump: true }, 3498);
    expect(items.map(d => d.title)).toEqual([
      "Guia 1M em Uma Semana",
      "Bónus: Riqueza Oculta",
      "Bónus: Fichas do Método"
    ]);
  });
});

describe("getDeliverables — v2", () => {
  it("com orderBump dá o livro, as fichas e o 1M", async () => {
    expect(await ids({ catalog: "v2", product: "ebook", orderBump: true }, 3498)).toEqual(["riqueza", "fichas", "guia1m"]);
  });

  it("sem bump dá o livro e as fichas", async () => {
    expect(await ids({ catalog: "v2", product: "ebook", orderBump: false }, 2499)).toEqual(["riqueza", "fichas"]);
  });

  it("não usa o fallback por valor", async () => {
    expect(await ids({ catalog: "v2", product: "ebook" }, 3498)).toEqual(["riqueza", "fichas"]);
  });

  it("títulos v2", async () => {
    const items = await getDeliverables({ catalog: "v2", product: "ebook", orderBump: true }, 3498);
    expect(items.map(d => d.title)).toEqual([
      "Riqueza Oculta: O Método",
      "Fichas do Método",
      "Bónus: 1M em Uma Semana"
    ]);
    expect(items[0].file).toBe("riqueza-oculta-o-metodo.pdf");
    expect(items[1].file).toBe("riqueza-oculta-fichas.pdf");
  });
});

describe("quiz", () => {
  it("não tem entregáveis", async () => {
    expect(await ids({ product: "quiz" }, 1000)).toEqual([]);
    expect(await ids({ catalog: "v2", product: "quiz", orderBump: true }, 1999)).toEqual([]);
  });
});

describe("getDeliverableById", () => {
  it("'bonus' (links antigos) resolve para riqueza", () => {
    expect(getDeliverableById("bonus")?.id).toBe("riqueza");
    expect(getDeliverableById("bonus")?.file).toBe("riqueza-oculta-o-metodo.pdf");
  });

  it("'fichas' resolve para as fichas", () => {
    expect(getDeliverableById("fichas")).toBeDefined();
    expect(getDeliverableById("fichas")?.file).toBe("riqueza-oculta-fichas.pdf");
  });

  it("todos os ficheiros entregáveis existem em data/", () => {
    for (const id of ["guia1m", "riqueza", "fichas"]) {
      const d = getDeliverableById(id);
      expect(d, id).toBeDefined();
      expect(fs.existsSync(path.join(process.cwd(), "data", d!.file)), d!.file).toBe(true);
    }
  });

  it("ids conhecidos e desconhecidos", () => {
    expect(getDeliverableById("riqueza")?.id).toBe("riqueza");
    expect(getDeliverableById("guia1m")?.id).toBe("guia1m");
    expect(getDeliverableById("outro")).toBeUndefined();
  });
});

describe("hasVipAccess (grupo VIP, segundo bump)", () => {
  it("vipBump true dá acesso; false não dá", () => {
    expect(hasVipAccess({ catalog: "v2", vipBump: true })).toBe(true);
    expect(hasVipAccess({ catalog: "v2", vipBump: false })).toBe(false);
  });

  it("checkout anterior ao bump (sem a chave) mantém o acesso que já tinha", () => {
    expect(hasVipAccess({ catalog: "v2", product: "ebook", orderBump: true })).toBe(true);
    expect(hasVipAccess({})).toBe(true);
    expect(hasVipAccess(null)).toBe(true);
    expect(hasVipAccess(undefined)).toBe(true);
  });

  it("valores que não são boolean não contam como compra", () => {
    expect(hasVipAccess({ vipBump: "false" })).toBe(true);
  });

  it("o VIP não acrescenta ficheiros: os entregáveis não mudam", async () => {
    expect(await ids({ catalog: "v2", product: "ebook", orderBump: false, vipBump: true }, 3498)).toEqual(["riqueza", "fichas"]);
  });
});
