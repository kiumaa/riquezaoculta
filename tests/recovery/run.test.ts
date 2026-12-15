import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckoutRecord, CommunicationLog } from "@/lib/types";

// Storage real (fallback JSON num directório temporário); só o canal, o token e o tempo são falsos.
vi.mock("@/lib/db", () => ({ db: null }));
vi.mock("@/lib/storage", async importOriginal => {
  const actual = await importOriginal<typeof import("@/lib/storage")>();
  return { ...actual, findCheckout: vi.fn(actual.findCheckout) };
});
const channel = vi.hoisted(() => ({ sendMessage: vi.fn(), channelHealth: vi.fn(), isBaileysConfigured: vi.fn() }));
vi.mock("@/lib/messaging/recovery-channel", () => channel);
const wa = vi.hoisted(() => ({ sendWhatsAppMessage: vi.fn() }));
vi.mock("@/lib/whatsapp", () => wa);
vi.mock("@/lib/recovery/resume-token", () => ({
  signResumeToken: vi.fn(async (ref: string) => `tok-${ref}`),
  resumeLink: vi.fn(async (ref: string) => `https://riquezaoculta.vercel.app/checkout/retomar/tok-${ref}`),
  verifyResumeToken: vi.fn()
}));

type Storage = typeof import("@/lib/storage");
type Run = typeof import("@/lib/recovery/run");
let storage: Storage;
let run: Run;
let tmp: string;
let file: string;

const L = (day: string, hm: string) => new Date(`${day}T${hm}:00+01:00`);
const NOW = L("2026-12-11", "09:12");
const CREATED = L("2026-12-11", "09:00");

function mk(over: Partial<CheckoutRecord> = {}): CheckoutRecord {
  return {
    reference: "R1",
    name: "Ana Maria",
    phone: "244923000111",
    amount: 2499,
    entity: "modal",
    paymentReference: "R1",
    status: "pending",
    providerPayload: { flow: "modal", product: "ebook", orderBump: false },
    createdAt: CREATED.toISOString(),
    updatedAt: CREATED.toISOString(),
    ...over
  };
}

function seed(data: { checkouts: CheckoutRecord[]; communicationLogs?: CommunicationLog[] }) {
  fs.writeFileSync(file, JSON.stringify({ leads: [], optOuts: [], funnelEvents: [], communicationLogs: [], ...data }));
}

function readData() {
  return JSON.parse(fs.readFileSync(file, "utf8")) as {
    checkouts: CheckoutRecord[];
    communicationLogs: CommunicationLog[];
    funnelEvents: { event: string; reference: string | null }[];
  };
}

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "recovery-run-"));
  fs.mkdirSync(path.join(tmp, "data"));
  file = path.join(tmp, "data", "runtime.json");
  vi.spyOn(process, "cwd").mockReturnValue(tmp);
  storage = await import("@/lib/storage");
  run = await import("@/lib/recovery/run");
});

