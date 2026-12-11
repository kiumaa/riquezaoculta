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
vi.mock("@/lib/providers/sms/bulkgate", () => ({ sendPaymentReferenceSms: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ consumeRateLimit: () => ({ allowed: true, remaining: 9 }) }));

import { chargeBodySchema } from "@/lib/payment/charge-service";
import { POST as sessionPOST } from "@/app/api/payment/session/route";
import { POST as expressPOST } from "@/app/api/payment/express/route";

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
