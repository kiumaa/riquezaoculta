import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ORIGINAL_ENV = { ...process.env };

async function load(env: Record<string, string | undefined> = {}) {
  process.env = { ...ORIGINAL_ENV };
  delete process.env.PAYKB_SECRET_KEY;
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.resetModules();
  return import("@/lib/providers/payment/paykb");
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  process.env = { ...ORIGINAL_ENV };
});

describe("normalizePaykbStatus", () => {
  it.each([
    [{ status: "paid" }, "paid"],
    [{ paid: true }, "paid"],
    [{ is_paid: true }, "paid"],
    [{ status: "completed" }, "paid"],
    [{ status: "SUCCESS" }, "paid"],
    [{ status: "expired" }, "failed"],
    [{ status: "failed" }, "failed"],
    [{ status: "canceled" }, "failed"],
    [{ status: "weird" }, "pending"],
    [null, "pending"],
  ])("%j -> %s", async (raw, expected) => {
    const { normalizePaykbStatus } = await load({ PAYKB_SECRET_KEY: "sk_test" });
    expect(normalizePaykbStatus(raw).status).toBe(expected);
  });

  it("lê status e amount dentro de data", async () => {
    const { normalizePaykbStatus } = await load({ PAYKB_SECRET_KEY: "sk_test" });
    expect(normalizePaykbStatus({ data: { status: "paid", amount: "3498.00" } })).toEqual({
      status: "paid",
      amount: 3498,
    });
  });

  it("amount inválido -> null", async () => {
    const { normalizePaykbStatus } = await load({ PAYKB_SECRET_KEY: "sk_test" });
    expect(normalizePaykbStatus({ status: "paid", amount: "abc" }).amount).toBeNull();
    expect(normalizePaykbStatus({ status: "paid", amount: 2499 }).amount).toBe(2499);
  });
});

