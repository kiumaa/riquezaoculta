import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// I3: todas as chamadas externas que o cron (30 s) pode fazer têm um timeout próprio.
const ORIGINAL_ENV = { ...process.env };

vi.mock("@/lib/storage", () => ({ getSettings: vi.fn(async () => ({ priceOriginal: 4500, pricePromo: 2499, priceQuiz: 1000, priceOrderBump: 999 })) }));

function setEnv(extra: Record<string, string>) {
  process.env = { ...ORIGINAL_ENV, ...extra };
  delete process.env.DATABASE_URL;
  vi.resetModules();
}

const fetchMock = vi.fn();
const signals = () => fetchMock.mock.calls.map(c => (c[1] as RequestInit | undefined)?.signal);

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  process.env = { ...ORIGINAL_ENV };
});

describe("timeouts das chamadas externas", () => {
  it("KB Ultra getChargeStatus usa AbortSignal", async () => {
    setEnv({ KB_AGENCY_API_KEY: "kb_test" });
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ status: "pending" })));
    const { getChargeStatus } = await import("@/lib/providers/payment/kbagency");
    await getChargeStatus("R1");
    expect(signals()[0]).toBeInstanceOf(AbortSignal);
  });

  it("KB Ultra getChargeStatus pendurado → pending (não fica à espera para sempre)", async () => {
    setEnv({ KB_AGENCY_API_KEY: "kb_test" });
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason)))
    );
    const { getChargeStatus } = await import("@/lib/providers/payment/kbagency");
    vi.useFakeTimers();
    try {
      const p = getChargeStatus("R1");
      await vi.advanceTimersByTimeAsync(8_000);
      expect((await p).status).toBe("pending");
    } finally {
      vi.useRealTimers();
    }
  });

  it("OpenWA: verificação do número e envio usam AbortSignal", async () => {
    setEnv({ OPENWA_API_URL: "https://openwa.test", OPENWA_API_KEY: "k", OPENWA_SESSION_ID: "s" });
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ exists: true })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ messageId: "m1" }), { status: 201 }));
    const { sendWhatsAppMessage } = await import("@/lib/whatsapp");
    expect((await sendWhatsAppMessage("923000111", "olá")).ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(signals().every(s => s instanceof AbortSignal)).toBe(true);
  });

  it("BulkGate usa AbortSignal", async () => {
    setEnv({ BULKGATE_APP_ID: "id", BULKGATE_APP_TOKEN: "tok" });
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ data: {} })));
    const { sendOrderConfirmationSms } = await import("@/lib/providers/sms/bulkgate");
    await sendOrderConfirmationSms("923000111", "Ana", "https://x/acesso?ref=R1");
    expect(signals()[0]).toBeInstanceOf(AbortSignal);
  });

  it("CAPI Purchase e Lead usam AbortSignal", async () => {
    setEnv({ FACEBOOK_PIXEL_ID: "px", FACEBOOK_ACCESS_TOKEN: "fb_test" });
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ ok: true })));
    const { sendFBConversionPurchase, sendFBConversionLead } = await import("@/lib/capi");
    await sendFBConversionPurchase("Ana", "923000111", 2499, "R1");
    await sendFBConversionLead("Ana", "923000111");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(signals().every(s => s instanceof AbortSignal)).toBe(true);
  });

  it("PayKB getPaykbStatus aceita timeoutMs: pendurado → pending ao fim desse tempo", async () => {
    setEnv({ PAYKB_SECRET_KEY: "sk_test" });
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))))
    );
    const { getPaykbStatus } = await import("@/lib/providers/payment/paykb");
    vi.useFakeTimers();
    try {
      const p = getPaykbStatus("R1", { timeoutMs: 8_000 });
      await vi.advanceTimersByTimeAsync(8_000);
      expect((await p).status).toBe("pending");
    } finally {
      vi.useRealTimers();
    }
  });
});
