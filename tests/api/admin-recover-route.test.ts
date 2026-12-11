import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  isAdmin: vi.fn(),
  findCheckout: vi.fn(),
  sendRecoverySms: vi.fn()
}));

vi.mock("@/lib/admin-auth", () => ({ isAdmin: mocks.isAdmin }));
vi.mock("@/lib/storage", () => ({ findCheckout: mocks.findCheckout }));
vi.mock("@/lib/communication-service", () => ({ sendRecoverySms: mocks.sendRecoverySms }));

import { POST } from "@/app/api/admin/recover/route";
import { NextRequest } from "next/server";

function req(body: unknown) {
  return new NextRequest("http://localhost/api/admin/recover", { method: "POST", body: JSON.stringify(body) });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isAdmin.mockResolvedValue(true);
  mocks.sendRecoverySms.mockResolvedValue(true);
  mocks.findCheckout.mockResolvedValue({
    reference: "ROV2-A",
    name: "Ana",
    phone: "244923000000",
    status: "pending",
    providerPayload: { catalog: "v2", product: "ebook" }
  });
});

describe("POST /api/admin/recover", () => {
  it("o SMS manual leva ao checkout, não à /resultado", async () => {
    const res = await POST(req({ reference: "ROV2-A" }));
    expect(res.status).toBe(200);
    const url = mocks.sendRecoverySms.mock.calls[0][2] as string;
    expect(url).toBe("riquezaoculta.vercel.app/checkout/pagamento?product=ebook");
    expect(url).not.toContain("/resultado");
  });
});
