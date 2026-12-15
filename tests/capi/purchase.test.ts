import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ORIGINAL_ENV = { ...process.env };
const fetchMock = vi.fn();

const storage = vi.hoisted(() => ({
  getSettings: vi.fn(async () => ({ priceOriginal: 5000, pricePromo: 2999, priceQuiz: 1000, priceOrderBump: 999 })),
  markCapiPurchase: vi.fn(async () => {}),
  listCapiPurchaseRetries: vi.fn(async () => [] as unknown[])
}));
vi.mock("@/lib/storage", () => storage);

beforeEach(() => {
  process.env = { ...ORIGINAL_ENV, FACEBOOK_PIXEL_ID: "px", FACEBOOK_ACCESS_TOKEN: "fb_test" };
  delete process.env.DATABASE_URL;
  delete process.env.META_GRAPH_VERSION;
  delete process.env.META_TEST_EVENT_CODE;
  delete process.env.META_TEST_PHONES;
  vi.resetModules();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response(JSON.stringify({ events_received: 1 })));
  vi.stubGlobal("fetch", fetchMock);
  storage.markCapiPurchase.mockClear();
  storage.listCapiPurchaseRetries.mockReset();
  storage.listCapiPurchaseRetries.mockResolvedValue([]);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  process.env = { ...ORIGINAL_ENV };
});

const call = (i = 0) => fetchMock.mock.calls[i] as [string, RequestInit];
const body = (i = 0) => JSON.parse(call(i)[1].body as string);

describe("CAPI: pedido à Meta", () => {
  it("a chave vai no cabeçalho, nunca no endereço, e usa v25.0 por defeito", async () => {
    const { sendFBConversionPurchase } = await import("@/lib/capi");
    await sendFBConversionPurchase("Ana", "244923000111", 2999, "R1");
    const [url, init] = call();
    expect(url).toBe("https://graph.facebook.com/v25.0/px/events");
    expect(url).not.toContain("fb_test");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer fb_test");
  });

  it("META_GRAPH_VERSION muda a versão; um valor mal escrito volta à de defeito", async () => {
    process.env.META_GRAPH_VERSION = "v26.0";
    let capi = await import("@/lib/capi");
    expect(capi.graphVersion()).toBe("v26.0");
    vi.resetModules();
    process.env.META_GRAPH_VERSION = "26";
    capi = await import("@/lib/capi");
    expect(capi.graphVersion()).toBe("v25.0");
  });

  it("devolve sent, failed ou skipped", async () => {
    const { sendFBConversionPurchase } = await import("@/lib/capi");
    expect(await sendFBConversionPurchase("Ana", "244923000111", 2999, "R1")).toBe("sent");
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ error: { code: 190 } }), { status: 400 }));
    expect(await sendFBConversionPurchase("Ana", "244923000111", 2999, "R1")).toBe("failed");
    fetchMock.mockImplementationOnce(async () => { throw new DOMException("t", "TimeoutError"); });
    expect(await sendFBConversionPurchase("Ana", "244923000111", 2999, "R1")).toBe("failed");
    delete process.env.FACEBOOK_ACCESS_TOKEN;
    vi.resetModules();
    const again = await import("@/lib/capi");
    expect(await again.sendFBConversionPurchase("Ana", "244923000111", 2999, "R1")).toBe("skipped");
  });

  it("event_time é a hora do pagamento, não a do envio", async () => {
    const { sendFBConversionPurchase } = await import("@/lib/capi");
    const paidAt = new Date(Date.now() - 3 * 3_600_000);
    await sendFBConversionPurchase("Ana", "244923000111", 2999, "R1", undefined, undefined, undefined, paidAt);
    expect(body().data[0]).toMatchObject({ event_id: "purchase_R1", event_time: Math.floor(paidAt.getTime() / 1000) });
  });
});

