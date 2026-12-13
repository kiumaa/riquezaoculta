import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckoutRecord } from "@/lib/types";

const storage = vi.hoisted(() => ({ findCheckout: vi.fn(), getSettings: vi.fn(), getWhatsAppGroupLink: vi.fn() }));
vi.mock("@/lib/storage", () => storage);

import { GET } from "@/app/api/payment/verify/[reference]/route";

const LINK = "https://chat.whatsapp.com/EXEMPLO";

function rec(status: CheckoutRecord["status"], providerPayload: Record<string, unknown>): CheckoutRecord {
  return {
    reference: "ROV2-REF", name: "Ana", phone: "244923000000", amount: 3498, entity: "modal", paymentReference: "ROV2-REF",
    status, providerPayload, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
  };
}

async function verify() {
  const res = await GET(new NextRequest("http://x.test/api/payment/verify/ROV2-REF"), { params: Promise.resolve({ reference: "ROV2-REF" }) });
  return res.json();
}

beforeEach(() => {
  vi.clearAllMocks();
  storage.getSettings.mockResolvedValue({ priceOriginal: 4500, pricePromo: 2499, priceQuiz: 1000, priceOrderBump: 999, priceVipBump: 999 });
  storage.getWhatsAppGroupLink.mockResolvedValue(LINK);
});

describe("GET /api/payment/verify — link do grupo VIP", () => {
  it("pago com vipBump true → devolve o link", async () => {
    storage.findCheckout.mockResolvedValue(rec("paid", { catalog: "v2", product: "ebook", orderBump: false, vipBump: true }));
    expect((await verify()).vipLink).toBe(LINK);
  });

  it("pago sem o VIP (vipBump false) → sem link", async () => {
    storage.findCheckout.mockResolvedValue(rec("paid", { catalog: "v2", product: "ebook", orderBump: false, vipBump: false }));
    expect((await verify()).vipLink).toBeNull();
    expect(storage.getWhatsAppGroupLink).not.toHaveBeenCalled();
  });

  it("compra anterior ao bump (sem a chave) → mantém o link", async () => {
    storage.findCheckout.mockResolvedValue(rec("paid", { catalog: "v2", product: "ebook", orderBump: true }));
    expect((await verify()).vipLink).toBe(LINK);
  });

  it("não pago ou inexistente → sem link", async () => {
    storage.findCheckout.mockResolvedValue(rec("pending", { catalog: "v2", product: "ebook", vipBump: true }));
    expect((await verify()).vipLink).toBeNull();
    storage.findCheckout.mockResolvedValue(null);
    expect((await verify()).vipLink).toBeNull();
  });

  it("falha a ler o link → null, sem rebentar", async () => {
    storage.findCheckout.mockResolvedValue(rec("paid", { catalog: "v2", product: "ebook", vipBump: true }));
    storage.getWhatsAppGroupLink.mockRejectedValue(new Error("bd"));
    expect((await verify()).vipLink).toBeNull();
  });
});

describe("GET /api/payment/verify — oferta do grupo VIP avulso", () => {
  it("pago sem o grupo (vipBump false, v2) → vipOffer com o preço atual", async () => {
    storage.findCheckout.mockResolvedValue(rec("paid", { catalog: "v2", product: "ebook", orderBump: false, vipBump: false }));
    const d = await verify();
    expect(d.vipLink).toBeNull();
    expect(d.vipOffer).toEqual({ price: 999 });
  });

  it("com o grupo, anterior ao bump, por pagar ou v1 → sem oferta", async () => {
    storage.findCheckout.mockResolvedValue(rec("paid", { catalog: "v2", product: "ebook", vipBump: true }));
    expect((await verify()).vipOffer).toBeNull();
    storage.findCheckout.mockResolvedValue(rec("paid", { catalog: "v2", product: "ebook" }));
    expect((await verify()).vipOffer).toBeNull();
    storage.findCheckout.mockResolvedValue(rec("pending", { catalog: "v2", product: "ebook", vipBump: false }));
    expect((await verify()).vipOffer).toBeNull();
    storage.findCheckout.mockResolvedValue(rec("paid", { catalog: "v1", product: "ebook", vipBump: false }));
    expect((await verify()).vipOffer).toBeNull();
  });
});