afterAll(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  channel.sendMessage.mockReset();
  channel.sendMessage.mockResolvedValue({ ok: true, channel: "baileys", queued: true });
  channel.isBaileysConfigured.mockReset();
  channel.isBaileysConfigured.mockReturnValue(true);
  wa.sendWhatsAppMessage.mockReset();
  vi.mocked(storage.findCheckout).mockClear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

describe("runRecovery", () => {
  it("envio OK pelo Baileys → log queued, dedupeKey <ref>:m10, marca e evento", async () => {
    seed({ checkouts: [mk()] });
    const res = await run.runRecovery(NOW);

    expect(res.queued).toBe(1);
    expect(channel.sendMessage).toHaveBeenCalledTimes(1);
    const msg = channel.sendMessage.mock.calls[0][0];
    expect(msg.dedupeKey).toBe("R1:m10");
    expect(msg.phone).toBe("244923000111");
    expect(msg.text).toContain("/checkout/retomar/tok-R1");
    expect(msg.text).toContain("Ana");
    expect(msg.text).not.toContain("Maria");

    const data = readData();
    expect(data.communicationLogs).toHaveLength(1);
    expect(data.communicationLogs[0]).toMatchObject({
      reference: "R1",
      type: "recovery_10m",
      status: "queued",
      channel: "whatsapp",
      phone: "244923000111"
    });
    const payload = data.checkouts[0].providerPayload as { recovery?: { m10?: string }; flow?: string };
    expect(payload.recovery?.m10).toBe(NOW.toISOString());
    expect(payload.flow).toBe("modal");
    expect(data.checkouts[0].status).toBe("pending");
    expect(data.funnelEvents.map(e => e.event)).toEqual(["recovery_sent_m10"]);
  });

  it("checkouts do fluxo legado (referência/Express) nunca recebem recuperação", async () => {
    seed({
      checkouts: [
        mk({ reference: "LREF", phone: "244923000201", entity: "12345", providerPayload: { product: "ebook", orderBump: 0 } }),
        mk({ reference: "LEXP", phone: "244923000202", entity: "express", status: "failed", providerPayload: { method: "express", product: "ebook" } })
      ]
    });
    const res = await run.runRecovery(NOW);
    expect(channel.sendMessage).not.toHaveBeenCalled();
    expect(res.queued).toBe(0);
    expect(res.skipped.legacy_flow).toBe(2);
  });

  it("grupo VIP avulso por pagar nunca recebe recuperação (o link abriria o checkout do produto)", async () => {
    seed({
      checkouts: [
        mk({ reference: "ADDON", amount: 999, providerPayload: { flow: "modal", catalog: "v2", product: "vip_addon", vipFor: "MAIN1", orderBump: false, vipBump: false } })
      ]
    });
    const res = await run.runRecovery(NOW);
    expect(channel.sendMessage).not.toHaveBeenCalled();
    expect(res.queued).toBe(0);
    expect(res.skipped.vip_addon).toBe(1);
  });

  it("telefone cuja tentativa mais recente é legada → sem recuperação, mesmo com um modal anterior devido", async () => {
    seed({
      checkouts: [
        mk(),
        mk({ reference: "LNEW", entity: "12345", providerPayload: { product: "ebook" }, createdAt: L("2026-12-11", "09:01").toISOString() })
      ]
    });
    const res = await run.runRecovery(NOW);
    expect(channel.sendMessage).not.toHaveBeenCalled();
    expect(res.skipped.legacy_flow).toBe(1);
  });

  it("telefone bloqueado em formato +244 … → 0 envios", async () => {
    seed({ checkouts: [mk({ phone: "+244 923 000 111" })] });
    await storage.addOptOut("923000111", "SAIR");
    const res = await run.runRecovery(NOW);
    expect(channel.sendMessage).not.toHaveBeenCalled();
    expect(res.queued).toBe(0);
    expect(res.skipped.opted_out).toBe(1);
  });

  it("telefone com outro checkout paid → 0 envios", async () => {
    seed({
      checkouts: [
        mk(),
        mk({ reference: "P1", phone: "923000111", status: "paid", createdAt: L("2026-12-11", "08:00").toISOString(), updatedAt: L("2026-12-11", "09:05").toISOString() })
      ]
    });
    const res = await run.runRecovery(NOW);
    expect(channel.sendMessage).not.toHaveBeenCalled();
    expect(res.skipped.paid_other).toBe(1);
  });

  it("checkout que passa a paid na releitura → 0 envios", async () => {
    seed({ checkouts: [mk()] });
    vi.mocked(storage.findCheckout).mockResolvedValueOnce(mk({ status: "paid" }));
    const res = await run.runRecovery(NOW);
    expect(storage.findCheckout).toHaveBeenCalledWith("R1");
    expect(channel.sendMessage).not.toHaveBeenCalled();
    expect(res.skipped.paid_on_reread).toBe(1);
    expect(readData().communicationLogs).toHaveLength(0);
  });

  it("2 mensagens nos últimos 7 dias → 0 envios", async () => {
    const at = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
    const log = (id: number, createdAt: string): CommunicationLog => ({
      id, reference: "OLD", leadId: null, phone: "244923000111", type: "recovery_10m",
      channel: "whatsapp", status: "queued", trigger: "auto", createdAt
    });
    seed({ checkouts: [mk()], communicationLogs: [log(1, at(2)), log(2, at(6))] });
    const res = await run.runRecovery(NOW);
    expect(channel.sendMessage).not.toHaveBeenCalled();
    expect(res.skipped.weekly_cap).toBe(1);
  });

  it("15 candidatos elegíveis → exactamente 10 envios", async () => {
    const list = Array.from({ length: 15 }, (_, i) =>
      mk({ reference: `R${i}`, phone: `2449230001${String(i).padStart(2, "0")}` })
    );
    seed({ checkouts: list });
    const res = await run.runRecovery(NOW);
    expect(channel.sendMessage).toHaveBeenCalledTimes(10);
    expect(run.MAX_RECOVERY_PER_RUN).toBe(10);
    expect(res.skipped.run_limit).toBe(5);
    // O fallback JSON não é transaccional (só dev): as escritas concorrentes podem perder-se,
    // por isso aqui só se verifica o número de envios, não o registo de cada um.
  });

  it("vários checkouts do mesmo telefone (formatos diferentes) → só o mais recente", async () => {
    seed({
      checkouts: [
        mk({ reference: "OLD", phone: "923 000 111", createdAt: L("2026-12-11", "08:50").toISOString() }),
        mk({ reference: "NEW", phone: "+244923000111", createdAt: CREATED.toISOString() })
      ]
    });
    await run.runRecovery(NOW);
    expect(channel.sendMessage).toHaveBeenCalledTimes(1);
    expect(channel.sendMessage.mock.calls[0][0].dedupeKey).toBe("NEW:m10");
  });

  it("marcar h2 mantém m10 (merge raso do providerPayload)", async () => {
    const m10 = L("2026-12-12", "07:01").toISOString();
    const now = L("2026-12-12", "08:35");
    vi.setSystemTime(now);
    seed({
      checkouts: [mk({
        createdAt: L("2026-12-11", "22:50").toISOString(),
        providerPayload: { flow: "modal", product: "quiz", recovery: { m10 } }
      })]
    });
    const res = await run.runRecovery(now);
    expect(res.queued).toBe(1);
    expect(channel.sendMessage.mock.calls[0][0].dedupeKey).toBe("R1:h2");
    const payload = readData().checkouts[0].providerPayload as { recovery: Record<string, string>; product: string };
    expect(payload.recovery).toEqual({ m10, h2: now.toISOString() });
    expect(payload.product).toBe("quiz");
    expect(readData().communicationLogs[0]).toMatchObject({ type: "recovery_2h", status: "queued" });
  });

  it("falha do canal → log failed, sem marca", async () => {
    seed({ checkouts: [mk()] });
    channel.sendMessage.mockResolvedValue({ ok: false, channel: "baileys", queued: false, error: "HTTP 500" });
    const res = await run.runRecovery(NOW);
    expect(res.queued).toBe(0);
    const data = readData();
    expect(data.communicationLogs[0]).toMatchObject({ status: "failed", type: "recovery_10m", failureReason: "HTTP 500" });
    expect((data.checkouts[0].providerPayload as { recovery?: unknown }).recovery).toBeUndefined();
  });

  it("sem Baileys configurado → 0 envios, OpenWA nunca chamado (spec §7)", async () => {
    channel.isBaileysConfigured.mockReturnValue(false);
    seed({ checkouts: [mk()] });
    const res = await run.runRecovery(NOW);
    expect(res).toEqual({ queued: 0, skipped: { no_channel: 1 } });
    expect(channel.sendMessage).not.toHaveBeenCalled();
    expect(wa.sendWhatsAppMessage).not.toHaveBeenCalled();
    expect(readData().communicationLogs).toHaveLength(0);
  });

  it("ignora checkouts com valor divergente (cliente pagou)", async () => {
    seed({ checkouts: [mk({ status: "failed", providerPayload: { flow: "modal", reason: "amount_mismatch" } })] });
    const res = await run.runRecovery(NOW);
    expect(channel.sendMessage).not.toHaveBeenCalled();
    expect(res.skipped.amount_mismatch).toBe(1);
  });

  it("nome malicioso não entra na mensagem (envia sem nome)", async () => {
    seed({ checkouts: [mk({ name: "evil.co/x promo" })] });
    await run.runRecovery(NOW);
    const text = channel.sendMessage.mock.calls[0][0].text as string;
    expect(text).not.toContain("evil.co");
    expect(text).not.toContain("promo");
  });

  it("checkouts failed também recebem recuperação", async () => {
    seed({ checkouts: [mk({ status: "failed" })] });
    const res = await run.runRecovery(NOW);
    expect(res.queued).toBe(1);
    expect(readData().checkouts[0].status).toBe("failed");
  });
});
