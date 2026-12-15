import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({
  getOptOutStatus: vi.fn(),
  insertCommunicationLog: vi.fn(),
  getWhatsAppGroupLink: vi.fn(),
  markConfirmationSent: vi.fn()
}));
const channel = vi.hoisted(() => ({ sendMessage: vi.fn(), channelHealth: vi.fn() }));
const sms = vi.hoisted(() => ({
  sendOrderConfirmationSms: vi.fn(),
  sendRecoveryMessage: vi.fn()
}));
vi.mock("@/lib/storage", () => storage);
vi.mock("@/lib/messaging/recovery-channel", () => channel);
vi.mock("@/lib/providers/sms/bulkgate", () => sms);

import { sendOrderConfirmation } from "@/lib/communication-service";
import { orderConfirmationText, sendReferenceReminderWhatsApp, sendAbandonedCartWhatsApp } from "@/lib/whatsapp";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  storage.getOptOutStatus.mockResolvedValue("not_opted_out");
  storage.insertCommunicationLog.mockResolvedValue(undefined);
  storage.getWhatsAppGroupLink.mockResolvedValue("https://chat.whatsapp.com/VIP");
  storage.markConfirmationSent.mockResolvedValue(undefined);
  channel.sendMessage.mockResolvedValue({ ok: true, channel: "baileys", queued: true });
  channel.channelHealth.mockResolvedValue({ connected: true });
  sms.sendOrderConfirmationSms.mockResolvedValue({ success: true });
});

describe("orderConfirmationText", () => {
  it("inclui nome, link de acesso e VIP opcional", () => {
    const t = orderConfirmationText("Ana", "https://x.test/acesso?ref=R1", "https://chat.whatsapp.com/VIP");
    expect(t).toContain("Olá *Ana*!");
    expect(t).toContain("👉 https://x.test/acesso?ref=R1");
    expect(t).toContain("*Grupo VIP*");
    expect(orderConfirmationText("Ana", "https://x.test/acesso")).not.toContain("Grupo VIP");
  });

  it("filtra o nome (anti-phishing): só o primeiro nome seguro, senão sem nome", () => {
    expect(orderConfirmationText("João Silva", "https://x.test/acesso")).toContain("Olá *João*! 🎉");
    const evil = orderConfirmationText("visita evil.co/x", "https://x.test/acesso");
    expect(evil.startsWith("Olá *visita*!")).toBe(true);
    expect(evil).not.toContain("evil.co");
    expect(orderConfirmationText("evil.co/x", "https://x.test/acesso").startsWith("Olá! 🎉")).toBe(true);
  });
});

