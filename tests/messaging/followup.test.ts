import { describe, expect, it } from "vitest";
import { describeFollowupResult, followupBlock, followupText, hasWhatsappConsent, luandaDay } from "@/lib/messaging/followup";

const NOW = new Date("2026-12-15T20:00:00Z"); // 21h em Luanda
const base = {
  status: "pending" as const,
  createdAt: new Date("2026-12-15T10:00:00Z"),
  paid: false,
  optOut: "not_opted_out" as const,
  consent: true,
  previous: [] as Date[],
  now: NOW
};

describe("luandaDay", () => {
  it("23h30 UTC já é o dia seguinte em Luanda", () => {
    expect(luandaDay(new Date("2026-12-15T23:30:00Z"))).toBe("2026-12-16");
    expect(luandaDay(new Date("2026-12-15T22:59:00Z"))).toBe("2026-12-15");
  });
});

describe("hasWhatsappConsent", () => {
  it("só conta com aceitou: true gravado no checkout", () => {
    expect(hasWhatsappConsent({ whatsappConsent: { aceitou: true, em: "x", texto: "y" } })).toBe(true);
    expect(hasWhatsappConsent({ whatsappConsent: { aceitou: false } })).toBe(false);
    expect(hasWhatsappConsent({})).toBe(false);
    expect(hasWhatsappConsent(null)).toBe(false);
  });
});

describe("followupBlock", () => {
  it("compra por pagar, com consentimento e sem envios: pode enviar", () => {
    expect(followupBlock(base)).toBeNull();
    expect(followupBlock({ ...base, status: "failed" })).toBeNull();
  });

  it("compra paga ou pessoa que já pagou: não envia", () => {
    expect(followupBlock({ ...base, status: "paid" })?.code).toBe("estado");
    expect(followupBlock({ ...base, paid: true })?.code).toBe("pago");
  });

  it("quem pediu para não receber nunca recebe; sem saber, também não", () => {
    expect(followupBlock({ ...base, optOut: "opted_out" })?.code).toBe("bloqueado");
    expect(followupBlock({ ...base, optOut: "unknown" })?.code).toBe("optout_desconhecido");
  });

  it("no máximo um por dia de Luanda, mesmo com consentimento", () => {
    expect(followupBlock({ ...base, previous: [new Date("2026-12-15T09:00:00Z")] })?.code).toBe("hoje");
    expect(followupBlock({ ...base, previous: [new Date("2026-12-14T09:00:00Z")] })).toBeNull();
  });

  it("sem consentimento: só um follow-up", () => {
    expect(followupBlock({ ...base, consent: false })).toBeNull();
    expect(followupBlock({ ...base, consent: false, previous: [new Date("2026-12-10T09:00:00Z")] })?.code).toBe("sem_consentimento");
  });

  it("compra com mais de 7 dias: o link já não vale", () => {
    expect(followupBlock({ ...base, createdAt: new Date("2026-12-07T10:00:00Z") })?.code).toBe("antiga");
  });
});

describe("followupText", () => {
  it("usa o primeiro nome e leva o link", () => {
    const t = followupText("Ana Maria", "Riqueza Oculta: O Método", "https://x.test/r/abc");
    expect(t.startsWith("Olá Ana,")).toBe(true);
    expect(t).toContain("Riqueza Oculta: O Método");
    expect(t).toContain("https://x.test/r/abc");
  });

  it("um nome com link ou símbolos não entra na mensagem", () => {
    expect(followupText("evil.co/x Ana", "P", "L").startsWith("Olá, aqui")).toBe(true);
  });
});

describe("describeFollowupResult", () => {
  it("traduz os códigos da Central", () => {
    expect(describeFollowupResult({ ok: true }).state).toBe("na_fila");
    expect(describeFollowupResult({ ok: false, error: "sem_quota" }).state).toBe("sem_quota");
    expect(describeFollowupResult({ ok: false, error: "HTTP 409 nao_contactar" }).state).toBe("nao_contactar");
    expect(describeFollowupResult({ ok: false, error: "HTTP 422 telefone_invalido" }).message).toBe("O número não é válido.");
    expect(describeFollowupResult({ ok: false, error: "HTTP 500 erro_interno" }).state).toBe("erro");
  });
});
