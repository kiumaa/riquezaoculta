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
const vipAddon = vi.hoisted(() => ({ grantVipForAddon: vi.fn(), confirmVipAddon: vi.fn() }));

vi.mock("@/lib/storage", () => storage);
vi.mock("@/lib/payment/finalize", () => finalize);
vi.mock("@/lib/providers/payment/paykb", () => paykb);
vi.mock("@/lib/providers/payment/kbagency", () => kb);
vi.mock("@/lib/recovery/run", () => run);
vi.mock("@/lib/recovery/alerts", () => alerts);
vi.mock("@/lib/messaging/recovery-channel", () => channel);
vi.mock("@/lib/communication-service", () => comm);
vi.mock("@/lib/payment/vip-addon", () => vipAddon);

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
  vipAddon.grantVipForAddon.mockResolvedValue(true);
  vipAddon.confirmVipAddon.mockResolvedValue(true);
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
    // I3: o cron consulta a PayKB com timeout curto (8 s) para caber nos 30 s.
    expect(paykb.getPaykbStatus).toHaveBeenCalledWith("R1", { timeoutMs: 8000 });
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

  it("reconcilia primeiro os checkouts devidos para recuperação, depois referências legadas, depois os mais recentes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T10:00:00+01:00")); // fora das horas de silêncio
    try {
      const newest = Array.from({ length: 19 }, (_, i) => mk({ reference: `N${i}` }, 1));
      const sentBoth = { recovery: { m10: new Date(Date.now() - 4 * 60 * MIN).toISOString(), h2: new Date(Date.now() - 60 * MIN).toISOString() } };
      const legacyRef = mk({ reference: "LEG", entity: "12345", providerPayload: sentBoth }, 5 * 60);
      const dueH2 = mk(
        { reference: "DUE", providerPayload: { flow: "modal", recovery: { m10: new Date(Date.now() - 140 * MIN).toISOString() } } },
        150
      );
      const list = [...newest, legacyRef, dueH2]; // mais recente primeiro: o devido é o mais antigo
      storage.listCheckoutsSince.mockImplementation(async (q: { statuses: string[] }) => (q.statuses.length === 1 ? list : []));
      await call("POST", "Bearer cron_test");
      expect(paykb.getPaykbStatus.mock.calls.length + kb.getChargeStatus.mock.calls.length).toBe(15);
      expect(paykb.getPaykbStatus).toHaveBeenCalledWith("DUE", { timeoutMs: 8000 });
      expect(kb.getChargeStatus).toHaveBeenCalledWith("LEG");
    } finally {
      vi.useRealTimers();
    }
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

  it("saúde do canal desconhecida/erro com Baileys → recuperação saltada (fail-closed)", async () => {
    channel.channelHealth.mockRejectedValue(new Error("boom"));
    await call("POST", "Bearer cron_test");
    expect(run.runRecovery).not.toHaveBeenCalled();

    channel.channelHealth.mockResolvedValue({ connected: true });
    await call("POST", "Bearer cron_test");
    expect(run.runRecovery).toHaveBeenCalledTimes(1);
  });

  it("reenvio de confirmações salta pagamentos com menos de 5 min (envio original em curso)", async () => {
    storage.getPaidCheckoutsNeedingConfirmation.mockResolvedValue([
      mk({ reference: "FRESH", status: "paid" }, 1),
      mk({ reference: "OLD", status: "paid" }, 10)
    ]);
    await call("POST", "Bearer cron_test");
    expect(comm.sendOrderConfirmation).toHaveBeenCalledTimes(1);
    expect(comm.sendOrderConfirmation.mock.calls[0][2]).toEqual({ reference: "OLD", trigger: "auto", productName: "Guia 1M em Uma Semana", vip: true });
  });

  it("grupo VIP avulso pago sem confirmação → repete a atribuição e reenvia o acesso com o link, sem a confirmação de compra", async () => {
    storage.getPaidCheckoutsNeedingConfirmation.mockResolvedValue([
      mk({ reference: "ADDON", status: "paid", providerPayload: { flow: "modal", catalog: "v2", product: "vip_addon", vipFor: "MAIN1", vipBump: false } }, 10)
    ]);
    const res = await call("POST", "Bearer cron_test");
    expect(vipAddon.grantVipForAddon).toHaveBeenCalledTimes(1);
    expect(vipAddon.confirmVipAddon).toHaveBeenCalledTimes(1);
    expect(comm.sendOrderConfirmation).not.toHaveBeenCalled();
    expect((await res.json()).confirmationsResent).toBe(1);
  });

  it("mantém o reenvio de confirmações", async () => {
    storage.getPaidCheckoutsNeedingConfirmation.mockResolvedValue([mk({ reference: "P1", status: "paid" }, 10)]);
    const res = await call("POST", "Bearer cron_test");
    expect(comm.sendOrderConfirmation).toHaveBeenCalledWith("244923000111", "Ana", { reference: "P1", trigger: "auto", productName: "Guia 1M em Uma Semana", vip: true });
    expect((await res.json()).confirmationsResent).toBe(1);
  });

  describe("modal: failed da PayKB não é final (C1)", () => {
    const byStatus = (pending: CheckoutRecord[], failed: CheckoutRecord[]) =>
      storage.listCheckoutsSince.mockImplementation(async (q: { statuses: string[] }) =>
        q.statuses.length === 1 && q.statuses[0] === "pending" ? pending : q.statuses.length === 1 && q.statuses[0] === "failed" ? failed : []
      );

    it("modal pending recente + PayKB failed → fica pending com lastProviderStatus", async () => {
      byStatus([mk()], []);
      paykb.getPaykbStatus.mockResolvedValue({ mode: "live", status: "failed", amount: null, raw: { status: "failed" } });
      const res = await call("POST", "Bearer cron_test");
      expect(storage.updateCheckoutStatus).toHaveBeenCalledWith("R1", "pending", expect.objectContaining({ lastProviderStatus: "failed" }));
      expect(storage.updateCheckoutStatus).not.toHaveBeenCalledWith("R1", "failed", expect.anything());
      expect((await res.json()).reconciliation.outcomes).toEqual({ provider_failed: 1 });
    });

    it("modal pending + PayKB expired, ou com mais de 60 min → failed", async () => {
      byStatus([mk({ reference: "EXP" }), mk({ reference: "OLD" }, 61)], []);
      paykb.getPaykbStatus.mockImplementation(async (ref: string) =>
        ref === "EXP"
          ? { mode: "live", status: "failed", amount: null, raw: { status: "expired" } }
          : { mode: "live", status: "failed", amount: null, raw: { status: "failed" } }
      );
      await call("POST", "Bearer cron_test");
      expect(storage.updateCheckoutStatus).toHaveBeenCalledWith("EXP", "failed", { status: "expired" });
      expect(storage.updateCheckoutStatus).toHaveBeenCalledWith("OLD", "failed", { status: "failed" });
    });

    it("modal failed das últimas 24 h é reconciliado (pago depois de falhar → finaliza); amount_mismatch e legado não", async () => {
      const failedModal = mk({ reference: "FM", status: "failed" }, 90);
      const mismatch = mk({ reference: "MM", status: "failed", providerPayload: { flow: "modal", reason: "amount_mismatch" } }, 30);
      const failedLegacy = mk({ reference: "FL", status: "failed", entity: "12345", providerPayload: {} }, 30);
      byStatus([], [failedModal, mismatch, failedLegacy]);
      paykb.getPaykbStatus.mockResolvedValue({ mode: "live", status: "paid", amount: 2499, raw: { status: "paid" } });
      await call("POST", "Bearer cron_test");
      expect(paykb.getPaykbStatus).toHaveBeenCalledTimes(1);
      expect(paykb.getPaykbStatus.mock.calls[0][0]).toBe("FM");
      expect(kb.getChargeStatus).not.toHaveBeenCalled();
      expect(finalize.finalizePaidCheckout).toHaveBeenCalledWith(failedModal, { status: "paid" });
      expect(storage.listCheckoutsSince).toHaveBeenCalledWith(expect.objectContaining({ statuses: ["failed"] }));
    });

    it("modal failed: PayKB continua failed → nada é escrito", async () => {
      byStatus([], [mk({ reference: "FM", status: "failed" }, 30)]);
      paykb.getPaykbStatus.mockResolvedValue({ mode: "live", status: "failed", amount: null, raw: { status: "failed" } });
      await call("POST", "Bearer cron_test");
      expect(storage.updateCheckoutStatus).not.toHaveBeenCalled();
    });

    it("modal failed entra no orçamento de 15, depois dos devidos para recuperação e antes dos pendentes recentes", async () => {
      const newest = Array.from({ length: 20 }, (_, i) => mk({ reference: `N${i}` }, 1));
      byStatus(newest, [mk({ reference: "FM", status: "failed" }, 90)]);
      await call("POST", "Bearer cron_test");
      expect(paykb.getPaykbStatus).toHaveBeenCalledTimes(15);
      expect(paykb.getPaykbStatus.mock.calls[0][0]).toBe("FM");
    });
  });

  describe("orçamento de 30 s (I3)", () => {
    it("exporta maxDuration = 30", async () => {
      vi.resetModules();
      const mod = await import("@/app/api/cron/recover-pending/route");
      expect(mod.maxDuration).toBe(30);
    });

    it("reenvio de confirmações: não começa envios novos depois de ~20 s desde o início", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-11T10:00:00+01:00"));
      try {
        storage.getPaidCheckoutsNeedingConfirmation.mockResolvedValue([
          mk({ reference: "P1", status: "paid" }, 10),
          mk({ reference: "P2", status: "paid" }, 10),
          mk({ reference: "P3", status: "paid" }, 10)
        ]);
        // Cada envio "demora" 11 s: P1 (t=0) e P2 (t=11 s) começam; P3 (t=22 s) já não.
        comm.sendOrderConfirmation.mockImplementation(async () => {
          vi.setSystemTime(new Date(Date.now() + 11_000));
          return true;
        });
        await call("POST", "Bearer cron_test");
        expect(comm.sendOrderConfirmation.mock.calls.map(c => c[2].reference)).toEqual(["P1", "P2"]);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
