import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckoutRecord } from "@/lib/types";

const storage = vi.hoisted(() => ({
  getSettings: vi.fn(),
  insertCheckout: vi.fn(),
  findCheckout: vi.fn(),
  updateCheckoutStatus: vi.fn(),
  insertFunnelEvent: vi.fn(),
  findRecentPendingModalCheckout: vi.fn()
}));
const paykb = vi.hoisted(() => ({ createModalCharge: vi.fn() }));
vi.mock("@/lib/storage", () => storage);
vi.mock("@/lib/providers/payment/paykb", () => paykb);

const fetchMock = vi.fn();
const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  process.env = { ...ORIGINAL_ENV, WHATSAPP_CENTRAL_KEY: "cen_teste", JWT_SECRET: "test-secret", NEXT_PUBLIC_APP_URL: "https://riquezaoculta.vercel.app" };
  delete process.env.WHATSAPP_CENTRAL_URL;
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response(JSON.stringify({ ok: true, automacoes: [] }), { status: 202 }));
  vi.stubGlobal("fetch", fetchMock);
  storage.getSettings.mockResolvedValue({ priceOriginal: 5000, pricePromo: 2999, priceQuiz: 1000, priceOrderBump: 999, priceVipBump: 999 });
  storage.insertCheckout.mockResolvedValue(undefined);
  storage.updateCheckoutStatus.mockResolvedValue(true);
  storage.insertFunnelEvent.mockResolvedValue(undefined);
  storage.findCheckout.mockResolvedValue(null);
  storage.findRecentPendingModalCheckout.mockResolvedValue(null);
  paykb.createModalCharge.mockResolvedValue({ mode: "live", modalUrl: "https://pay.kbagency.me/m/new", raw: { id: 1 } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  process.env = { ...ORIGINAL_ENV };
});

const centralCalls = () => fetchMock.mock.calls.filter(c => String(c[0]).endsWith("/eventos"));
const sent = (i = 0) => JSON.parse((centralCalls()[i][1] as RequestInit).body as string);
const base = { name: "Ana Silva", phone: "923 000 000", product: "ebook" as const, orderBump: false };

describe("sendCentralEvent", () => {
  it("manda o evento com a chave no cabeçalho, telefone com 244 e só o primeiro nome", async () => {
    const { sendCentralEvent } = await import("@/lib/messaging/central-events");
    expect(await sendCentralEvent({ evento: "comprou", telefone: "923 000 000", nome: "Ana Silva", id: "ROV2-A" })).toBe(true);
    const [url, init] = centralCalls()[0] as [string, RequestInit];
    expect(url).toBe("https://suporte.srv1579312.hstgr.cloud/api/v1/eventos");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer cen_teste");
    expect(sent()).toEqual({ evento: "comprou", telefone: "244923000000", nome: "Ana", id: "ROV2-A" });
  });

  it("um nome com link ou números não vai para a Central", async () => {
    const { sendCentralEvent } = await import("@/lib/messaging/central-events");
    await sendCentralEvent({ evento: "comprou", telefone: "923000000", nome: "visita.evil.co/x Ana", id: "R" });
    expect(sent()).not.toHaveProperty("nome");
  });

  it("sem a Central configurada não faz nada", async () => {
    delete process.env.WHATSAPP_CENTRAL_KEY;
    const { sendCentralEvent } = await import("@/lib/messaging/central-events");
    expect(await sendCentralEvent({ evento: "comprou", telefone: "923000000", id: "R" })).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("recusa ou falha de rede devolvem false sem lançar", async () => {
    const { sendCentralEvent } = await import("@/lib/messaging/central-events");
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ codigo: "sem_consentimento" }), { status: 422 }));
    expect(await sendCentralEvent({ evento: "compra_a_meio", telefone: "923000000", id: "R" })).toBe(false);
    fetchMock.mockImplementationOnce(async () => { throw new Error("rede"); });
    expect(await sendCentralEvent({ evento: "compra_a_meio", telefone: "923000000", id: "R" })).toBe(false);
  });
});

describe("compra a meio na cobrança", () => {
  it("com a caixa marcada: grava o consentimento com data e texto e avisa compra_a_meio com link de retoma", async () => {
    const { createOrReuseModalCharge } = await import("@/lib/payment/charge-service");
    const { WHATSAPP_CONSENT_TEXT } = await import("@/lib/messaging/consent");
    const r = await createOrReuseModalCharge({ ...base, whatsappConsent: true }, { ownedRefs: [] });
    const rec = storage.insertCheckout.mock.calls[0][0];
    expect(rec.providerPayload.whatsappConsent).toMatchObject({ aceitou: true, texto: WHATSAPP_CONSENT_TEXT });
    expect(Date.parse(rec.providerPayload.whatsappConsent.em)).not.toBeNaN();

    await vi.waitFor(() => expect(centralCalls()).toHaveLength(1));
    const body = sent();
    expect(body).toMatchObject({ evento: "compra_a_meio", telefone: "244923000000", nome: "Ana", aceitou: true, id: expect.stringMatching(/^compra_a_meio:244923000000:\d{4}-\d{2}-\d{2}$/) });
    expect(body.dados).toMatchObject({ produto: "Riqueza Oculta: O Método", valor: "2.999 Kz", referencia: r.reference });
    expect(body.dados.link).toMatch(/^https:\/\/riquezaoculta\.vercel\.app\/checkout\/retomar\/.+/);
  });

  it("o mesmo número no mesmo dia leva o mesmo id: a Central só começa uma recuperação", async () => {
    const { createOrReuseModalCharge } = await import("@/lib/payment/charge-service");
    await createOrReuseModalCharge({ ...base, whatsappConsent: true }, { ownedRefs: [] });
    await createOrReuseModalCharge({ ...base, name: "Outro Nome", whatsappConsent: true }, { ownedRefs: [] });
    await vi.waitFor(() => expect(centralCalls()).toHaveLength(2));
    expect(sent(0).id).toBe(sent(1).id);
  });

  it("sem a caixa marcada: não grava consentimento nem avisa a Central", async () => {
    const { createOrReuseModalCharge } = await import("@/lib/payment/charge-service");
    await createOrReuseModalCharge(base, { ownedRefs: [] });
    expect(storage.insertCheckout.mock.calls[0][0].providerPayload).not.toHaveProperty("whatsappConsent");
    await new Promise(r => setTimeout(r, 20));
    expect(centralCalls()).toHaveLength(0);
  });

  it("cobrança reutilizada não volta a avisar", async () => {
    const owned = "ROV2-OLD";
    const prev: CheckoutRecord = {
      reference: owned, name: "Ana Silva", phone: "244923000000", amount: 2999, entity: "modal", paymentReference: owned, status: "pending",
      providerPayload: { flow: "modal", catalog: "v2", product: "ebook", orderBump: false, modalUrl: "https://pay.kbagency.me/m/old" },
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    storage.findRecentPendingModalCheckout.mockResolvedValue(prev);
    const { createOrReuseModalCharge } = await import("@/lib/payment/charge-service");
    const r = await createOrReuseModalCharge({ ...base, whatsappConsent: true }, { ownedRefs: [owned] });
    expect(r.reused).toBe(true);
    await new Promise(r => setTimeout(r, 20));
    expect(centralCalls()).toHaveLength(0);
  });
});
