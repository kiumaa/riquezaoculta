import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const storage = vi.hoisted(() => ({ getFunnelStepCounts: vi.fn() }));
const adminAuth = vi.hoisted(() => ({ isAdmin: vi.fn() }));
vi.mock("@/lib/storage", () => storage);
vi.mock("@/lib/admin-auth", () => adminAuth);

import { GET } from "@/app/api/admin/funnel-steps/route";

const req = (qs: string) => new NextRequest(`http://localhost/api/admin/funnel-steps${qs}`);

beforeEach(() => {
  vi.clearAllMocks();
  adminAuth.isAdmin.mockResolvedValue(true);
});

describe("GET /api/admin/funnel-steps", () => {
  it("sem admin → 401", async () => {
    adminAuth.isAdmin.mockResolvedValue(false);
    expect((await GET(req("?days=7"))).status).toBe(401);
    expect(storage.getFunnelStepCounts).not.toHaveBeenCalled();
  });

  it.each(["?days=5", "", "?days=abc", "?days=7;DROP"])("days inválido (%s) → 400", async qs => {
    expect((await GET(req(qs))).status).toBe(400);
    expect(storage.getFunnelStepCounts).not.toHaveBeenCalled();
  });

  it("days=30 devolve as etapas", async () => {
    const steps = [{ event: "hook_view", visitors: 3 }];
    storage.getFunnelStepCounts.mockResolvedValue(steps);
    const res = await GET(req("?days=30"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ steps });
    expect(storage.getFunnelStepCounts).toHaveBeenCalledWith(30);
  });

  it("resultado vazio (erro na base de dados) → 500 com error", async () => {
    storage.getFunnelStepCounts.mockResolvedValue([]);
    const res = await GET(req("?days=7"));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBeTruthy();
  });
});
