import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckoutRecord } from "@/lib/types";

const ORIGINAL_ENV = { ...process.env };

const storage = vi.hoisted(() => ({
  listCheckoutsSince: vi.fn(),
  updateCheckoutStatus: vi.fn(),
  getPaidCheckoutsNeedingConfirmation: vi.fn(),
  getPaymentFlowSettings: vi.fn()
}));
const finalize = vi.hoisted(() => ({ finalizePaidCheckout: vi.fn(), isModalFlow: vi.fn() }));
const paykb = vi.hoisted(() => ({ getPaykbStatus: vi.fn() }));
const kb = vi.hoisted(() => ({ getChargeStatus: vi.fn() }));
const run = vi.hoisted(() => ({ runRecovery: vi.fn() }));
const alerts = vi.hoisted(() => ({ sendHumanCloseAlert: vi.fn(), sendChannelDownAlert: vi.fn() }));
const channel = vi.hoisted(() => ({ channelHealth: vi.fn() }));
const comm = vi.hoisted(() => ({ sendOrderConfirmation: vi.fn() }));

vi.mock("@/lib/storage", () => storage);
vi.mock("@/lib/payment/finalize", () => finalize);
vi.mock("@/lib/providers/payment/paykb", () => paykb);
vi.mock("@/lib/providers/payment/kbagency", () => kb);
vi.mock("@/lib/recovery/run", () => run);
vi.mock("@/lib/recovery/alerts", () => alerts);
vi.mock("@/lib/messaging/recovery-channel", () => channel);
vi.mock("@/lib/communication-service", () => comm);

const MIN = 60_000;

function mk(over: Partial<CheckoutRecord> = {}, ageMin = 5): CheckoutRecord {
  const at = new Date(Date.now() - ageMin * MIN).toISOString();
  return {
    reference: "R1", name: "Ana", phone: "244923000111", amount: 2499, entity: "modal", paymentReference: "R1",
    status: "pending", providerPayload: { flow: "modal" }, createdAt: at, updatedAt: at, ...over
  };
}

