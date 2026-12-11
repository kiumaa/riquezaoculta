import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: { BULKGATE_APP_ID: "app_test", BULKGATE_APP_TOKEN: "tok_test" }, isProd: false }));

import { sendOrderConfirmationSms, sendRecoveryMessage, sendPaymentReferenceSms, sendReferenceReminderSms } from "@/lib/providers/sms/bulkgate";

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

describe("nome do produto nas SMS", () => {
  it("confirmação com o nome v2 (sem acentos, SMS é ASCII)", async () => {
    await sendOrderConfirmationSms("923000111", "Ana", "https://x.test/acesso?ref=R1", "Riqueza Oculta: o método");
    expect(sentText()).toBe("Ana! Pagamento confirmado. Descarrega Riqueza Oculta: o metodo aqui: https://x.test/acesso?ref=R1");
    expect(sentText()).not.toContain("1M");
  });

  it("sem nome passado, todas as SMS mantêm o texto de sempre", async () => {
    await sendRecoveryMessage("923000111", "Ana Silva", "u.test");
    expect(sentText()).toContain("o teu acesso ao Guia 1M em Uma Semana continua");
    fetchMock.mockClear();
    await sendPaymentReferenceSms("923000111", "Ana", "E1", "R1", 2499);
    expect(sentText()).toContain("a tua referencia 1M em Uma Semana:");
    fetchMock.mockClear();
    await sendReferenceReminderSms("923000111", "Ana", "E1", "R1", 2499, "1h");
    expect(sentText()).toContain("A tua ref 1M em Uma Semana:");
  });

  it("recuperação e referências com o nome v2", async () => {
    const v2 = "Riqueza Oculta: o método";
    await sendRecoveryMessage("923000111", "Ana Silva", "u.test", v2);
    expect(sentText()).toContain("o teu acesso a Riqueza Oculta: o metodo continua reservado");
    fetchMock.mockClear();
    await sendPaymentReferenceSms("923000111", "Ana", "E1", "R1", 2499, v2);
    expect(sentText()).toContain("a tua referencia de Riqueza Oculta (o metodo): Entidade");
    fetchMock.mockClear();
    await sendReferenceReminderSms("923000111", "Ana", "E1", "R1", 2499, "1h", v2);
    expect(sentText()).toContain("A tua ref de Riqueza Oculta (o metodo): Entidade");
    for (const c of fetchMock.mock.calls) expect(JSON.parse(c[1].body).text).not.toContain("1M");
  });
});