describe("createModalCharge", () => {
  it("envia checkout_type modal, Idempotency-Key e devolve modal_url", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ modal_url: "https://pay.kbagency.me/m/abc" }));
    vi.stubGlobal("fetch", fetchMock);
    const { createModalCharge } = await load({
      PAYKB_SECRET_KEY: "sk_test",
      NEXT_PUBLIC_APP_URL: "https://app.example.com",
    });

    const out = await createModalCharge({ amount: 3498, reference: "ref1", description: "Guia" });

    expect(out.mode).toBe("live");
    expect(out.modalUrl).toBe("https://pay.kbagency.me/m/abc");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://pay.kbagency.me/api/v1/charge");
    const headers = init.headers as Record<string, string>;
    expect(headers["Idempotency-Key"]).toBe("ref1");
    expect(headers.Authorization).toBe("Bearer sk_test");
    expect(JSON.parse(init.body as string)).toEqual({
      amount: 3498,
      currency: "AOA",
      reference: "ref1",
      checkout_type: "modal",
      description: "Guia",
      redirect_url: "https://app.example.com/checkout/pagamento?success=true&ref=ref1",
      return_url: "https://app.example.com/checkout/pagamento?success=true&ref=ref1",
      webhook_url: "https://app.example.com/api/webhooks/kbagency",
    });
  });

  it("return_url leva success=true e a ref codificada (o checkout volta a verificar o estado)", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ modal_url: "https://pay.kbagency.me/m/abc" }));
    vi.stubGlobal("fetch", fetchMock);
    const { createModalCharge } = await load({ PAYKB_SECRET_KEY: "sk_test", NEXT_PUBLIC_APP_URL: "https://app.example.com/" });
    await createModalCharge({ amount: 1, reference: "a b&c", description: "d" });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string).return_url).toBe("https://app.example.com/checkout/pagamento?success=true&ref=a%20b%26c");
  });

  it("envia também redirect_url (o nome da doc PayKB v1), igual ao return_url", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ modal_url: "https://pay.kbagency.me/m/abc" }));
    vi.stubGlobal("fetch", fetchMock);
    const { createModalCharge } = await load({ PAYKB_SECRET_KEY: "sk_test", NEXT_PUBLIC_APP_URL: "https://app.example.com" });
    await createModalCharge({ amount: 1, reference: "r1", description: "d" });
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.redirect_url).toBe("https://app.example.com/checkout/pagamento?success=true&ref=r1");
    expect(body.redirect_url).toBe(body.return_url);
  });

  it("lança erro sem modal_url/iframe_url/checkout_url", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ id: "x" })));
    const { createModalCharge } = await load({ PAYKB_SECRET_KEY: "sk_test" });
    await expect(
      createModalCharge({ amount: 1, reference: "r", description: "d" }),
    ).rejects.toThrow();
  });

  describe("segunda tentativa", () => {
    const abort = () => Object.assign(new Error("This operation was aborted"), { name: "AbortError" });
    const input = { amount: 2499, reference: "ref-retry", description: "Guia" };

    it("timeout na primeira → repete com a MESMA Idempotency-Key e devolve o modal_url", async () => {
      const fetchMock = vi
        .fn()
        .mockRejectedValueOnce(abort())
        .mockResolvedValueOnce(jsonResponse({ modal_url: "https://pay.wiza.ao/?t=1" }));
      vi.stubGlobal("fetch", fetchMock);
      const { createModalCharge } = await load({ PAYKB_SECRET_KEY: "sk_test" });

      const out = await createModalCharge(input);

      expect(out.modalUrl).toBe("https://pay.wiza.ao/?t=1");
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const keys = fetchMock.mock.calls.map(c => ((c[1] as RequestInit).headers as Record<string, string>)["Idempotency-Key"]);
      expect(keys).toEqual(["ref-retry", "ref-retry"]);
    });

    it("erro 5xx na primeira → repete", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(jsonResponse({ error: "boom" }, 502))
        .mockResolvedValueOnce(jsonResponse({ modal_url: "https://pay.wiza.ao/?t=2" }));
      vi.stubGlobal("fetch", fetchMock);
      const { createModalCharge } = await load({ PAYKB_SECRET_KEY: "sk_test" });

      await expect(createModalCharge(input)).resolves.toMatchObject({ modalUrl: "https://pay.wiza.ao/?t=2" });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("recusa 4xx (pedido inválido) → não repete", async () => {
      const fetchMock = vi.fn(async () => jsonResponse({ error: "amount inválido" }, 422));
      vi.stubGlobal("fetch", fetchMock);
      const { createModalCharge } = await load({ PAYKB_SECRET_KEY: "sk_test" });

      await expect(createModalCharge(input)).rejects.toThrow(/422/);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("as duas tentativas falham → lança o último erro, sem terceira", async () => {
      const fetchMock = vi.fn().mockRejectedValue(abort());
      vi.stubGlobal("fetch", fetchMock);
      const { createModalCharge } = await load({ PAYKB_SECRET_KEY: "sk_test" });

      await expect(createModalCharge(input)).rejects.toThrow(/aborted/);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("resposta sem URL não é repetida (não é falha de rede)", async () => {
      const fetchMock = vi.fn(async () => jsonResponse({ id: "x" }));
      vi.stubGlobal("fetch", fetchMock);
      const { createModalCharge } = await load({ PAYKB_SECRET_KEY: "sk_test" });

      await expect(createModalCharge(input)).rejects.toThrow();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it("sem chave em produção lança erro", async () => {
    const { createModalCharge } = await load({ NODE_ENV: "production" });
    await expect(
      createModalCharge({ amount: 1, reference: "r", description: "d" }),
    ).rejects.toThrow(/PAYKB_SECRET_KEY/);
  });

  it("sem chave fora de produção devolve simulado", async () => {
    const { createModalCharge, getPaykbStatus } = await load({ NODE_ENV: "test" });
    const out = await createModalCharge({ amount: 1, reference: "r1", description: "d" });
    expect(out.mode).toBe("simulated");
    expect(out.modalUrl).toBe("/checkout/simulado?ref=r1");
    expect((await getPaykbStatus("r1")).status).toBe("pending");
  });
});

describe("getPaykbStatus", () => {
  it("lê o estado da API", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ data: { status: "paid", amount: "3498.00" } }));
    vi.stubGlobal("fetch", fetchMock);
    const { getPaykbStatus } = await load({ PAYKB_SECRET_KEY: "sk_test" });
    const out = await getPaykbStatus("ref 1");
    expect(out).toMatchObject({ mode: "live", status: "paid", amount: 3498 });
    expect((fetchMock.mock.calls[0] as unknown[])[0]).toBe("https://pay.kbagency.me/api/v1/status/ref%201");
  });

  it("erro de rede -> pending", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("boom"); }));
    const { getPaykbStatus } = await load({ PAYKB_SECRET_KEY: "sk_test" });
    expect((await getPaykbStatus("r")).status).toBe("pending");
  });
});
