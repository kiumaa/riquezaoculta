import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const envMock = vi.hoisted(() => ({ env: {} as Record<string, string | undefined>, isProd: false }));
const wa = vi.hoisted(() => ({ sendWhatsAppMessage: vi.fn() }));
vi.mock("@/lib/env", () => envMock);
vi.mock("@/lib/whatsapp", () => wa);

import { channelHealth, isBaileysConfigured, sendMessage } from "@/lib/messaging/recovery-channel";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  envMock.env = {};
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const MSG = { phone: "+244 923 000 111", text: "Olá", dedupeKey: "R1:m10" };

describe("sendMessage com Baileys", () => {
  beforeEach(() => {
    envMock.env = { BAILEYS_API_URL: "https://baileys.test/", BAILEYS_API_KEY: "bk_test" };
  });

  it("202 → ok + queued, com Bearer, telefone normalizado e dedupeKey", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ queued: true }), { status: 202 }));
    const res = await sendMessage(MSG);
    expect(res).toEqual({ ok: true, channel: "baileys", queued: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://baileys.test/send");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer bk_test");
    expect(JSON.parse(init.body)).toEqual({ to: "244923000111", text: "Olá", dedupeKey: "R1:m10" });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(wa.sendWhatsAppMessage).not.toHaveBeenCalled();
  });

  it("200 também conta como queued", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    expect((await sendMessage(MSG)).queued).toBe(true);
  });

  it("falha do Baileys (HTTP 500) não usa o OpenWA", async () => {
    fetchMock.mockResolvedValue(new Response("boom", { status: 500 }));
    const res = await sendMessage(MSG);
    expect(res).toMatchObject({ ok: false, channel: "baileys", queued: false });
    expect(res.error).toContain("500");
    expect(wa.sendWhatsAppMessage).not.toHaveBeenCalled();
  });

  it("erro de rede/timeout não usa o OpenWA", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    const res = await sendMessage(MSG);
    expect(res).toMatchObject({ ok: false, channel: "baileys" });
    expect(wa.sendWhatsAppMessage).not.toHaveBeenCalled();
  });

  it("não regista a chave nem o texto", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockResolvedValue(new Response("boom", { status: 500 }));
    await sendMessage({ ...MSG, text: "TEXTO-SECRETO" });
    const logged = JSON.stringify(err.mock.calls);
    expect(logged).not.toContain("bk_test");
    expect(logged).not.toContain("TEXTO-SECRETO");
    expect(logged).toContain("R1:m10");
  });

  it("sem BAILEYS_API_KEY → falha sem chamar nada", async () => {
    envMock.env = { BAILEYS_API_URL: "https://baileys.test" };
    const res = await sendMessage(MSG);
    expect(res).toMatchObject({ ok: false, channel: "baileys" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(wa.sendWhatsAppMessage).not.toHaveBeenCalled();
  });
});

describe("sendMessage sem Baileys (OpenWA)", () => {
  it("usa o OpenWA com queued: false", async () => {
    wa.sendWhatsAppMessage.mockResolvedValue({ ok: true });
    expect(await sendMessage(MSG)).toEqual({ ok: true, channel: "openwa", queued: false });
    expect(wa.sendWhatsAppMessage).toHaveBeenCalledWith(MSG.phone, MSG.text);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falha do OpenWA devolve o motivo", async () => {
    wa.sendWhatsAppMessage.mockResolvedValue({ ok: false, reason: "sem WhatsApp" });
    expect(await sendMessage(MSG)).toEqual({ ok: false, channel: "openwa", queued: false, error: "sem WhatsApp" });
  });
});

describe("isBaileysConfigured", () => {
  it("depende de BAILEYS_API_URL", () => {
    expect(isBaileysConfigured()).toBe(false);
    envMock.env = { BAILEYS_API_URL: "https://baileys.test" };
    expect(isBaileysConfigured()).toBe(true);
  });
});

describe("channelHealth", () => {
  it("sem Baileys → null", async () => {
    expect(await channelHealth()).toEqual({ connected: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lê connected do /health", async () => {
    envMock.env = { BAILEYS_API_URL: "https://baileys.test", BAILEYS_API_KEY: "bk_test" };
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ connected: false, queueLength: 3 }), { status: 200 }));
    expect(await channelHealth()).toEqual({ connected: false });
    expect(fetchMock.mock.calls[0][0]).toBe("https://baileys.test/health");
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ connected: true }), { status: 200 }));
    expect(await channelHealth()).toEqual({ connected: true });
  });

  it("com Baileys, corpo 2xx sem boolean → connected: false (fail-closed)", async () => {
    envMock.env = { BAILEYS_API_URL: "https://baileys.test", BAILEYS_API_KEY: "bk_test" };
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ status: "ok" }), { status: 200 }));
    expect(await channelHealth()).toEqual({ connected: false });
    fetchMock.mockResolvedValue(new Response("não é json", { status: 200 }));
    expect(await channelHealth()).toEqual({ connected: false });
  });

  it("serviço inacessível → connected: false", async () => {
    envMock.env = { BAILEYS_API_URL: "https://baileys.test", BAILEYS_API_KEY: "bk_test" };
    fetchMock.mockRejectedValue(new Error("ECONNREFUSED"));
    expect(await channelHealth()).toEqual({ connected: false });
    fetchMock.mockResolvedValue(new Response("", { status: 503 }));
    expect(await channelHealth()).toEqual({ connected: false });
  });
});
