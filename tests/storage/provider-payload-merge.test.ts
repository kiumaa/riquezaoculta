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
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "payload-merge-"));
  fs.mkdirSync(path.join(tmp, "data"));
  file = path.join(tmp, "data", "runtime.json");
  vi.spyOn(process, "cwd").mockReturnValue(tmp);
  storage = await import("@/lib/storage");
});

afterAll(() => {
  vi.restoreAllMocks();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function checkout(reference: string, providerPayload: unknown): CheckoutRecord {
  const now = new Date().toISOString();
  return {
    reference,
    name: "Ana",
    phone: "244923000111",
    amount: 2499,
    entity: "modal",
    paymentReference: reference,
    status: "pending",
    providerPayload,
    createdAt: now,
    updatedAt: now
  };
}

describe("mergeProviderPayload", () => {
  it("catalog, product e orderBump nossos ganham ao payload do provider", () => {
    const merged = storage.mergeProviderPayload(
      { flow: "modal", catalog: "v2", product: "ebook", orderBump: false },
      { status: "paid", catalog: "v1", product: "quiz", orderBump: true, id: 9 }
    ) as Record<string, unknown>;
    expect(merged).toMatchObject({ flow: "modal", catalog: "v2", product: "ebook", orderBump: false, status: "paid", id: 9 });
  });

  it("o provider não consegue acrescentar chaves de direito que o checkout não tinha (v1 fica v1)", () => {
    const merged = storage.mergeProviderPayload(
      { flow: "modal", product: "ebook", orderBump: false },
      { catalog: "v2", status: "paid" }
    ) as Record<string, unknown>;
    expect("catalog" in merged).toBe(false);
    expect(merged.status).toBe("paid");
  });

  it("payload antigo vazio: as chaves de direito do provider são descartadas", () => {
    const merged = storage.mergeProviderPayload(null, { catalog: "v2", orderBump: true, status: "paid" }) as Record<string, unknown>;
    expect(merged).toEqual({ status: "paid" });
  });
});

describe("markCheckoutPaid (fallback JSON)", () => {
  it("um webhook com catalog/orderBump não muda o direito gravado", async () => {
    fs.writeFileSync(
      file,
      JSON.stringify({ leads: [], checkouts: [checkout("ROV2-A", { flow: "modal", catalog: "v2", product: "ebook", orderBump: false })] })
    );
    expect(await storage.markCheckoutPaid("ROV2-A", { status: "paid", orderBump: true, catalog: "v1", product: "quiz" })).toBe(true);
    const saved = await storage.findCheckout("ROV2-A");
    expect(saved?.status).toBe("paid");
    expect(saved?.providerPayload).toMatchObject({ catalog: "v2", product: "ebook", orderBump: false, status: "paid" });
  });
});
