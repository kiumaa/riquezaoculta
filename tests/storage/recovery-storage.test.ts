import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { CheckoutRecord } from "@/lib/types";

vi.mock("@/lib/db", () => ({ db: null }));

type Storage = typeof import("@/lib/storage");
let storage: Storage;
let tmp: string;
let file: string;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "recovery-storage-"));
  fs.mkdirSync(path.join(tmp, "data"));
  file = path.join(tmp, "data", "runtime.json");
  vi.spyOn(process, "cwd").mockReturnValue(tmp);
  storage = await import("@/lib/storage");
});

afterAll(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
function mk(reference: string, status: CheckoutRecord["status"], createdAt: string): CheckoutRecord {
  return { reference, name: "x", phone: "244923000111", amount: 1, entity: "modal", paymentReference: reference, status, createdAt, updatedAt: createdAt };
}

describe("listCheckoutsSince (fallback JSON)", () => {
  it("filtra estado e janela, mais recente primeiro, com limite", async () => {
    fs.writeFileSync(file, JSON.stringify({
      leads: [],
      checkouts: [
        mk("A", "pending", ago(30)),
        mk("B", "failed", ago(10)),
        mk("C", "paid", ago(5)),
        mk("D", "pending", ago(60 * 25)),
        mk("E", "pending", ago(1))
      ]
    }));
    const since = new Date(Date.now() - 24 * 3_600_000);
    const all = await storage.listCheckoutsSince({ since, statuses: ["pending", "failed"], limit: 10 });
    expect(all.map(c => c.reference)).toEqual(["E", "B", "A"]);
    const two = await storage.listCheckoutsSince({ since, statuses: ["pending"], limit: 1 });
    expect(two.map(c => c.reference)).toEqual(["E"]);
  });

  it("em erro devolve [] (sem envios)", async () => {
    fs.writeFileSync(file, "{não é json");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await storage.listCheckoutsSince({ since: new Date(0), statuses: ["pending"], limit: 10 })).toEqual([]);
  });
});

describe("getOptOutStatus", () => {
  it("opted_out / not_opted_out / unknown (erro)", async () => {
    fs.writeFileSync(file, JSON.stringify({ leads: [], checkouts: [], optOuts: [] }));
    await storage.addOptOut("923000111");
    expect(await storage.getOptOutStatus("+244 923 000 111")).toBe("opted_out");
    expect(await storage.getOptOutStatus("923000999")).toBe("not_opted_out");

    fs.writeFileSync(file, "{não é json");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await storage.getOptOutStatus("923000111")).toBe("unknown");
    // A recuperação continua fail-closed.
    expect(await storage.isPhoneOptedOut("923000999")).toBe(true);
  });
});
