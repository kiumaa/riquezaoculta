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
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pending-reuse-"));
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
function pending(reference: string, payload: Record<string, unknown>, createdAt: string): CheckoutRecord {
  return {
    reference,
    name: "Ana",
    phone: "244923000111",
    amount: 2499,
    entity: "modal",
    paymentReference: reference,
    status: "pending",
    providerPayload: { flow: "modal", product: "ebook", orderBump: false, modalUrl: "https://pay.kbagency.me/m/x", ...payload },
    createdAt,
    updatedAt: createdAt
  };
}

const query = { phone: "923000111", product: "ebook", orderBump: false, sinceMs: 30 * 60_000 };

describe("findRecentPendingModalCheckout (fallback JSON)", () => {
  it("ignora um pending v1 (sem catalog), mesmo sendo o mais recente", async () => {
    fs.writeFileSync(file, JSON.stringify({
      leads: [],
      checkouts: [pending("V1-NEW", {}, ago(1)), pending("V2-OLD", { catalog: "v2" }, ago(5))]
    }));
    const found = await storage.findRecentPendingModalCheckout(query);
    expect(found?.reference).toBe("V2-OLD");
  });

  it("só há pending v1 → null (cria cobrança nova)", async () => {
    fs.writeFileSync(file, JSON.stringify({ leads: [], checkouts: [pending("V1-ONLY", {}, ago(1))] }));
    expect(await storage.findRecentPendingModalCheckout(query)).toBeNull();
  });

  it("o VIP conta: pending sem VIP não serve a quem pede VIP (e vice-versa); checkout antigo = sem VIP", async () => {
    fs.writeFileSync(file, JSON.stringify({
      leads: [],
      checkouts: [pending("SEM-VIP", { catalog: "v2", vipBump: false }, ago(3)), pending("COM-VIP", { catalog: "v2", vipBump: true }, ago(6)), pending("ANTIGO", { catalog: "v2" }, ago(9))]
    }));
    expect((await storage.findRecentPendingModalCheckout({ ...query, vipBump: true }))?.reference).toBe("COM-VIP");
    expect((await storage.findRecentPendingModalCheckout({ ...query, vipBump: false }))?.reference).toBe("SEM-VIP");
    expect((await storage.findRecentPendingModalCheckout(query))?.reference).toBe("SEM-VIP");
  });
});

describe("grantVipAccess (fallback JSON)", () => {
  const paid = (reference: string, payload: Record<string, unknown>, status: CheckoutRecord["status"] = "paid"): CheckoutRecord => ({
    ...pending(reference, payload, ago(10)),
    status
  });

  it("dá vipBump:true a um checkout pago, mantém o resto do payload e é idempotente", async () => {
    fs.writeFileSync(file, JSON.stringify({ leads: [], checkouts: [paid("PAGO", { catalog: "v2", product: "ebook", vipBump: false, confirmationSent: true })] }));
    expect(await storage.grantVipAccess("PAGO")).toBe(true);
    const after = (await storage.findCheckout("PAGO"))!.providerPayload as Record<string, unknown>;
    expect(after).toMatchObject({ catalog: "v2", product: "ebook", vipBump: true, confirmationSent: true });
    expect(typeof after.vipGrantedAt).toBe("string");
    expect(await storage.grantVipAccess("PAGO")).toBe(true);
    expect(((await storage.findCheckout("PAGO"))!.providerPayload as Record<string, unknown>).vipGrantedAt).toBe(after.vipGrantedAt);
  });

  it("recusa checkout por pagar ou inexistente", async () => {
    fs.writeFileSync(file, JSON.stringify({ leads: [], checkouts: [paid("POR-PAGAR", { catalog: "v2", vipBump: false }, "pending")] }));
    expect(await storage.grantVipAccess("POR-PAGAR")).toBe(false);
    expect(((await storage.findCheckout("POR-PAGAR"))!.providerPayload as Record<string, unknown>).vipBump).toBe(false);
    expect(await storage.grantVipAccess("NAO-EXISTE")).toBe(false);
  });
});
