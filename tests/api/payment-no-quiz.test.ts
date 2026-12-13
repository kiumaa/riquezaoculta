import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({
  getSettings: vi.fn(),
  insertCheckout: vi.fn(),
  getPaymentFlowSettings: vi.fn()
}));
const kb = vi.hoisted(() => ({ createCharge: vi.fn(), createExpressCharge: vi.fn() }));

vi.mock("@/lib/storage", () => storage);
vi.mock("@/lib/providers/payment/kbagency", () => kb);
vi.mock("@/lib/providers/sms/bulkgate", () => ({ sendPaymentReferenceSms: vi.fn(async () => undefined) }));
vi.mock("@/lib/rate-limit", () => ({ consumeRateLimit: () => ({ allowed: true, remaining: 9 }) }));

import { chargeBodySchema } from "@/lib/payment/charge-service";
import { POST as sessionPOST } from "@/app/api/payment/session/route";
import { POST as expressPOST } from "@/app/api/payment/express/route";
import { hasVipAccess } from "@/lib/catalog";

const base = { name: "Ana Silva", phone: "923000000", expressPhone: "923000000" };

function req(path: string, body: unknown) {
  return new NextRequest(`http://localhost${path}`, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" }
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("product=quiz já não se vende em cobranças novas", () => {
  it("chargeBodySchema rejeita quiz e aceita ebook", () => {
    expect(chargeBodySchema.safeParse({ name: base.name, phone: base.phone, product: "quiz" }).success).toBe(false);
    expect(chargeBodySchema.safeParse({ name: base.name, phone: base.phone, product: "ebook" }).success).toBe(true);
  });

  it("/api/payment/session com quiz → 400, sem cobrança nem checkout", async () => {
    const res = await sessionPOST(req("/api/payment/session", { ...base, product: "quiz" }));
    expect(res.status).toBe(400);
    expect(kb.createCharge).not.toHaveBeenCalled();
    expect(storage.insertCheckout).not.toHaveBeenCalled();
  });

  it("/api/payment/express com quiz → 400, sem cobrança nem checkout", async () => {
    const res = await expressPOST(req("/api/payment/express", { ...base, product: "quiz" }));
    expect(res.status).toBe(400);
    expect(kb.createExpressCharge).not.toHaveBeenCalled();
    expect(storage.insertCheckout).not.toHaveBeenCalled();
  });
});

describe("fluxos legado (session/express) gravam vipBump:false: nunca herdam o grupo VIP", () => {
  const settings = { priceOriginal: 4500, pricePromo: 2499, priceQuiz: 1000, priceOrderBump: 999, priceVipBump: 999 };

  it("/api/payment/session grava vipBump:false e hasVipAccess é false", async () => {
    storage.getSettings.mockResolvedValue(settings);
    kb.createCharge.mockResolvedValue({ mode: "live", amount: 2499, entity: "00000", paymentReference: "123456789", raw: {} });
    const res = await sessionPOST(req("/api/payment/session", { ...base, product: "ebook" }));
    expect(res.status).toBe(200);
    const saved = storage.insertCheckout.mock.calls[0][0];
    expect(saved.providerPayload.vipBump).toBe(false);
    expect(hasVipAccess(saved.providerPayload)).toBe(false);
  });

  it("/api/payment/express grava vipBump:false e hasVipAccess é false", async () => {
    storage.getSettings.mockResolvedValue(settings);
    kb.createExpressCharge.mockResolvedValue({ mode: "live", amount: 2499, reference: "KB-1" });
    const res = await expressPOST(req("/api/payment/express", { ...base, product: "ebook" }));
    expect(res.status).toBe(200);
    const saved = storage.insertCheckout.mock.calls[0][0];
    expect(saved.providerPayload.vipBump).toBe(false);
    expect(hasVipAccess(saved.providerPayload)).toBe(false);
  });
});
