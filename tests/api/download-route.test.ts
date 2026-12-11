import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckoutRecord } from "@/lib/types";

const storage = vi.hoisted(() => ({ findCheckout: vi.fn(), getSettings: vi.fn() }));
const fsMock = vi.hoisted(() => ({ readFile: vi.fn() }));
vi.mock("@/lib/storage", () => storage);
vi.mock("fs", () => ({ promises: fsMock, default: { promises: fsMock } }));

import { GET } from "@/app/api/download/[reference]/route";

function paid(providerPayload: Record<string, unknown>, amount: number): CheckoutRecord {
  return {
    reference: "ROV2-REF",
    name: "Ana",
    phone: "244923000000",
    amount,
    entity: "modal",
    paymentReference: "ROV2-REF",
    status: "paid",
    providerPayload,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

async function download(item?: string) {
  const qs = item === undefined ? "" : `?item=${item}`;
  const res = await GET(new NextRequest(`http://x.test/api/download/ROV2-REF${qs}`), {
    params: Promise.resolve({ reference: "ROV2-REF" })
  });
  const read = fsMock.readFile.mock.calls.at(-1)?.[0] as string | undefined;
  return { status: res.status, file: res.status === 200 ? read?.split("/").pop() : undefined };
}

beforeEach(() => {
  vi.clearAllMocks();
  storage.getSettings.mockResolvedValue({ priceOriginal: 4500, pricePromo: 2499, priceQuiz: 1000, priceOrderBump: 999 });
  fsMock.readFile.mockResolvedValue(Buffer.from("%PDF"));
});

describe("GET /api/download/[reference]", () => {
  it("v1 com bump: item=bonus (link antigo) dá o Riqueza Oculta", async () => {
    storage.findCheckout.mockResolvedValue(paid({ product: "ebook", orderBump: 999 }, 3498));
    expect(await download("bonus")).toEqual({ status: 200, file: "riqueza-oculta-o-metodo.pdf" });
    expect(await download("guia1m")).toEqual({ status: 200, file: "guia-1m-em-uma-semana.pdf" });
    expect(await download()).toEqual({ status: 200, file: "guia-1m-em-uma-semana.pdf" });
  });

  it("v1 sem bump: item=bonus é recusado", async () => {
    storage.findCheckout.mockResolvedValue(paid({ product: "ebook", orderBump: 0 }, 2499));
    expect((await download("bonus")).status).toBe(403);
  });

  it("v2 sem bump: principal é o Riqueza Oculta e o 1M é recusado", async () => {
    storage.findCheckout.mockResolvedValue(paid({ catalog: "v2", product: "ebook", orderBump: false }, 2499));
    expect(await download()).toEqual({ status: 200, file: "riqueza-oculta-o-metodo.pdf" });
    expect(await download("riqueza")).toEqual({ status: 200, file: "riqueza-oculta-o-metodo.pdf" });
    expect((await download("guia1m")).status).toBe(403);
  });

  it("fichas: só quem tem direito ao livro; v1 sem bump é recusado", async () => {
    const fichas = { status: 200, file: "riqueza-oculta-fichas.pdf" };
    storage.findCheckout.mockResolvedValue(paid({ catalog: "v2", product: "ebook", orderBump: false }, 2499));
    expect(await download("fichas")).toEqual(fichas);
    storage.findCheckout.mockResolvedValue(paid({ product: "ebook", orderBump: 999 }, 3498));
    expect(await download("fichas")).toEqual(fichas);
    storage.findCheckout.mockResolvedValue(paid({ product: "ebook", orderBump: 0 }, 2499));
    expect((await download("fichas")).status).toBe(403);
    storage.findCheckout.mockResolvedValue(paid({ product: "quiz" }, 1000));
    expect((await download("fichas")).status).toBe(403);
  });

  it("v2 com bump dá os dois", async () => {
    storage.findCheckout.mockResolvedValue(paid({ catalog: "v2", product: "ebook", orderBump: true }, 3498));
    expect(await download("guia1m")).toEqual({ status: 200, file: "guia-1m-em-uma-semana.pdf" });
    expect(await download("bonus")).toEqual({ status: 200, file: "riqueza-oculta-o-metodo.pdf" });
  });

  it("item desconhecido → 400; quiz → 403; não pago → 403", async () => {
    storage.findCheckout.mockResolvedValue(paid({ product: "ebook" }, 2499));
    expect((await download("outro")).status).toBe(400);
    storage.findCheckout.mockResolvedValue(paid({ product: "quiz" }, 1000));
    expect((await download()).status).toBe(403);
    storage.findCheckout.mockResolvedValue({ ...paid({ product: "ebook" }, 2499), status: "pending" });
    expect((await download()).status).toBe(403);
  });
});
