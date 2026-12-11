import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: { BULKGATE_APP_ID: "app_test", BULKGATE_APP_TOKEN: "tok_test" }, isProd: false }));

import { sendOrderConfirmationSms } from "@/lib/providers/sms/bulkgate";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const sentText = () => JSON.parse(fetchMock.mock.calls[0][1].body).text as string;

describe("sendOrderConfirmationSms", () => {
  it("com nome seguro: primeiro nome", async () => {
    await sendOrderConfirmationSms("923000111", "João Silva", "https://x.test/acesso?ref=R1");
    expect(sentText()).toBe("João! Pagamento confirmado. Descarrega o teu Guia 1M em Uma Semana aqui: https://x.test/acesso?ref=R1");
  });

  it("nome vazio ou malicioso → sem nome", async () => {
    await sendOrderConfirmationSms("923000111", "", "https://x.test/acesso?ref=R1");
    expect(sentText()).toBe("Pagamento confirmado. Descarrega o teu Guia 1M em Uma Semana aqui: https://x.test/acesso?ref=R1");
    fetchMock.mockClear();
    await sendOrderConfirmationSms("923000111", "evil.co/x", "https://x.test/acesso?ref=R1");
    expect(sentText()).not.toContain("evil.co");
  });
});