describe("CAPI: modo de teste por telefone", () => {
  it("só o telefone de teste leva test_event_code; os outros seguem como vendas reais", async () => {
    process.env.META_TEST_EVENT_CODE = "TEST123";
    process.env.META_TEST_PHONES = "923 000 111, 912345678";
    const { sendFBConversionPurchase, sendFBConversionLead, isMetaTestPhone } = await import("@/lib/capi");
    expect(isMetaTestPhone("244923000111")).toBe(true);
    expect(isMetaTestPhone("923000222")).toBe(false);

    await sendFBConversionPurchase("Kiuma", "244923000111", 2999, "R1");
    await sendFBConversionLead("Kiuma", "244912345678");
    await sendFBConversionPurchase("Ana", "244923000222", 2999, "R2");
    expect(body(0).test_event_code).toBe("TEST123");
    expect(body(1).test_event_code).toBe("TEST123");
    expect(body(2)).not.toHaveProperty("test_event_code");
  });

  it("sem código de teste nada fica marcado, mesmo com telefones definidos", async () => {
    process.env.META_TEST_PHONES = "923000111";
    const { sendFBConversionPurchase } = await import("@/lib/capi");
    await sendFBConversionPurchase("Kiuma", "244923000111", 2999, "R1");
    expect(body()).not.toHaveProperty("test_event_code");
  });
});

describe("Purchase: marca e repetição", () => {
  const checkout = (payload: Record<string, unknown> = {}) => ({
    reference: "R9",
    name: "Ana Silva",
    phone: "244923000111",
    amount: 2999,
    entity: "modal",
    paymentReference: "R9",
    status: "paid" as const,
    providerPayload: { flow: "modal", ...payload },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });

  it("grava sent ou failed com a hora do pagamento; sem configuração não grava", async () => {
    const { sendPurchaseAndMark } = await import("@/lib/payment/capi-purchase");
    const paidAt = new Date(Date.now() - 60_000);
    await sendPurchaseAndMark(checkout(), { paidAt, attempts: 1 });
    expect(storage.markCapiPurchase).toHaveBeenLastCalledWith("R9", expect.objectContaining({ purchase: "sent", paidAt: paidAt.toISOString(), attempts: 1 }));

    fetchMock.mockImplementationOnce(async () => new Response("{}", { status: 500 }));
    await sendPurchaseAndMark(checkout(), { paidAt, attempts: 1 });
    expect(storage.markCapiPurchase).toHaveBeenLastCalledWith("R9", expect.objectContaining({ purchase: "failed" }));

    storage.markCapiPurchase.mockClear();
    delete process.env.FACEBOOK_PIXEL_ID;
    vi.resetModules();
    const again = await import("@/lib/payment/capi-purchase");
    await again.sendPurchaseAndMark(checkout(), { paidAt, attempts: 1 });
    expect(storage.markCapiPurchase).not.toHaveBeenCalled();
  });

  it("a repetição usa o mesmo event_id, a hora original e conta mais uma tentativa", async () => {
    const paidAt = new Date(Date.now() - 2 * 3_600_000).toISOString();
    storage.listCapiPurchaseRetries.mockResolvedValue([checkout({ _capi: { purchase: "failed", paidAt, attempts: 2, lastAt: paidAt } })]);
    const { retryFailedCapiPurchases } = await import("@/lib/payment/capi-purchase");
    const result = await retryFailedCapiPurchases(Date.now() + 10_000);
    expect(result).toEqual({ sent: 1, failed: 0 });
    expect(body().data[0]).toMatchObject({ event_id: "purchase_R9", event_time: Math.floor(Date.parse(paidAt) / 1000) });
    expect(storage.markCapiPurchase).toHaveBeenCalledWith("R9", expect.objectContaining({ purchase: "sent", attempts: 3, paidAt }));
  });

  it("não repete fora do prazo nem pagamentos com mais de 7 dias", async () => {
    const old = new Date(Date.now() - 8 * 24 * 3_600_000).toISOString();
    storage.listCapiPurchaseRetries.mockResolvedValue([checkout({ _capi: { purchase: "failed", paidAt: old, attempts: 1, lastAt: old } })]);
    const { retryFailedCapiPurchases } = await import("@/lib/payment/capi-purchase");
    expect(await retryFailedCapiPurchases(Date.now() + 10_000)).toEqual({ sent: 0, failed: 0 });
    expect(await retryFailedCapiPurchases(Date.now() - 1)).toEqual({ sent: 0, failed: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
