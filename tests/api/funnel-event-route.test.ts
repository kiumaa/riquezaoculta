import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const insertFunnelEvent = vi.fn();
const findCheckout = vi.fn();

vi.mock("@/lib/storage", () => ({
  insertFunnelEvent: (...a: unknown[]) => insertFunnelEvent(...a),
  findCheckout: (...a: unknown[]) => findCheckout(...a)
}));
vi.mock("@/lib/recovery/alerts", () => ({ sendHumanCloseAlert: vi.fn() }));

import { POST } from "@/app/api/funnel-event/route";

let ipSeq = 0;
const req = (body: unknown) =>
  new NextRequest("http://localhost/api/funnel-event", {
    method: "POST",
    headers: { "x-forwarded-for": `10.0.0.${++ipSeq}` },
    body: JSON.stringify(body)
  });

beforeEach(() => {
  vi.clearAllMocks();
  insertFunnelEvent.mockResolvedValue(undefined);
  findCheckout.mockResolvedValue(null);
});

describe("/api/funnel-event", () => {
  it("204 e grava meta.visitorId num evento novo", async () => {
    const res = await POST(req({ event: "vsl_50", visitorId: "abc12345-x" }));
    expect(res.status).toBe(204);
    expect(insertFunnelEvent).toHaveBeenCalledWith(
      expect.objectContaining({ event: "vsl_50", meta: { visitorId: "abc12345-x" } })
    );
  });

  it("aceita os eventos de diagnóstico do modal e liga-os ao checkout", async () => {
    findCheckout.mockResolvedValue({ reference: "ROV2-X", phone: "244923000111" });
    for (const event of ["modal_loaded", "modal_slow"]) {
      const res = await POST(req({ event, reference: "ROV2-X" }));
      expect(res.status).toBe(204);
      expect(insertFunnelEvent).toHaveBeenLastCalledWith(
        expect.objectContaining({ event, reference: "ROV2-X", phone: "244923000111" })
      );
    }
  });

  it("aceita os eventos de etapa do funil (incluindo amostra e oferta)", async () => {
    for (const event of [
      "hook_view", "vsl_play", "vsl_25", "vsl_50", "vsl_75", "vsl_complete",
      "vsl_cta_click", "quiz_start", "quiz_complete", "lead_submit", "result_view", "preview_view", "preview_open", "offer_view", "offer_click"
    ]) {
      expect((await POST(req({ event }))).status).toBe(204);
    }
    expect(insertFunnelEvent).toHaveBeenCalledTimes(15);
  });

  it("continua a aceitar eventos antigos sem visitorId", async () => {
    expect((await POST(req({ event: "checkout_view" }))).status).toBe(204);
  });

  it("400 com evento desconhecido", async () => {
    expect((await POST(req({ event: "nao_existe" }))).status).toBe(400);
    expect(insertFunnelEvent).not.toHaveBeenCalled();
  });

  it("400 com campo a mais", async () => {
    expect((await POST(req({ event: "vsl_50", extra: 1 }))).status).toBe(400);
  });

  it("400 com visitorId inválido", async () => {
    expect((await POST(req({ event: "vsl_50", visitorId: "CURTO" }))).status).toBe(400);
  });

  it("400 com visitorId de 65 caracteres", async () => {
    expect((await POST(req({ event: "vsl_50", visitorId: "a".repeat(65) }))).status).toBe(400);
  });

  it("400 com corpo que não é JSON", async () => {
    const bad = new NextRequest("http://localhost/api/funnel-event", {
      method: "POST",
      headers: { "x-forwarded-for": `10.1.0.${++ipSeq}` },
      body: "isto nao e json"
    });
    expect((await POST(bad)).status).toBe(400);
  });
});
