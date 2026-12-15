import fs from "fs";
import os from "os";
import path from "path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckoutRecord } from "@/lib/types";

// Storage, finalize e reconciliação reais (fallback JSON num directório temporário);
// só os providers e os efeitos externos são falsos.
vi.mock("@/lib/db", () => ({ db: null }));
const paykb = vi.hoisted(() => ({ getPaykbStatus: vi.fn() }));
const kb = vi.hoisted(() => ({ getChargeStatus: vi.fn() }));
const capi = vi.hoisted(() => ({ sendFBConversionPurchase: vi.fn(), extractMetaMatch: vi.fn(() => undefined), isMetaTestPhone: vi.fn(() => false) }));
const comm = vi.hoisted(() => ({ sendOrderConfirmation: vi.fn() }));
const alerts = vi.hoisted(() => ({ sendAmountMismatchAlert: vi.fn() }));

vi.mock("@/lib/providers/payment/paykb", async () => {
  const actual = await vi.importActual<typeof import("@/lib/providers/payment/paykb")>("@/lib/providers/payment/paykb");
  return { ...actual, getPaykbStatus: paykb.getPaykbStatus };
});
vi.mock("@/lib/providers/payment/kbagency", async () => {
  const actual = await vi.importActual<typeof import("@/lib/providers/payment/kbagency")>("@/lib/providers/payment/kbagency");
  return { ...actual, getChargeStatus: kb.getChargeStatus };
});
vi.mock("@/lib/capi", () => capi);
vi.mock("@/lib/communication-service", () => comm);
vi.mock("@/lib/recovery/alerts", () => alerts);

type Route = typeof import("@/app/api/payment/status/[reference]/route");
let route: Route;
let tmp: string;
let file: string;

const MIN = 60_000;

function mk(over: Partial<CheckoutRecord> = {}, ageMin = 5): CheckoutRecord {
  const at = new Date(Date.now() - ageMin * MIN).toISOString();
  return {
    reference: "R1",
    name: "Ana",
    phone: "244923000111",
    amount: 2499,
    entity: "modal",
    paymentReference: "R1",
    status: "pending",
    providerPayload: { flow: "modal", product: "ebook", orderBump: false },
    createdAt: at,
    updatedAt: at,
    ...over
  };
}

function seed(checkouts: CheckoutRecord[]) {
  fs.writeFileSync(file, JSON.stringify({ leads: [], checkouts, funnelEvents: [], communicationLogs: [] }));
}

function row(reference = "R1"): CheckoutRecord {
  const data = JSON.parse(fs.readFileSync(file, "utf8")) as { checkouts: CheckoutRecord[] };
  return data.checkouts.find(c => c.reference === reference)!;
}

async function get(reference = "R1") {
  const req = new NextRequest(`http://localhost/api/payment/status/${reference}`);
  const res = await route.GET(req, { params: Promise.resolve({ reference }) });
  return (await res.json()) as { status: string };
}

const flush = () => new Promise(r => setTimeout(r, 10));

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "payment-status-"));
  fs.mkdirSync(path.join(tmp, "data"));
  file = path.join(tmp, "data", "runtime.json");
  vi.spyOn(process, "cwd").mockReturnValue(tmp);
  route = await import("@/app/api/payment/status/[reference]/route");
});

afterAll(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  capi.sendFBConversionPurchase.mockResolvedValue(undefined);
  comm.sendOrderConfirmation.mockResolvedValue(true);
  alerts.sendAmountMismatchAlert.mockResolvedValue(undefined);
  paykb.getPaykbStatus.mockResolvedValue({ mode: "live", status: "pending", amount: null, raw: { status: "pending" } });
  kb.getChargeStatus.mockResolvedValue({ mode: "live", status: "pending", raw: { status: "pending" } });
});

