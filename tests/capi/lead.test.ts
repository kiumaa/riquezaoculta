import { createHash } from "crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ORIGINAL_ENV = { ...process.env };
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const fetchMock = vi.fn();
let errorSpy: ReturnType<typeof vi.spyOn>;

vi.mock("@/lib/storage", () => ({
  getSettings: vi.fn(async () => ({ priceOriginal: 4500, pricePromo: 2499, priceQuiz: 1000, priceOrderBump: 999 })),
  insertLead: vi.fn(async () => {})
}));

beforeEach(() => {
  process.env = { ...ORIGINAL_ENV, FACEBOOK_PIXEL_ID: "px", FACEBOOK_ACCESS_TOKEN: "fb_test" };
  delete process.env.DATABASE_URL;
  vi.resetModules();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response(JSON.stringify({ events_received: 1 })));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "log").mockImplementation(() => {});
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  process.env = { ...ORIGINAL_ENV };
});

const sentEvent = () => JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string).data[0];
const REJECTED = () => new Response(JSON.stringify({ error: { message: "Unsupported post request", code: 100, error_subcode: 33 } }), { status: 400 });

describe("CAPI: recusas da Meta", () => {
  it("Lead e Purchase recusados ficam registados como erro, sem o token", async () => {
    fetchMock.mockImplementation(async () => REJECTED());
    const { sendFBConversionLead, sendFBConversionPurchase } = await import("@/lib/capi");
    await sendFBConversionLead("Ana", "244923000111");
    await sendFBConversionPurchase("Ana", "244923000111", 2999, "R1");
    const logged = errorSpy.mock.calls.map((c: unknown[]) => JSON.stringify(c));
    expect(logged.filter((l: string) => l.includes("recusado"))).toHaveLength(2);
    expect(logged.join()).not.toContain("fb_test");
  });

  it("evento aceite não regista erro", async () => {
    const { sendFBConversionLead } = await import("@/lib/capi");
    await sendFBConversionLead("Ana", "244923000111");
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

describe("POST /api/leads → CAPI Lead", () => {
  const post = async (body: Record<string, unknown>) => {
    const { POST } = await import("@/app/api/leads/route");
    const { NextRequest } = await import("next/server");
    return POST(
      new NextRequest("https://x.test/api/leads", {
        method: "POST",
        headers: { "x-forwarded-for": "41.1.1.1, 10.0.0.1", "user-agent": "UA-teste", referer: "https://x.test/diagnostico/contacto" },
        body: JSON.stringify({ name: "Ana Silva", phone: "923000111", source: "diagnostico", ...body })
      })
    );
  };

  it("envia telefone com hash, fbp, fbc, IP e browser, com o eventId do pixel", async () => {
    const res = await post({ eventId: "lead_1", fbp: "fb.1.1.2", fbc: "fb.1.1.clique" });
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const event = sentEvent();
    expect(event).toMatchObject({ event_name: "Lead", event_id: "lead_1", action_source: "website" });
    expect(event.user_data).toMatchObject({
      ph: [sha("244923000111")],
      fn: [sha("ana")],
      fbp: "fb.1.1.2",
      fbc: "fb.1.1.clique",
      client_ip_address: "41.1.1.1",
      client_user_agent: "UA-teste"
    });
  });

  it("um fbc inválido é ignorado e o lead é aceite na mesma", async () => {
    const res = await post({ fbc: "x".repeat(5000), fbp: 12 });
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(sentEvent().user_data).not.toHaveProperty("fbc");
    expect(sentEvent().user_data).not.toHaveProperty("fbp");
  });

  it("um fbc inválido nunca recusa um pagamento", async () => {
    const { chargeBodySchema } = await import("@/lib/payment/charge-service");
    const base = { name: "Ana Silva", phone: "923000111", product: "ebook", orderBump: false };
    const ok = chargeBodySchema.safeParse(base);
    const long = chargeBodySchema.safeParse({ ...base, fbc: "x".repeat(5000) });
    expect(ok.success).toBe(true);
    expect(long.success && long.data.fbc).toBe(undefined);
    expect(long.success).toBe(true);
  });

  it("continua a aceitar leads sem fbp/fbc", async () => {
    const res = await post({});
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(sentEvent().user_data).not.toHaveProperty("fbc");
  });
});