async function call(method: "GET" | "POST", auth?: string) {
  process.env = { ...ORIGINAL_ENV, CRON_SECRET: "cron_test" };
  vi.resetModules();
  const mod = await import("@/app/api/cron/recover-pending/route");
  const headers: Record<string, string> = auth ? { authorization: auth } : {};
  const req = new NextRequest("http://localhost/api/cron/recover-pending", { method, headers });
  return mod[method](req);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  finalize.isModalFlow.mockImplementation((c: CheckoutRecord) => (c.providerPayload as { flow?: string })?.flow === "modal");
  finalize.finalizePaidCheckout.mockResolvedValue("paid");
  storage.listCheckoutsSince.mockResolvedValue([]);
  storage.updateCheckoutStatus.mockResolvedValue(true);
  storage.getPaidCheckoutsNeedingConfirmation.mockResolvedValue([]);
  storage.getPaymentFlowSettings.mockResolvedValue({ paymentFlow: "modal", humanCloseEnabled: false });
  paykb.getPaykbStatus.mockResolvedValue({ mode: "live", status: "pending", amount: null, raw: {} });
  kb.getChargeStatus.mockResolvedValue({ mode: "live", status: "pending", raw: {} });
  run.runRecovery.mockResolvedValue({ queued: 0, skipped: {} });
  alerts.sendHumanCloseAlert.mockResolvedValue(true);
  alerts.sendChannelDownAlert.mockResolvedValue(true);
  channel.channelHealth.mockResolvedValue({ connected: null });
  comm.sendOrderConfirmation.mockResolvedValue(true);
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("cron recover-pending", () => {
  it("sem o secret → 401 e nada corre (GET e POST)", async () => {
    expect((await call("GET")).status).toBe(401);
    expect((await call("POST", "Bearer errado")).status).toBe(401);
    expect(run.runRecovery).not.toHaveBeenCalled();
    expect(storage.listCheckoutsSince).not.toHaveBeenCalled();
  });

  it("checkout modal pending que a PayKB dá como paid → finalizePaidCheckout 1 vez", async () => {
    const c = mk();
    storage.listCheckoutsSince.mockImplementation(async (q: { statuses: string[] }) =>
      q.statuses.length === 1 && q.statuses[0] === "pending" ? [c] : []
    );
    paykb.getPaykbStatus.mockResolvedValue({ mode: "live", status: "paid", amount: 2499, raw: { status: "paid" } });

    const res = await call("POST", "Bearer cron_test");
    expect(res.status).toBe(200);
    expect(paykb.getPaykbStatus).toHaveBeenCalledWith("R1");
    expect(kb.getChargeStatus).not.toHaveBeenCalled();
    expect(finalize.finalizePaidCheckout).toHaveBeenCalledTimes(1);
    expect(finalize.finalizePaidCheckout).toHaveBeenCalledWith(c, { status: "paid" });
    expect(run.runRecovery).toHaveBeenCalledTimes(1);
  });

  it("legado → getChargeStatus; failed → updateCheckoutStatus failed; referência >24 h expira sem chamar a KB", async () => {
    const legacy = mk({ reference: "L1", entity: "12345", providerPayload: {} });
    const old = mk({ reference: "L2", entity: "12345", providerPayload: {} }, 25 * 60);
    storage.listCheckoutsSince.mockImplementation(async (q: { statuses: string[] }) =>
      q.statuses.length === 1 ? [legacy, old] : []
    );
    kb.getChargeStatus.mockResolvedValue({ mode: "live", status: "failed", raw: { status: "failed" } });

    await call("GET", "Bearer cron_test");
    expect(kb.getChargeStatus).toHaveBeenCalledTimes(1);
    expect(kb.getChargeStatus).toHaveBeenCalledWith("L1");
    expect(storage.updateCheckoutStatus).toHaveBeenCalledWith("L1", "failed", { status: "failed" });
    expect(storage.updateCheckoutStatus).toHaveBeenCalledWith("L2", "failed", expect.objectContaining({ reason: "Reference expired" }));
  });

  it("reconcilia no máximo 15 checkouts por execução", async () => {
    const list = Array.from({ length: 20 }, (_, i) => mk({ reference: `R${i}` }));
    storage.listCheckoutsSince.mockImplementation(async (q: { statuses: string[] }) => (q.statuses.length === 1 ? list : []));
    await call("POST", "Bearer cron_test");
    expect(paykb.getPaykbStatus).toHaveBeenCalledTimes(15);
  });

  it("alerta humano só para modal pending há ≥ 3 min, com o interruptor ligado", async () => {
    storage.getPaymentFlowSettings.mockResolvedValue({ paymentFlow: "modal", humanCloseEnabled: true });
    const due = mk({ reference: "H1" }, 4);
    const tooNew = mk({ reference: "H2" }, 1);
    const legacy = mk({ reference: "H3", providerPayload: {} }, 4);
    storage.listCheckoutsSince.mockImplementation(async (q: { statuses: string[] }) =>
      q.statuses.length === 1 ? [due, tooNew, legacy] : []
    );
    await call("POST", "Bearer cron_test");
    expect(alerts.sendHumanCloseAlert).toHaveBeenCalledTimes(1);
    expect(alerts.sendHumanCloseAlert.mock.calls[0][0].reference).toBe("H1");
  });

  it("canal desligado → alerta e recuperação saltada; ligado ou sem Baileys → nada", async () => {
    channel.channelHealth.mockResolvedValue({ connected: false });
    const res = await call("POST", "Bearer cron_test");
    expect(alerts.sendChannelDownAlert).toHaveBeenCalledTimes(1);
    expect(run.runRecovery).not.toHaveBeenCalled();
    expect((await res.json()).recovery).toEqual({ skipped: "channel_down" });

    alerts.sendChannelDownAlert.mockClear();
    channel.channelHealth.mockResolvedValue({ connected: null });
    await call("POST", "Bearer cron_test");
    expect(alerts.sendChannelDownAlert).not.toHaveBeenCalled();
    expect(run.runRecovery).toHaveBeenCalledTimes(1);
  });

  it("mantém o reenvio de confirmações", async () => {
    storage.getPaidCheckoutsNeedingConfirmation.mockResolvedValue([mk({ reference: "P1", status: "paid" })]);
    const res = await call("POST", "Bearer cron_test");
    expect(comm.sendOrderConfirmation).toHaveBeenCalledWith("244923000111", "Ana", { reference: "P1", trigger: "auto" });
    expect((await res.json()).confirmationsResent).toBe(1);
  });
});
