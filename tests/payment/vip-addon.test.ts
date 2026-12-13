import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckoutRecord } from "@/lib/types";

const storage = vi.hoisted(() => ({
  getSettings: vi.fn(),
  insertCheckout: vi.fn(),
  findCheckout: vi.fn(),
  updateCheckoutStatus: vi.fn(),
  insertFunnelEvent: vi.fn(),
  findRecentPendingModalCheckout: vi.fn()
}));
const paykb = vi.hoisted(() => ({ createModalCharge: vi.fn() }));
vi.mock("@/lib/storage", () => storage);
vi.mock("@/lib/providers/payment/paykb", () => paykb);

import { createVipAddonCharge, vipAddonBodySchema } from "@/lib/payment/charge-service";
import { canBuyVipAddon, isVipAddon, vipAddonTarget } from "@/lib/catalog";
import { computeCharge } from "@/lib/payment/pricing";
import { getDeliverables } from "@/lib/fulfillment";

const meta = { ip: "1.2.3.4", userAgent: "test" };
const settings = { priceOriginal: 4500, pricePromo: 2499, priceQuiz: 1000, priceOrderBump: 999, priceVipBump: 999 };

function main(payload: Record<string, unknown>, status: CheckoutRecord["status"] = "paid"): CheckoutRecord {
  return {
    reference: "ROV2-MAIN0001", name: "Ana Silva", phone: "244923000000", amount: 2499, entity: "modal", paymentReference: "ROV2-MAIN0001",
    status, providerPayload: { flow: "modal", catalog: "v2", product: "ebook", orderBump: false, ...payload },
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  storage.getSettings.mockResolvedValue(settings);
  storage.insertCheckout.mockResolvedValue(undefined);
  storage.updateCheckoutStatus.mockResolvedValue(true);
  storage.insertFunnelEvent.mockResolvedValue(undefined);
  storage.findRecentPendingModalCheckout.mockResolvedValue(null);
  paykb.createModalCharge.mockResolvedValue({ mode: "live", modalUrl: "https://pay.kbagency.me/m/new", raw: { id: 1 } });
});

describe("helpers do grupo VIP avulso", () => {
  it("canBuyVipAddon só com vipBump:false explícito, catálogo atual e produto vendável", () => {
    expect(canBuyVipAddon({ catalog: "v2", product: "ebook", vipBump: false })).toBe(true);
    expect(canBuyVipAddon({ catalog: "v2", product: "ebook_upsell", vipBump: false })).toBe(true);
    expect(canBuyVipAddon({ catalog: "v2", product: "ebook", vipBump: true })).toBe(false);
    expect(canBuyVipAddon({ catalog: "v2", product: "ebook" })).toBe(false); // anterior ao bump: já tem o grupo
    expect(canBuyVipAddon({ catalog: "v1", product: "ebook", vipBump: false })).toBe(false);
    expect(canBuyVipAddon({ catalog: "v2", product: "quiz", vipBump: false })).toBe(false);
    expect(canBuyVipAddon({ catalog: "v2", product: "vip_addon", vipBump: false })).toBe(false);
    expect(canBuyVipAddon(null)).toBe(false);
  });
  it("isVipAddon e vipAddonTarget", () => {
    expect(isVipAddon({ product: "vip_addon", vipFor: "R1" })).toBe(true);
    expect(vipAddonTarget({ product: "vip_addon", vipFor: "R1" })).toBe("R1");
    expect(vipAddonTarget({ product: "vip_addon" })).toBeNull();
    expect(vipAddonTarget({ product: "ebook", vipFor: "R1" })).toBeNull();
  });
  it("computeCharge vip_addon = só o preço do grupo, ignora bumps", () => {
    expect(computeCharge({ product: "vip_addon", orderBump: true, vipBump: true, settings })).toEqual({
      amount: 999,
      description: "Riqueza Oculta: O Método: Grupo VIP"
    });
  });
  it("não entrega ficheiros, mesmo com valor ≤ priceQuiz", async () => {
    expect(await getDeliverables({ catalog: "v2", product: "vip_addon", vipFor: "R1" }, 999)).toEqual([]);
  });
});

describe("vipAddonBodySchema", () => {
  it("só aceita a reference: rejeita valor, nome e telefone", () => {
    expect(vipAddonBodySchema.safeParse({ vipFor: "ROV2-MAIN0001" }).success).toBe(true);
    expect(vipAddonBodySchema.safeParse({ vipFor: "ROV2-MAIN0001", amount: 1 }).success).toBe(false);
    expect(vipAddonBodySchema.safeParse({ vipFor: "ROV2-MAIN0001", name: "X", phone: "923000000" }).success).toBe(false);
  });
});

