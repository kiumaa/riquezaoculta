import { beforeEach, describe, expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({
  getCommunicationLogs: vi.fn(),
  getOptOutStatus: vi.fn(),
  hasPaidCheckoutSince: vi.fn(),
  insertCommunicationLog: vi.fn(),
  listCheckoutsSince: vi.fn(),
  listCommunicationLogsSince: vi.fn(),
  listOptOuts: vi.fn()
}));
const ch = vi.hoisted(() => ({ centralConfig: vi.fn(), sendMessage: vi.fn() }));
vi.mock("@/lib/storage", () => st);
vi.mock("@/lib/messaging/recovery-channel", () => ch);
vi.mock("@/lib/recovery/resume-token", () => ({ resumeLink: vi.fn(async (ref: string) => `https://site.test/checkout/retomar/${ref}`) }));

import { listFollowupQueue, previewFollowup, sendFollowup } from "@/lib/messaging/followup-service";
import type { CheckoutRecord } from "@/lib/types";

const NOW = new Date("2026-12-15T15:00:00Z");
const checkout = (over: Partial<CheckoutRecord> = {}): CheckoutRecord => ({
  reference: "ROV2-A",
  name: "Ana Maria",
  phone: "244923000111",
  amount: 2999,
  entity: "express",
  paymentReference: "",
  status: "pending",
  providerPayload: { catalog: "v2", product: "ebook", whatsappConsent: { aceitou: true, em: "x", texto: "y" } },
  createdAt: "2026-12-15T12:00:00Z",
  updatedAt: "2026-12-15T12:00:00Z",
  ...over
});

beforeEach(() => {
  vi.clearAllMocks();
  st.getCommunicationLogs.mockResolvedValue([]);
  st.getOptOutStatus.mockResolvedValue("not_opted_out");
  st.hasPaidCheckoutSince.mockResolvedValue(false);
  ch.centralConfig.mockReturnValue({ base: "https://central.test", key: "k" });
  ch.sendMessage.mockResolvedValue({ ok: true, channel: "central", queued: true });
});

describe("previewFollowup", () => {
  it("propõe o texto com o nome e o link de retoma", async () => {
    const p = await previewFollowup(checkout(), NOW);
    expect(p.block).toBeNull();
    expect(p.consent).toBe(true);
    expect(p.text).toContain("Olá Ana,");
    expect(p.text).toContain("https://site.test/checkout/retomar/ROV2-A");
  });
});

describe("sendFollowup", () => {
  it("envia pela Central com id por compra e dia, e regista na cronologia", async () => {
    const r = await sendFollowup(checkout(), "Olá Ana, o teu pagamento ficou a meio.", NOW);
    expect(r).toMatchObject({ sent: true, state: "na_fila" });
    expect(ch.sendMessage).toHaveBeenCalledWith({
      phone: "244923000111",
      text: "Olá Ana, o teu pagamento ficou a meio.",
      dedupeKey: "followup:ROV2-A:2026-12-15"
    });
    expect(st.insertCommunicationLog).toHaveBeenCalledWith(
      expect.objectContaining({ reference: "ROV2-A", type: "followup", status: "queued", trigger: "manual", failureReason: null })
    );
  });

  it("quem já pagou não recebe nada", async () => {
    st.hasPaidCheckoutSince.mockResolvedValue(true);
    const r = await sendFollowup(checkout(), "texto qualquer", NOW);
    expect(r).toMatchObject({ sent: false, state: "bloqueado" });
    expect(ch.sendMessage).not.toHaveBeenCalled();
    expect(st.insertCommunicationLog).not.toHaveBeenCalled();
  });

  it("sem consentimento e com um follow-up anterior: não envia o segundo", async () => {
    st.getCommunicationLogs.mockResolvedValue([
      { id: 1, phone: "244923000111", type: "followup", channel: "whatsapp", status: "queued", trigger: "manual", createdAt: "2026-12-12T10:00:00Z" }
    ]);
    const r = await sendFollowup(checkout({ providerPayload: { catalog: "v2" } }), "texto qualquer", NOW);
    expect(r).toMatchObject({ sent: false, state: "bloqueado" });
    expect(ch.sendMessage).not.toHaveBeenCalled();
  });

  it("um envio falhado antes não conta como follow-up", async () => {
    st.getCommunicationLogs.mockResolvedValue([
      { id: 1, phone: "244923000111", type: "followup", channel: "whatsapp", status: "failed", trigger: "manual", createdAt: "2026-12-15T10:00:00Z" }
    ]);
    const r = await sendFollowup(checkout(), "texto qualquer", NOW);
    expect(r.sent).toBe(true);
  });

  it("sem quota: fica na fila da Central e conta como enviado", async () => {
    ch.sendMessage.mockResolvedValue({ ok: false, channel: "central", queued: false, error: "sem_quota" });
    const r = await sendFollowup(checkout(), "texto qualquer", NOW);
    expect(r).toMatchObject({ sent: true, state: "sem_quota" });
    expect(st.insertCommunicationLog).toHaveBeenCalledWith(expect.objectContaining({ status: "queued", failureReason: "sem_quota" }));
  });

  it("número sem WhatsApp: falha registada com o código da Central", async () => {
    ch.sendMessage.mockResolvedValue({ ok: false, channel: "central", queued: false, error: "HTTP 409 nao_contactar" });
    const r = await sendFollowup(checkout(), "texto qualquer", NOW);
    expect(r).toMatchObject({ sent: false, state: "nao_contactar" });
    expect(st.insertCommunicationLog).toHaveBeenCalledWith(expect.objectContaining({ status: "failed", failureReason: "HTTP 409 nao_contactar" }));
  });

  it("sem Central configurada não usa outro canal", async () => {
    ch.centralConfig.mockReturnValue(null);
    const r = await sendFollowup(checkout(), "texto qualquer", NOW);
    expect(r).toMatchObject({ sent: false, state: "erro" });
    expect(ch.sendMessage).not.toHaveBeenCalled();
  });
});

describe("listFollowupQueue", () => {
  it("uma linha por número (a compra mais recente) e sem quem já pagou", async () => {
    st.listCheckoutsSince.mockImplementation(async (q: { statuses: string[] }) =>
      q.statuses.includes("paid")
        ? [checkout({ reference: "P1", phone: "244911000000", status: "paid", updatedAt: "2026-12-15T13:00:00Z" })]
        : [
            checkout({ reference: "A2", createdAt: "2026-12-15T12:30:00Z" }),
            checkout({ reference: "A1", createdAt: "2026-12-15T11:00:00Z" }),
            checkout({ reference: "B1", phone: "244911000000", createdAt: "2026-12-15T11:30:00Z" })
          ]
    );
    st.listOptOuts.mockResolvedValue([]);
    st.listCommunicationLogsSince.mockResolvedValue([]);

    const rows = await listFollowupQueue(NOW);
    expect(rows.map(r => r.reference)).toEqual(["A2"]);
    expect(rows[0].block).toBeNull();
  });

  it("mostra o motivo quando a pessoa pediu para não receber", async () => {
    st.listCheckoutsSince.mockImplementation(async (q: { statuses: string[] }) => (q.statuses.includes("paid") ? [] : [checkout()]));
    st.listOptOuts.mockResolvedValue([{ phone: "244923000111", reason: null, createdAt: "x" }]);
    st.listCommunicationLogsSince.mockResolvedValue([]);
    const rows = await listFollowupQueue(NOW);
    expect(rows[0].block?.code).toBe("bloqueado");
  });
});