describe("nome do produto na confirmação", () => {
  it("sem nome passado mantém o texto de sempre (Guia 1M)", () => {
    expect(orderConfirmationText("Ana", "https://x.test/acesso")).toContain("*Guia 1M em Uma Semana*");
  });

  it("com o nome do catálogo v2 usa-o e não menciona 1M", () => {
    const t = orderConfirmationText("Ana", "https://x.test/acesso", undefined, "Riqueza Oculta: O Método");
    expect(t).toContain("O teu pagamento de *Riqueza Oculta: O Método* foi confirmado com sucesso!");
    expect(t).not.toContain("1M");
  });

  it("lembrete e carrinho abandonado: sem nome mantêm o Guia 1M, com nome usam o recebido", async () => {
    vi.stubEnv("OPENWA_API_URL", "https://wa.test");
    vi.stubEnv("OPENWA_API_KEY", "k");
    vi.stubEnv("OPENWA_SESSION_ID", "s");
    const fetchMock = vi.fn<(url: string, init?: { body: string }) => Promise<Response>>(async () => new Response(JSON.stringify({ exists: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const sent = () => {
      const call = fetchMock.mock.calls.filter(c => String(c[0]).includes("messages")).pop();
      return JSON.parse((call?.[1] as { body: string }).body) as Record<string, string>;
    };
    try {
      await sendReferenceReminderWhatsApp("923000111", "Ana", "E1", "R1", 2499, "1h");
      expect(JSON.stringify(sent())).toContain("Guia 1M em Uma Semana");
      await sendReferenceReminderWhatsApp("923000111", "Ana", "E1", "R1", 2499, "6h", "Riqueza Oculta: O Método");
      expect(JSON.stringify(sent())).toContain("a tua referência para Riqueza Oculta: O Método está quase a expirar!");
      expect(JSON.stringify(sent())).not.toContain("1M");
      await sendReferenceReminderWhatsApp("923000111", "Ana", "E1", "R1", 2499, "1h", "Riqueza Oculta: O Método");
      expect(JSON.stringify(sent())).toContain("concluíste o pagamento de Riqueza Oculta: O Método.");
      await sendAbandonedCartWhatsApp("923000111", "Ana", "Riqueza Oculta: O Método");
      expect(JSON.stringify(sent())).toContain("o teu acesso a *Riqueza Oculta: O Método*");
      expect(JSON.stringify(sent())).not.toContain("1M");
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});

describe("sendOrderConfirmation pelo canal", () => {
  it("envia pelo canal com dedupeKey <ref>:confirmation e regista queued", async () => {
    expect(await sendOrderConfirmation("923000111", "Ana", { reference: "R1" })).toBe(true);
    const msg = channel.sendMessage.mock.calls[0][0];
    expect(msg.dedupeKey).toBe("R1:confirmation");
    expect(msg.phone).toBe("923000111");
    expect(msg.text).toContain("/acesso?ref=R1");
    expect(storage.insertCommunicationLog).toHaveBeenCalledWith(
      expect.objectContaining({ type: "confirmation", channel: "whatsapp", status: "queued", reference: "R1" })
    );
    expect(storage.markConfirmationSent).toHaveBeenCalledWith("R1");
    expect(sms.sendOrderConfirmationSms).not.toHaveBeenCalled();
  });

  it("estado de opt-out desconhecido (erro) NÃO bloqueia a confirmação", async () => {
    storage.getOptOutStatus.mockResolvedValue("unknown");
    expect(await sendOrderConfirmation("923000111", "Ana", { reference: "R1" })).toBe(true);
    expect(channel.sendMessage).toHaveBeenCalledTimes(1);
  });

  it("número bloqueado → nada é enviado (nem SMS)", async () => {
    storage.getOptOutStatus.mockResolvedValue("opted_out");
    expect(await sendOrderConfirmation("923000111", "Ana", { reference: "R1" })).toBe(false);
    expect(channel.sendMessage).not.toHaveBeenCalled();
    expect(sms.sendOrderConfirmationSms).not.toHaveBeenCalled();
    expect(storage.markConfirmationSent).not.toHaveBeenCalled();
  });

  it("falha do canal → fallback SMS com o mesmo link", async () => {
    channel.sendMessage.mockResolvedValue({ ok: false, channel: "baileys", queued: false, error: "HTTP 500" });
    expect(await sendOrderConfirmation("923000111", "Ana", { reference: "R1" })).toBe(true);
    expect(sms.sendOrderConfirmationSms).toHaveBeenCalledWith("923000111", "Ana", expect.stringContaining("/acesso?ref=R1"), expect.any(String));
    expect(storage.insertCommunicationLog).toHaveBeenCalledWith(expect.objectContaining({ channel: "whatsapp", status: "failed" }));
    expect(storage.insertCommunicationLog).toHaveBeenCalledWith(expect.objectContaining({ channel: "sms", status: "sent" }));
  });

  it("SMS de fallback recebe só o primeiro nome filtrado (nome malicioso → vazio)", async () => {
    channel.sendMessage.mockResolvedValue({ ok: false, channel: "baileys", queued: false, error: "HTTP 500" });
    await sendOrderConfirmation("923000111", "evil.co/x promo", { reference: "R1" });
    expect(sms.sendOrderConfirmationSms).toHaveBeenCalledWith("923000111", "", expect.any(String), expect.any(String));
    sms.sendOrderConfirmationSms.mockClear();
    await sendOrderConfirmation("923000111", "João Silva", { reference: "R1" });
    expect(sms.sendOrderConfirmationSms).toHaveBeenCalledWith("923000111", "João", expect.any(String), expect.any(String));
  });

  it("Baileys aceitou (202) mas a sessão não está ligada → também envia SMS", async () => {
    for (const health of [{ connected: false }, { connected: null }]) {
      sms.sendOrderConfirmationSms.mockClear();
      channel.channelHealth.mockResolvedValue(health);
      expect(await sendOrderConfirmation("923000111", "Ana", { reference: "R1" })).toBe(true);
      expect(sms.sendOrderConfirmationSms).toHaveBeenCalledTimes(1);
    }
    channel.channelHealth.mockRejectedValue(new Error("down"));
    sms.sendOrderConfirmationSms.mockClear();
    await sendOrderConfirmation("923000111", "Ana", { reference: "R1" });
    expect(sms.sendOrderConfirmationSms).toHaveBeenCalledTimes(1);
  });

  it("Central aceitou (202): com o número ligado → sem SMS; com o número desligado → também SMS", async () => {
    channel.sendMessage.mockResolvedValue({ ok: true, channel: "central", queued: true });
    channel.channelHealth.mockResolvedValue({ connected: true });
    expect(await sendOrderConfirmation("923000111", "Ana", { reference: "R1" })).toBe(true);
    expect(sms.sendOrderConfirmationSms).not.toHaveBeenCalled();

    channel.channelHealth.mockResolvedValue({ connected: false });
    expect(await sendOrderConfirmation("923000111", "Ana", { reference: "R1" })).toBe(true);
    expect(sms.sendOrderConfirmationSms).toHaveBeenCalledTimes(1);
  });

  it("Baileys ligado → sem SMS; OpenWA entregue → sem verificação de saúde", async () => {
    await sendOrderConfirmation("923000111", "Ana", { reference: "R1" });
    expect(sms.sendOrderConfirmationSms).not.toHaveBeenCalled();
    channel.channelHealth.mockClear();
    channel.sendMessage.mockResolvedValue({ ok: true, channel: "openwa", queued: false });
    await sendOrderConfirmation("923000111", "Ana", { reference: "R1" });
    expect(channel.channelHealth).not.toHaveBeenCalled();
    expect(sms.sendOrderConfirmationSms).not.toHaveBeenCalled();
  });

  it("ctx.productName entra no WhatsApp e no SMS de fallback", async () => {
    channel.sendMessage.mockResolvedValue({ ok: false, channel: "baileys", queued: false, error: "HTTP 500" });
    await sendOrderConfirmation("923000111", "Ana", { reference: "R1", productName: "Riqueza Oculta: O Método" });
    expect(channel.sendMessage.mock.calls[0][0].text).toContain("*Riqueza Oculta: O Método*");
    expect(sms.sendOrderConfirmationSms).toHaveBeenCalledWith("923000111", "Ana", expect.any(String), "Riqueza Oculta: O Método");
  });

  it("sem ctx.productName usa o catálogo atual", async () => {
    await sendOrderConfirmation("923000111", "Ana", { reference: "R1" });
    expect(channel.sendMessage.mock.calls[0][0].text).toContain("*Riqueza Oculta: O Método*");
  });

  it("reenvio manual usa uma dedupeKey nova (não é descartado pelo Baileys)", async () => {
    await sendOrderConfirmation("923000111", "Ana", { reference: "R1", trigger: "manual" });
    const key = channel.sendMessage.mock.calls[0][0].dedupeKey as string;
    expect(key.startsWith("R1:confirmation:manual:")).toBe(true);
  });
});

describe("grupo VIP na confirmação", () => {
  it("vip false → a mensagem não leva o link do grupo", async () => {
    await sendOrderConfirmation("244923000000", "Ana", { reference: "R1", vip: false });
    expect(channel.sendMessage.mock.calls[0][0].text).not.toContain("Grupo VIP");
    expect(storage.getWhatsAppGroupLink).not.toHaveBeenCalled();
  });

  it("vip omitido ou true → leva o link", async () => {
    await sendOrderConfirmation("244923000000", "Ana", { reference: "R1", vip: true });
    expect(channel.sendMessage.mock.calls[0][0].text).toContain("https://chat.whatsapp.com/VIP");
  });
});