describe("createVipAddonCharge", () => {
  it("checkout inexistente ou por pagar → indisponível, sem cobrança", async () => {
    storage.findCheckout.mockResolvedValueOnce(null);
    expect(await createVipAddonCharge({ vipFor: "ROV2-MAIN0001" }, meta)).toEqual({ unavailable: "not_found" });
    storage.findCheckout.mockResolvedValueOnce(main({ vipBump: false }, "pending"));
    expect(await createVipAddonCharge({ vipFor: "ROV2-MAIN0001" }, meta)).toEqual({ unavailable: "not_found" });
    expect(paykb.createModalCharge).not.toHaveBeenCalled();
    expect(storage.insertCheckout).not.toHaveBeenCalled();
  });

  it("já tem o grupo (vipBump true, ou checkout anterior ao bump) → already_vip", async () => {
    storage.findCheckout.mockResolvedValueOnce(main({ vipBump: true }));
    expect(await createVipAddonCharge({ vipFor: "ROV2-MAIN0001" }, meta)).toEqual({ unavailable: "already_vip" });
    storage.findCheckout.mockResolvedValueOnce(main({}));
    expect(await createVipAddonCharge({ vipFor: "ROV2-MAIN0001" }, meta)).toEqual({ unavailable: "already_vip" });
    expect(paykb.createModalCharge).not.toHaveBeenCalled();
  });

  it("catálogo v1 ou quiz → not_eligible", async () => {
    storage.findCheckout.mockResolvedValueOnce(main({ catalog: "v1", vipBump: false }));
    expect(await createVipAddonCharge({ vipFor: "ROV2-MAIN0001" }, meta)).toEqual({ unavailable: "not_eligible" });
    storage.findCheckout.mockResolvedValueOnce(main({ product: "quiz", vipBump: false }));
    expect(await createVipAddonCharge({ vipFor: "ROV2-MAIN0001" }, meta)).toEqual({ unavailable: "not_eligible" });
  });

  it("elegível → cobra 999 com os dados do checkout principal e grava vipFor", async () => {
    storage.findCheckout.mockResolvedValueOnce(main({ vipBump: false }));
    const r = await createVipAddonCharge({ vipFor: "ROV2-MAIN0001", fbp: "fb.1" }, meta);
    expect(r).toMatchObject({ reused: false, modalUrl: "https://pay.kbagency.me/m/new" });
    const rec = storage.insertCheckout.mock.calls[0][0];
    expect(rec.amount).toBe(999);
    expect(rec.name).toBe("Ana Silva");
    expect(rec.phone).toBe("244923000000");
    expect(rec.providerPayload).toMatchObject({ flow: "modal", catalog: "v2", product: "vip_addon", vipFor: "ROV2-MAIN0001", orderBump: false, vipBump: false });
    expect(paykb.createModalCharge.mock.calls[0][0].amount).toBe(999);
  });

  it("o preço vem das settings", async () => {
    storage.getSettings.mockResolvedValue({ ...settings, priceVipBump: 1500 });
    storage.findCheckout.mockResolvedValueOnce(main({ vipBump: false }));
    await createVipAddonCharge({ vipFor: "ROV2-MAIN0001" }, meta);
    expect(storage.insertCheckout.mock.calls[0][0].amount).toBe(1500);
  });

  it("reutiliza a cobrança pendente do mesmo grupo; não a de outro checkout", async () => {
    const pendingAddon = (target: string): CheckoutRecord => ({
      ...main({ product: "vip_addon", vipFor: target, vipBump: false, modalUrl: "https://pay.kbagency.me/m/old" }, "pending"),
      reference: "ROV2-ADDON001", amount: 999
    });
    storage.findCheckout.mockResolvedValue(main({ vipBump: false }));
    storage.findRecentPendingModalCheckout.mockResolvedValueOnce(pendingAddon("ROV2-MAIN0001"));
    const reused = await createVipAddonCharge({ vipFor: "ROV2-MAIN0001" }, meta);
    expect(reused).toEqual({ reference: "ROV2-ADDON001", modalUrl: "https://pay.kbagency.me/m/old", reused: true });
    expect(storage.insertCheckout).not.toHaveBeenCalled();

    storage.findRecentPendingModalCheckout.mockResolvedValueOnce(pendingAddon("OUTRO-CHECKOUT"));
    const fresh = await createVipAddonCharge({ vipFor: "ROV2-MAIN0001" }, meta);
    expect(fresh).toMatchObject({ reused: false });
    expect(storage.insertCheckout).toHaveBeenCalledTimes(1);
  });

  it("PayKB falha → checkout avulso failed e o erro sobe", async () => {
    storage.findCheckout.mockResolvedValueOnce(main({ vipBump: false }));
    paykb.createModalCharge.mockRejectedValueOnce(new Error("boom"));
    await expect(createVipAddonCharge({ vipFor: "ROV2-MAIN0001" }, meta)).rejects.toThrow("boom");
    expect(storage.updateCheckoutStatus).toHaveBeenCalledWith(expect.any(String), "failed", { reason: "charge_error" });
  });
});
