import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const service = vi.hoisted(() => ({ createOrReuseModalCharge: vi.fn() }));
const ownership = vi.hoisted(() => ({
  CHECKOUT_COOKIE: "ro_checkout",
  readOwnedRefs: vi.fn(),
  signOwnedRefs: vi.fn()
}));

vi.mock("@/lib/payment/charge-service", async () => {
  const actual = await vi.importActual<typeof import("@/lib/payment/charge-service")>("@/lib/payment/charge-service");
  return { ...actual, createOrReuseModalCharge: service.createOrReuseModalCharge };
});
vi.mock("@/lib/payment/checkout-ownership", () => ownership);
vi.mock("@/lib/rate-limit", () => ({ consumeRateLimit: () => ({ allowed: true, remaining: 9 }) }));

import { POST } from "@/app/api/payment/charge/route";

const body = { name: "Ana Silva", phone: "923000000", product: "ebook", orderBump: false };

function req(cookie?: string) {
  return new NextRequest("http://localhost/api/payment/charge", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  ownership.readOwnedRefs.mockResolvedValue(["ROV2-PAID"]);
  ownership.signOwnedRefs.mockResolvedValue("signed");
  service.createOrReuseModalCharge.mockResolvedValue({ reference: "ROV2-NEW", modalUrl: "https://pay.kbagency.me/m/x", reused: false });
});

describe("POST /api/payment/charge", () => {
  it("produto já pago por este browser → 200 { paidReference }, sem modalUrl", async () => {
    service.createOrReuseModalCharge.mockResolvedValue({ paidReference: "ROV2-PAID" });
    const res = await POST(req("ro_checkout=tok"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ paidReference: "ROV2-PAID" });
    expect(service.createOrReuseModalCharge.mock.calls[0][1].ownedRefs).toEqual(["ROV2-PAID"]);
  });

  it("cobrança nova → 200 { reference, modalUrl } e cookie de posse", async () => {
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reference: "ROV2-NEW", modalUrl: "https://pay.kbagency.me/m/x" });
    expect(res.cookies.get("ro_checkout")?.value).toBe("signed");
  });

  it("erro do serviço → 502", async () => {
    service.createOrReuseModalCharge.mockRejectedValue(new Error("boom"));
    expect((await POST(req())).status).toBe(502);
  });
});
