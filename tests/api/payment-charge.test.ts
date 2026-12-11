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
const storage = vi.hoisted(() => ({ getPaymentFlowSettings: vi.fn() }));
vi.mock("@/lib/storage", async () => {
  const actual = await vi.importActual<typeof import("@/lib/storage")>("@/lib/storage");
  return { ...actual, getPaymentFlowSettings: storage.getPaymentFlowSettings };
});
const adminAuth = vi.hoisted(() => ({ isAdmin: vi.fn() }));
vi.mock("@/lib/admin-auth", () => adminAuth);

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
  storage.getPaymentFlowSettings.mockResolvedValue({ paymentFlow: "modal", humanCloseEnabled: false });
  adminAuth.isAdmin.mockResolvedValue(false);
});

describe("POST /api/payment/charge", () => {
  it("product=quiz numa cobrança nova → 400, sem chamar o serviço", async () => {
    const res = await POST(
      new NextRequest("http://localhost/api/payment/charge", {
        method: "POST",
        body: JSON.stringify({ ...body, product: "quiz" }),
        headers: { "content-type": "application/json" }
      })
    );
    expect(res.status).toBe(400);
    expect(service.createOrReuseModalCharge).not.toHaveBeenCalled();
  });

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

  describe("interruptor paymentFlow (M2)", () => {
    it("setting legacy, sem cookie → 403 e nenhuma cobrança", async () => {
      storage.getPaymentFlowSettings.mockResolvedValue({ paymentFlow: "legacy", humanCloseEnabled: false });
      const res = await POST(req());
      expect(res.status).toBe(403);
      expect(service.createOrReuseModalCharge).not.toHaveBeenCalled();
    });

    it("setting legacy + cookie ro_pay_flow=modal SEM sessão admin → 403", async () => {
      storage.getPaymentFlowSettings.mockResolvedValue({ paymentFlow: "legacy", humanCloseEnabled: false });
      const res = await POST(req("ro_pay_flow=modal"));
      expect(res.status).toBe(403);
      expect(adminAuth.isAdmin).toHaveBeenCalled();
      expect(service.createOrReuseModalCharge).not.toHaveBeenCalled();
    });

    it("setting legacy + cookie modal + admin → cobra", async () => {
      storage.getPaymentFlowSettings.mockResolvedValue({ paymentFlow: "legacy", humanCloseEnabled: false });
      adminAuth.isAdmin.mockResolvedValue(true);
      expect((await POST(req("ro_pay_flow=modal"))).status).toBe(200);
      expect(service.createOrReuseModalCharge).toHaveBeenCalledTimes(1);
    });

    it("setting modal + cookie legacy → 403 (este browser está no fluxo legado)", async () => {
      expect((await POST(req("ro_pay_flow=legacy"))).status).toBe(403);
    });

    it("setting modal sem cookie → cobra sem consultar o admin", async () => {
      expect((await POST(req())).status).toBe(200);
      expect(adminAuth.isAdmin).not.toHaveBeenCalled();
    });
  });
});