describe("GET /api/payment/status/[reference] — modal", () => {
  // A atomicidade em concorrência é da BD (UPDATE condicional; ver finalize.test). O fallback JSON de dev
  // não é atómico, por isso aqui os polls são sequenciais.
  it("PayKB paid → pago, efeitos uma só vez em polls repetidos", async () => {
    seed([mk()]);
    paykb.getPaykbStatus.mockResolvedValue({ mode: "live", status: "paid", amount: 2499, raw: { status: "paid", amount: 2499 } });
    const a = await get();
    const b = await get();
    await flush();
    expect(a.status).toBe("paid");
    expect(b.status).toBe("paid");
    expect(row().status).toBe("paid");
    expect(comm.sendOrderConfirmation).toHaveBeenCalledTimes(1);
    expect(capi.sendFBConversionPurchase).toHaveBeenCalledTimes(1);
  });

  it("PayKB failed (o cliente pode repetir na mesma cobrança) → continua pending e regista lastProviderStatus", async () => {
    seed([mk()]);
    paykb.getPaykbStatus.mockResolvedValue({ mode: "live", status: "failed", amount: null, raw: { status: "failed" } });
    expect((await get()).status).toBe("pending");
    const r = row();
    expect(r.status).toBe("pending");
    expect(r.providerPayload).toMatchObject({ flow: "modal", lastProviderStatus: "failed" });
    expect(typeof (r.providerPayload as { lastProviderStatusAt?: unknown }).lastProviderStatusAt).toBe("string");
  });

  it("PayKB failed repetido: só escreve o payload na 1.ª vez (o polling não reescreve a cada 2,5 s)", async () => {
    seed([mk()]);
    paykb.getPaykbStatus.mockResolvedValue({ mode: "live", status: "failed", amount: null, raw: { status: "failed" } });
    await get();
    const first = row();
    const mark = (first.providerPayload as { lastProviderStatusAt?: string }).lastProviderStatusAt;
    await new Promise(r => setTimeout(r, 15));
    expect((await get()).status).toBe("pending");
    const again = row();
    expect((again.providerPayload as { lastProviderStatusAt?: string }).lastProviderStatusAt).toBe(mark);
    expect(again.updatedAt).toBe(first.updatedAt);
  });

  it("modal failed por charge_error nunca é reverificado na PayKB", async () => {
    seed([mk({ status: "failed", providerPayload: { flow: "modal", reason: "charge_error" } })]);
    paykb.getPaykbStatus.mockResolvedValue({ mode: "live", status: "paid", amount: 2499, raw: { status: "paid" } });
    expect((await get()).status).toBe("failed");
    expect(paykb.getPaykbStatus).not.toHaveBeenCalled();
  });

  it("modal failed por modal_url_not_allowed nunca é reverificado na PayKB", async () => {
    seed([mk({ status: "failed", providerPayload: { flow: "modal", reason: "modal_url_not_allowed" } })]);
    expect((await get()).status).toBe("failed");
    expect(paykb.getPaykbStatus).not.toHaveBeenCalled();
  });

  it("failed e depois paid → finaliza uma vez", async () => {
    seed([mk()]);
    paykb.getPaykbStatus.mockResolvedValueOnce({ mode: "live", status: "failed", amount: null, raw: { status: "failed" } });
    expect((await get()).status).toBe("pending");
    paykb.getPaykbStatus.mockResolvedValue({ mode: "live", status: "paid", amount: 2499, raw: { status: "paid" } });
    expect((await get()).status).toBe("paid");
    await flush();
    expect(comm.sendOrderConfirmation).toHaveBeenCalledTimes(1);
  });

  it("PayKB expired/cancelled → failed local", async () => {
    seed([mk(), mk({ reference: "R2", paymentReference: "R2" })]);
    paykb.getPaykbStatus.mockResolvedValueOnce({ mode: "live", status: "failed", amount: null, raw: { status: "expired" } });
    expect((await get("R1")).status).toBe("failed");
    paykb.getPaykbStatus.mockResolvedValueOnce({ mode: "live", status: "failed", amount: null, raw: { data: { status: "cancelled" } } });
    expect((await get("R2")).status).toBe("failed");
  });

  it("PayKB failed num checkout com mais de 60 min → failed local", async () => {
    seed([mk({}, 61)]);
    paykb.getPaykbStatus.mockResolvedValue({ mode: "live", status: "failed", amount: null, raw: { status: "failed" } });
    expect((await get()).status).toBe("failed");
  });

  it("modal failed local (< 24 h) volta a ser verificado: pago fora do modal → paid", async () => {
    seed([mk({ status: "failed" }, 90)]);
    paykb.getPaykbStatus.mockResolvedValue({ mode: "live", status: "paid", amount: 2499, raw: { status: "paid" } });
    expect((await get()).status).toBe("paid");
    await flush();
    expect(comm.sendOrderConfirmation).toHaveBeenCalledTimes(1);
  });

  it("modal failed por amount_mismatch não volta a ser verificado", async () => {
    seed([mk({ status: "failed", providerPayload: { flow: "modal", reason: "amount_mismatch" } })]);
    expect((await get()).status).toBe("failed");
    expect(paykb.getPaykbStatus).not.toHaveBeenCalled();
  });

  it("modal failed com mais de 24 h não volta a ser verificado", async () => {
    seed([mk({ status: "failed" }, 25 * 60)]);
    expect((await get()).status).toBe("failed");
    expect(paykb.getPaykbStatus).not.toHaveBeenCalled();
  });

  it("valor diferente no modal → failed amount_mismatch, sem entrega", async () => {
    seed([mk()]);
    paykb.getPaykbStatus.mockResolvedValue({ mode: "live", status: "paid", amount: 1, raw: { status: "paid", amount: 1 } });
    expect((await get()).status).toBe("failed");
    expect(row().providerPayload).toMatchObject({ reason: "amount_mismatch" });
    await flush();
    expect(comm.sendOrderConfirmation).not.toHaveBeenCalled();
  });
});

