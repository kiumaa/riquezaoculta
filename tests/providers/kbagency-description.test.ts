import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ORIGINAL_ENV = { ...process.env };
const fetchMock = vi.fn();

beforeEach(() => {
  process.env = { ...ORIGINAL_ENV, KB_AGENCY_API_KEY: "kb_test" };
  delete process.env.DATABASE_URL;
  vi.resetModules();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ success: true })));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  process.env = { ...ORIGINAL_ENV };
});

describe("descrição da cobrança Express", () => {
  it("por omissão usa o produto principal do catálogo atual", async () => {
    const { createExpressCharge } = await import("@/lib/providers/payment/kbagency");
    await createExpressCharge({ phone: "923000000", amount: 2499, reference: "R1" });
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.description).toBe("Riqueza Oculta: O Método");
    expect(body.amount).toBe(2499);
  });

  it("aceita uma descrição explícita", async () => {
    const { createExpressCharge } = await import("@/lib/providers/payment/kbagency");
    await createExpressCharge({ phone: "923000000", amount: 1, reference: "R2", description: "X" });
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string).description).toBe("X");
  });
});
