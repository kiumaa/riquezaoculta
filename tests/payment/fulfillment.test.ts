import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({ getSettings: vi.fn() }));
vi.mock("@/lib/storage", () => storage);

import { getDeliverableById, getDeliverables } from "@/lib/fulfillment";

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

  it("com bump numérico dá o guia 1M e o Riqueza Oculta", async () => {
    expect(await ids({ product: "ebook", orderBump: 999 }, 3498)).toEqual(["guia1m", "riqueza"]);
  });

  it("sem flag recorre ao valor pago", async () => {
    expect(await ids({ product: "ebook" }, 3498)).toEqual(["guia1m", "riqueza"]);
    expect(await ids({}, 3498)).toEqual(["guia1m", "riqueza"]);
  });

  it("mantém os títulos de hoje", async () => {
    const items = await getDeliverables({ product: "ebook", orderBump: true }, 3498);
    expect(items.map(d => d.title)).toEqual(["Guia 1M em Uma Semana", "Bónus: Riqueza Oculta"]);
  });
});

describe("getDeliverables — v2", () => {
  it("com orderBump dá o Riqueza Oculta e o 1M", async () => {
    expect(await ids({ catalog: "v2", product: "ebook", orderBump: true }, 3498)).toEqual(["riqueza", "guia1m"]);
  });

  it("sem bump dá só o Riqueza Oculta", async () => {
    expect(await ids({ catalog: "v2", product: "ebook", orderBump: false }, 2499)).toEqual(["riqueza"]);
  });

  it("não usa o fallback por valor", async () => {
    expect(await ids({ catalog: "v2", product: "ebook" }, 3498)).toEqual(["riqueza"]);
  });

  it("títulos v2", async () => {
    const items = await getDeliverables({ catalog: "v2", product: "ebook", orderBump: true }, 3498);
    expect(items.map(d => d.title)).toEqual(["Riqueza Oculta: o método", "Bónus: 1M em Uma Semana"]);
    expect(items[0].file).toBe("Riqueza_Oculta.pdf");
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
    expect(getDeliverableById("bonus")?.file).toBe("Riqueza_Oculta.pdf");
  });

  it("ids conhecidos e desconhecidos", () => {
    expect(getDeliverableById("riqueza")?.id).toBe("riqueza");
    expect(getDeliverableById("guia1m")?.id).toBe("guia1m");
    expect(getDeliverableById("outro")).toBeUndefined();
  });
});