describe("GET /api/payment/status/[reference] — legado (inalterado, salvo I1)", () => {
  const legacy = (over: Partial<CheckoutRecord> = {}, ageMin = 5) =>
    mk({ entity: "12345", providerPayload: { product: "ebook" }, ...over }, ageMin);

  it("referência com mais de 24 h expira sem consultar a KB", async () => {
    seed([legacy({}, 25 * 60)]);
    expect((await get()).status).toBe("failed");
    expect(kb.getChargeStatus).not.toHaveBeenCalled();
    expect(paykb.getPaykbStatus).not.toHaveBeenCalled();
    expect(row().providerPayload).toMatchObject({ reason: "Reference expired" });
  });

  it("KB failed → failed (sem a regra de repetição do modal)", async () => {
    seed([legacy()]);
    kb.getChargeStatus.mockResolvedValue({ mode: "live", status: "failed", raw: { status: "failed" } });
    expect((await get()).status).toBe("failed");
    expect(paykb.getPaykbStatus).not.toHaveBeenCalled();
  });

  it("Express failed dentro da tolerância de 10 min → continua pending", async () => {
    seed([legacy({ entity: "express" }, 3)]);
    kb.getChargeStatus.mockResolvedValue({ mode: "live", status: "failed", raw: { status: "failed" } });
    expect((await get()).status).toBe("pending");
  });

  it("valor diferente no legado → paid (só aviso + alerta), entrega uma vez", async () => {
    seed([legacy()]);
    kb.getChargeStatus.mockResolvedValue({ mode: "live", status: "paid", raw: { status: "paid", amount: 1 } });
    expect((await get()).status).toBe("paid");
    await flush();
    expect(comm.sendOrderConfirmation).toHaveBeenCalledTimes(1);
    expect(alerts.sendAmountMismatchAlert).toHaveBeenCalledWith(expect.objectContaining({ reference: "R1" }), 1, "legacy");
  });

  it("legado failed não volta a ser verificado", async () => {
    seed([legacy({ status: "failed" })]);
    expect((await get()).status).toBe("failed");
    expect(kb.getChargeStatus).not.toHaveBeenCalled();
  });
});
