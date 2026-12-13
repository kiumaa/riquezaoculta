import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckoutRecord } from "@/lib/types";

const envMock = vi.hoisted(() => ({ env: { PUSHCUT_URL: "https://pushcut.test/hook" } as Record<string, string | undefined>, isProd: false }));
const storage = vi.hoisted(() => ({
  getPaymentFlowSettings: vi.fn(),
  hasFunnelEvent: vi.fn(),
  insertFunnelEvent: vi.fn(),
  getSettings: vi.fn()
}));
vi.mock("@/lib/env", () => envMock);
vi.mock("@/lib/storage", () => storage);

import { sendAmountMismatchAlert, sendChannelDownAlert, sendHumanCloseAlert } from "@/lib/recovery/alerts";

const fetchMock = vi.fn();
const order: string[] = [];

function mk(over: Partial<CheckoutRecord> = {}): CheckoutRecord {
  return {
    reference: "R1", name: "Ana", phone: "244923000111", amount: 2499, entity: "modal", paymentReference: "R1",
    status: "pending", providerPayload: { flow: "modal", product: "ebook", orderBump: false },
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...over
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  order.length = 0;
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async () => {
    order.push("fetch");
    return new Response("ok");
  });
  storage.getPaymentFlowSettings.mockResolvedValue({ paymentFlow: "modal", humanCloseEnabled: true });
  storage.hasFunnelEvent.mockResolvedValue(false);
  storage.insertFunnelEvent.mockImplementation(async (e: { event: string }) => {
    order.push(`insert:${e.event}`);
  });
  storage.getSettings.mockResolvedValue({ priceOriginal: 4500, pricePromo: 2499, priceQuiz: 1000, priceOrderBump: 999 });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sendHumanCloseAlert", () => {
  it("grava o marcador ANTES do Pushcut e aguarda o envio", async () => {
    expect(await sendHumanCloseAlert(mk())).toBe(true);
    expect(order).toEqual(["insert:human_alert_sent", "fetch"]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://pushcut.test/hook");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("desligado, já alertado, não modal ou não pendente → nada", async () => {
    storage.getPaymentFlowSettings.mockResolvedValueOnce({ paymentFlow: "modal", humanCloseEnabled: false });
    expect(await sendHumanCloseAlert(mk())).toBe(false);
    storage.hasFunnelEvent.mockResolvedValueOnce(true);
    expect(await sendHumanCloseAlert(mk())).toBe(false);
    expect(await sendHumanCloseAlert(mk({ providerPayload: { product: "ebook" } }))).toBe(false);
    expect(await sendHumanCloseAlert(mk({ status: "paid" }))).toBe(false);
    expect(await sendHumanCloseAlert(mk({ providerPayload: { flow: "modal", product: "vip_addon", vipFor: "MAIN1" } }))).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(storage.insertFunnelEvent).not.toHaveBeenCalled();
  });

  it("falha do Pushcut não rebenta", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockRejectedValue(new Error("down"));
    await expect(sendHumanCloseAlert(mk())).resolves.toBe(true);
  });
});

describe("sendChannelDownAlert", () => {
  it("no máximo 1 por hora: evento primeiro, depois o Pushcut", async () => {
    expect(await sendChannelDownAlert()).toBe(true);
    expect(storage.hasFunnelEvent).toHaveBeenCalledWith({ event: "channel_down_alert", sinceMs: 3_600_000 });
    expect(order).toEqual(["insert:channel_down_alert", "fetch"]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).title).toBe("⚠️ WhatsApp (Baileys) desligado");

    storage.hasFunnelEvent.mockResolvedValue(true);
    fetchMock.mockClear();
    expect(await sendChannelDownAlert()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("sendAmountMismatchAlert", () => {
  it("envia Pushcut com referência, fluxo e valores, com timeout, sem dados pessoais", async () => {
    await sendAmountMismatchAlert(mk({ amount: 3498 }), 1, "legacy");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://pushcut.test/hook");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(init.body as string) as { title: string; text: string };
    expect(body.text).toContain("R1");
    expect(body.text).toContain("3498");
    expect(body.text).toContain("legacy");
    expect(body.text).not.toContain("Ana");
    expect(body.text).not.toContain("923000111");
  });

  it("falha do Pushcut é registada e não rebenta", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockRejectedValue(new Error("down"));
    await expect(sendAmountMismatchAlert(mk(), 1, "modal")).resolves.toBeUndefined();
    expect(err).toHaveBeenCalled();
  });
});
