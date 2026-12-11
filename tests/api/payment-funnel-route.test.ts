import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({ getPaymentFunnelStats: vi.fn() }));
const adminAuth = vi.hoisted(() => ({ isAdmin: vi.fn() }));
vi.mock("@/lib/storage", () => storage);
vi.mock("@/lib/admin-auth", () => adminAuth);

import { GET } from "@/app/api/admin/payment-funnel/route";

beforeEach(() => {
  vi.clearAllMocks();
  adminAuth.isAdmin.mockResolvedValue(true);
});

describe("GET /api/admin/payment-funnel", () => {
  it("sem admin → 401", async () => {
    adminAuth.isAdmin.mockResolvedValue(false);
    expect((await GET()).status).toBe(401);
    expect(storage.getPaymentFunnelStats).not.toHaveBeenCalled();
  });

  it("devolve as semanas", async () => {
    const weeks = [{ weekStart: "2026-12-07", tried: 2, paid: 1, rate: 0.5, recoveredPaid: 0 }];
    storage.getPaymentFunnelStats.mockResolvedValue(weeks);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ weeks });
  });

  it("erro (p.ex. tabela funnel_events antes da migração 0003) → 200 com [] e regista o erro", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    storage.getPaymentFunnelStats.mockRejectedValue(new Error('relation "funnel_events" does not exist'));
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ weeks: [] });
    expect(err).toHaveBeenCalled();
  });
});
