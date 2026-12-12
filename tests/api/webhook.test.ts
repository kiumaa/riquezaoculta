import crypto from "crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ORIGINAL_ENV = { ...process.env };

const storage = vi.hoisted(() => ({ findCheckout: vi.fn() }));
const finalize = vi.hoisted(() => ({ finalizePaidCheckout: vi.fn(), isModalFlow: vi.fn() }));
const paykb = vi.hoisted(() => ({
  getPaykbStatus: vi.fn(),
  normalizePaykbStatus: vi.fn()
}));
const kb = vi.hoisted(() => ({ getChargeStatus: vi.fn() }));

vi.mock("@/lib/storage", () => storage);
vi.mock("@/lib/payment/finalize", () => finalize);
vi.mock("@/lib/providers/payment/paykb", async () => {
  const actual = await vi.importActual<typeof import("@/lib/providers/payment/paykb")>("@/lib/providers/payment/paykb");
  return { ...actual, getPaykbStatus: paykb.getPaykbStatus };
});
vi.mock("@/lib/providers/payment/kbagency", async () => {
  const actual = await vi.importActual<typeof import("@/lib/providers/payment/kbagency")>("@/lib/providers/payment/kbagency");
  return { ...actual, getChargeStatus: kb.getChargeStatus };
});

const SECRET = "whsec_test";

function sign(body: string, secret = SECRET) {
  return crypto.createHmac("sha256", secret).update(body).digest("hex");
}

async function post(body: string, headers: Record<string, string> = {}) {
  process.env = { ...ORIGINAL_ENV, PAYKB_WEBHOOK_SECRET: SECRET };
  vi.resetModules();
  const { POST } = await import("@/app/api/webhooks/kbagency/route");
  const req = new NextRequest("http://localhost/api/webhooks/kbagency", { method: "POST", body, headers });
  return POST(req);
}

function mkCheckout(over: Record<string, unknown> = {}) {
  return { reference: "R1", name: "Ana", phone: "+244923000000", amount: 3498, status: "pending", providerPayload: { flow: "modal" }, ...over };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  storage.findCheckout.mockResolvedValue(mkCheckout());
  finalize.isModalFlow.mockImplementation((c: { providerPayload?: { flow?: string } }) => c.providerPayload?.flow === "modal");
  finalize.finalizePaidCheckout.mockResolvedValue("paid");
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("webhook PayKB", () => {
  it("assinatura válida + payment.success: finaliza sem re-verificar", async () => {
    const body = JSON.stringify({ event: "payment.success", data: { reference: "R1", amount: 3498 } });
    const res = await post(body, { "x-paykb-signature": sign(body) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(finalize.finalizePaidCheckout).toHaveBeenCalledTimes(1);
    expect(finalize.finalizePaidCheckout.mock.calls[0][0].reference).toBe("R1");
    expect(paykb.getPaykbStatus).not.toHaveBeenCalled();
  });

  it("aceita prefixo sha256= e valor decimal em string", async () => {
    const body = JSON.stringify({ event: "payment.success", data: { reference: "R1", amount: "3498.00" } });
    const res = await post(body, { "x-kb-signature": `sha256=${sign(body)}` });
    expect(res.status).toBe(200);
    expect(finalize.finalizePaidCheckout).toHaveBeenCalledTimes(1);
    expect(finalize.finalizePaidCheckout.mock.calls[0][1]).toMatchObject({ data: { amount: "3498.00" } });
  });

  it("assinatura inválida (modal): re-verifica e finaliza com o raw do provider", async () => {
    const providerRaw = { data: { status: "paid", amount: 3498 } };
    paykb.getPaykbStatus.mockResolvedValue({ mode: "live", status: "paid", amount: 3498, raw: providerRaw });
    const body = JSON.stringify({ event: "payment.success", data: { reference: "R1", amount: 3498 } });
    const res = await post(body, { "x-paykb-signature": "deadbeef" });
    expect(res.status).toBe(200);
    expect(paykb.getPaykbStatus).toHaveBeenCalledWith("R1");
    expect(finalize.finalizePaidCheckout).toHaveBeenCalledTimes(1);
    expect(finalize.finalizePaidCheckout.mock.calls[0][1]).toBe(providerRaw);
  });

  it("assinatura inválida (modal): provider não confirma, não finaliza", async () => {
    paykb.getPaykbStatus.mockResolvedValue({ mode: "live", status: "pending", amount: null, raw: {} });
    const body = JSON.stringify({ event: "payment.success", data: { reference: "R1" } });
    const res = await post(body, {});
    expect(res.status).toBe(200);
    expect(finalize.finalizePaidCheckout).not.toHaveBeenCalled();
  });

  it("assinatura inválida (legado): usa getChargeStatus", async () => {
    storage.findCheckout.mockResolvedValue(mkCheckout({ providerPayload: {} }));
    kb.getChargeStatus.mockResolvedValue({ status: "paid", raw: { status: "paid" } });
    const body = JSON.stringify({ event: "payment.success", reference: "R1" });
    const res = await post(body, {});
    expect(res.status).toBe(200);
    expect(kb.getChargeStatus).toHaveBeenCalledWith("R1");
    expect(paykb.getPaykbStatus).not.toHaveBeenCalled();
    expect(finalize.finalizePaidCheckout).toHaveBeenCalledTimes(1);
  });

  it("checkout já pago (reenvio do webhook): 200 sem finalizar nem consultar o provider", async () => {
    storage.findCheckout.mockResolvedValue(mkCheckout({ status: "paid" }));
    const body = JSON.stringify({ event: "payment.success", data: { reference: "R1", amount: 3498 } });
    const res = await post(body, { "x-paykb-signature": "assinatura-errada" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(finalize.finalizePaidCheckout).not.toHaveBeenCalled();
    expect(paykb.getPaykbStatus).not.toHaveBeenCalled();
    expect(kb.getChargeStatus).not.toHaveBeenCalled();
  });

  it("payment.failed: 200 sem finalizar", async () => {
    const body = JSON.stringify({ event: "payment.failed", data: { reference: "R1" } });
    const res = await post(body, { "x-paykb-signature": sign(body) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(finalize.finalizePaidCheckout).not.toHaveBeenCalled();
  });

  it("checkout inexistente: 200", async () => {
    storage.findCheckout.mockResolvedValue(null);
    const body = JSON.stringify({ event: "payment.success", data: { reference: "R1" } });
    const res = await post(body, { "x-paykb-signature": sign(body) });
    expect(res.status).toBe(200);
    expect(finalize.finalizePaidCheckout).not.toHaveBeenCalled();
  });

  it("JSON inválido: 400; sem referência: 400", async () => {
    expect((await post("not json")).status).toBe(400);
    expect((await post(JSON.stringify({ event: "payment.success" }))).status).toBe(400);
  });

  it("finalize a lançar: 500 para o gateway repetir", async () => {
    finalize.finalizePaidCheckout.mockRejectedValue(new Error("db"));
    const body = JSON.stringify({ event: "payment.success", data: { reference: "R1" } });
    const res = await post(body, { "x-paykb-signature": sign(body) });
    expect(res.status).toBe(500);
  });
});
