import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { CheckoutRecord } from "@/lib/types";

vi.mock("@/lib/db", () => ({ db: null }));

type Storage = typeof import("@/lib/storage");
let storage: Storage;
let tmp: string;
let file: string;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "payment-stats-"));
  fs.mkdirSync(path.join(tmp, "data"));
  file = path.join(tmp, "data", "runtime.json");
  vi.spyOn(process, "cwd").mockReturnValue(tmp);
  storage = await import("@/lib/storage");
});

afterEach(() => vi.useRealTimers());

afterAll(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function mk(reference: string, phone: string, status: CheckoutRecord["status"], createdAt: string): CheckoutRecord {
  return { reference, name: "x", phone, amount: 1, entity: "modal", paymentReference: reference, status, createdAt, updatedAt: createdAt };
}

describe("getPaymentFunnelStats (fallback JSON)", () => {
  it("conta telefones distintos por semana de Luanda (segunda 00:00, UTC+1)", async () => {
    // Quarta 2026-12-09 12:00 UTC => semana corrente começa na segunda 2026-12-07 (Luanda).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-09T12:00:00Z"));

    fs.writeFileSync(file, JSON.stringify({
      leads: [],
      checkouts: [
        // Semana 2026-12-07: 3 telefones tentam (A duas vezes, em formatos diferentes), A paga.
        mk("A1", "923000111", "failed", "2026-12-08T09:00:00Z"),
        mk("A2", "244923000111", "paid", "2026-12-08T10:00:00Z"),
        mk("B1", "244923000222", "pending", "2026-12-08T11:00:00Z"),
        // Domingo 23:30 UTC = segunda 00:30 em Luanda: pertence à semana seguinte.
        mk("C1", "244923000333", "pending", "2026-12-06T23:30:00Z"),
        // Domingo 22:30 UTC = domingo 23:30 em Luanda: ainda é a semana anterior.
        mk("D1", "244923000444", "pending", "2026-12-06T22:30:00Z")
      ],
      funnelEvents: [
        { id: 1, reference: "A2", phone: "244923000111", event: "recovery_paid", meta: null, createdAt: "2026-12-08T10:00:00Z" },
        { id: 2, reference: "Z", phone: "244923000999", event: "recovery_paid", meta: null, createdAt: "2026-12-02T10:00:00Z" },
        { id: 3, reference: "Y", phone: null, event: "modal_open", meta: null, createdAt: "2026-12-08T10:00:00Z" }
      ]
    }));

    const stats = await storage.getPaymentFunnelStats(3);

    expect(stats.map(s => s.weekStart)).toEqual(["2026-11-23", "2026-11-30", "2026-12-07"]);
    expect(stats[0]).toEqual({ weekStart: "2026-11-23", tried: 0, paid: 0, rate: 0, recoveredPaid: 0 });
    expect(stats[1]).toEqual({ weekStart: "2026-11-30", tried: 1, paid: 0, rate: 0, recoveredPaid: 1 });
    expect(stats[2]).toMatchObject({ weekStart: "2026-12-07", tried: 3, paid: 1, recoveredPaid: 1 });
    expect(stats[2].rate).toBeCloseTo(1 / 3, 10);
    expect(typeof stats[2].rate).toBe("number");
  });
});

describe("removeOptOut (fallback JSON)", () => {
  it("remove também a variante antiga sem prefixo 244", async () => {
    fs.writeFileSync(file, JSON.stringify({
      leads: [],
      checkouts: [],
      optOuts: [
        { phone: "923000111", reason: null, createdAt: "2026-12-01T00:00:00Z" },
        { phone: "244923000111", reason: null, createdAt: "2026-12-02T00:00:00Z" },
        { phone: "244923000222", reason: null, createdAt: "2026-12-03T00:00:00Z" }
      ]
    }));
    expect(await storage.removeOptOut("+244 923 000 111")).toBe(true);
    const left = await storage.listOptOuts();
    expect(left.map(o => o.phone)).toEqual(["244923000222"]);
  });

  it("devolve false (e não lança) quando a remoção falha", async () => {
    fs.writeFileSync(file, "{ not json");
    expect(await storage.removeOptOut("923000111")).toBe(false);
  });
});
