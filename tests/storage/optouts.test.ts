import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: null }));

type Storage = typeof import("@/lib/storage");
let storage: Storage;
let tmp: string;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "optouts-"));
  vi.spyOn(process, "cwd").mockReturnValue(tmp);
  storage = await import("@/lib/storage");
});

afterAll(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("opt-outs (fallback JSON)", () => {
  it("normaliza o telefone ao adicionar e ao consultar", async () => {
    await storage.addOptOut("923000111", "pediu para parar");
    expect(await storage.isPhoneOptedOut("+244 923 000 111")).toBe(true);
    expect(await storage.isPhoneOptedOut("244923000111")).toBe(true);
    expect(await storage.isPhoneOptedOut("244923999999")).toBe(false);
    const list = await storage.listOptOuts();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ phone: "244923000111", reason: "pediu para parar" });
  });

  it("addOptOut é idempotente", async () => {
    await storage.addOptOut("244923000111");
    expect(await storage.listOptOuts()).toHaveLength(1);
  });

  it("removeOptOut remove mesmo com formato diferente", async () => {
    await storage.removeOptOut("244923000111");
    expect(await storage.isPhoneOptedOut("923000111")).toBe(false);
  });
});

describe("funnel events e contagens (fallback JSON)", () => {
  it("hasFunnelEvent filtra por evento, referência e janela", async () => {
    await storage.insertFunnelEvent({ event: "modal_open", reference: "R1" });
    expect(await storage.hasFunnelEvent({ event: "modal_open", reference: "R1" })).toBe(true);
    expect(await storage.hasFunnelEvent({ event: "modal_open", reference: "R2" })).toBe(false);
    expect(await storage.hasFunnelEvent({ event: "paid", reference: "R1" })).toBe(false);
    expect(await storage.hasFunnelEvent({ event: "modal_open", sinceMs: 60_000 })).toBe(true);
    expect(await storage.hasFunnelEvent({ event: "modal_open", sinceMs: -1 })).toBe(false);
  });

  it("countRecoveryMessagesSince conta só recovery queued/sent do telefone", async () => {
    const base = { channel: "whatsapp" as const, trigger: "auto" as const };
    await storage.insertCommunicationLog({ ...base, phone: "244911222333", type: "recovery_10m", status: "queued" });
    await storage.insertCommunicationLog({ ...base, phone: "244911222333", type: "recovery_2h", status: "sent" });
    await storage.insertCommunicationLog({ ...base, phone: "244911222333", type: "recovery_2h", status: "failed" });
    await storage.insertCommunicationLog({ ...base, phone: "244911222333", type: "confirmation", status: "sent" });
    await storage.insertCommunicationLog({ ...base, phone: "244900000000", type: "recovery_10m", status: "sent" });
    expect(await storage.countRecoveryMessagesSince("911 222 333", new Date(Date.now() - 60_000))).toBe(2);
    expect(await storage.countRecoveryMessagesSince("911222333", new Date(Date.now() + 60_000))).toBe(0);
  });

  it("hasPaidCheckoutSince", async () => {
    expect(await storage.hasPaidCheckoutSince("244911222333", new Date(0))).toBe(false);
  });

  it("hasPaidCheckoutSince encontra checkout pago, com telefone noutro formato", async () => {
    const file = path.join(tmp, "data", "runtime.json");
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    const paidAt = new Date(Date.now() - 60_000).toISOString();
    data.checkouts.push(
      { reference: "P1", name: "x", phone: "244955666777", amount: 1, entity: "e", paymentReference: "r", status: "paid", createdAt: paidAt, updatedAt: paidAt },
      { reference: "P2", name: "x", phone: "244955000000", amount: 1, entity: "e", paymentReference: "r", status: "pending", createdAt: paidAt, updatedAt: paidAt }
    );
    fs.writeFileSync(file, JSON.stringify(data));
    expect(await storage.hasPaidCheckoutSince("+244 955 666 777", new Date(Date.now() - 120_000))).toBe(true);
    expect(await storage.hasPaidCheckoutSince("955666777", new Date(Date.now() - 120_000))).toBe(true);
    expect(await storage.hasPaidCheckoutSince("955666777", new Date(Date.now() - 30_000))).toBe(false);
    expect(await storage.hasPaidCheckoutSince("955000000", new Date(0))).toBe(false);
  });
});

describe("guards falham fechados em erro", () => {
  it("devolvem o valor seguro e addOptOut devolve false", async () => {
    const bad = path.join(tmp, "corrupto");
    fs.mkdirSync(path.join(bad, "data"), { recursive: true });
    fs.writeFileSync(path.join(bad, "data", "runtime.json"), "{not json");
    const spy = vi.spyOn(process, "cwd").mockReturnValue(bad);
    try {
      // fallbackPath é fixo no carregamento do módulo: reimportar com cwd novo.
      vi.resetModules();
      const s = await import("@/lib/storage");
      expect(await s.isPhoneOptedOut("923000111")).toBe(true);
      expect(await s.hasPaidCheckoutSince("923000111", new Date(0))).toBe(true);
      expect(await s.countRecoveryMessagesSince("923000111", new Date(0))).toBe(Number.MAX_SAFE_INTEGER);
      expect(await s.addOptOut("923000111")).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it("addOptOut devolve true em sucesso", async () => {
    expect(await storage.addOptOut("923111000")).toBe(true);
  });
});
