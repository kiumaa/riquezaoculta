import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const isAdmin = vi.fn();
const addOptOut = vi.fn();
const removeOptOut = vi.fn();
const listOptOuts = vi.fn();

vi.mock("@/lib/admin-auth", () => ({ isAdmin: () => isAdmin() }));
vi.mock("@/lib/storage", () => ({
  addOptOut: (...a: unknown[]) => addOptOut(...a),
  removeOptOut: (...a: unknown[]) => removeOptOut(...a),
  listOptOuts: () => listOptOuts()
}));

import { DELETE, GET, POST } from "@/app/api/admin/optouts/route";

const req = (method: string, body?: unknown) =>
  new NextRequest("http://localhost/api/admin/optouts", { method, body: body === undefined ? undefined : JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  isAdmin.mockResolvedValue(true);
  addOptOut.mockResolvedValue(true);
  listOptOuts.mockResolvedValue([]);
  removeOptOut.mockResolvedValue(true);
});

describe("/api/admin/optouts", () => {
  it("401 sem admin nos três métodos, sem tocar no storage", async () => {
    isAdmin.mockResolvedValue(false);
    expect((await GET()).status).toBe(401);
    expect((await POST(req("POST", { phone: "923000111" }))).status).toBe(401);
    expect((await DELETE(req("DELETE", { phone: "923000111" }))).status).toBe(401);
    expect(addOptOut).not.toHaveBeenCalled();
    expect(removeOptOut).not.toHaveBeenCalled();
  });

  it("POST 400 com telefone inválido", async () => {
    expect((await POST(req("POST", { phone: "12" }))).status).toBe(400);
    expect((await POST(req("POST", {}))).status).toBe(400);
    expect(addOptOut).not.toHaveBeenCalled();
  });

  it("POST grava e DELETE remove", async () => {
    const res = await POST(req("POST", { phone: "923000111", reason: "pediu SAIR" }));
    expect(res.status).toBe(200);
    expect(addOptOut).toHaveBeenCalledWith("923000111", "pediu SAIR");
    expect((await DELETE(req("DELETE", { phone: "923000111" }))).status).toBe(200);
    expect(removeOptOut).toHaveBeenCalledWith("923000111");
  });

  it("DELETE 500 quando a remoção falha", async () => {
    removeOptOut.mockResolvedValue(false);
    expect((await DELETE(req("DELETE", { phone: "923000111" }))).status).toBe(500);
  });

  it("DELETE 400 com telefone inválido; GET devolve a lista", async () => {
    expect((await DELETE(req("DELETE", { phone: "x" }))).status).toBe(400);
    listOptOuts.mockResolvedValue([{ phone: "244923000111", reason: null, createdAt: "2026-12-01T00:00:00Z" }]);
    const body = await (await GET()).json();
    expect(body.optouts).toHaveLength(1);
  });
});
