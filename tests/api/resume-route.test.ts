import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({ findCheckout: vi.fn(), insertFunnelEvent: vi.fn() }));
const token = vi.hoisted(() => ({ verifyResumeToken: vi.fn(), signResumeToken: vi.fn() }));
vi.mock("@/lib/storage", () => storage);
vi.mock("@/lib/recovery/resume-token", () => token);

import { GET } from "@/app/checkout/retomar/[token]/route";

async function open(t: string) {
  const req = new NextRequest(`https://loja.test/checkout/retomar/${encodeURIComponent(t)}`);
  return GET(req, { params: Promise.resolve({ token: t }) });
}

beforeEach(() => {
  vi.clearAllMocks();
  storage.insertFunnelEvent.mockResolvedValue(undefined);
});

describe("GET /checkout/retomar/[token]", () => {
  it("token válido → evento recovery_link_open e 302 para o checkout com produto e token", async () => {
    token.verifyResumeToken.mockResolvedValue("R1");
    storage.findCheckout.mockResolvedValue({ reference: "R1", phone: "244923000111", status: "pending", providerPayload: { product: "quiz" } });
    const res = await open("a.b+c");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://loja.test/checkout/pagamento?product=quiz&r=a.b%2Bc");
    expect(storage.insertFunnelEvent).toHaveBeenCalledWith({ event: "recovery_link_open", reference: "R1", phone: "244923000111" });
  });

  it("checkout já pago → página de acesso, nunca um checkout novo", async () => {
    token.verifyResumeToken.mockResolvedValue("R 1");
    storage.findCheckout.mockResolvedValue({ reference: "R 1", phone: "x", status: "paid", providerPayload: { product: "quiz" } });
    const res = await open("t");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://loja.test/acesso?ref=R%201");
  });

  it("grupo VIP avulso por pagar → volta ao acesso do checkout principal, nunca ao checkout do produto", async () => {
    token.verifyResumeToken.mockResolvedValue("ADDON1");
    storage.findCheckout.mockResolvedValue({ reference: "ADDON1", phone: "x", status: "pending", providerPayload: { product: "vip_addon", vipFor: "MAIN 1" } });
    const res = await open("t");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://loja.test/acesso?ref=MAIN%201");
  });

  it("produto desconhecido → ebook", async () => {
    token.verifyResumeToken.mockResolvedValue("R1");
    storage.findCheckout.mockResolvedValue({ reference: "R1", phone: "x", providerPayload: { product: "<script>" } });
    expect((await open("t")).headers.get("location")).toBe("https://loja.test/checkout/pagamento?product=ebook&r=t");
  });

  it("token inválido ou checkout inexistente → checkout normal, sem evento", async () => {
    token.verifyResumeToken.mockResolvedValue(null);
    expect((await open("mau")).headers.get("location")).toBe("https://loja.test/checkout/pagamento");
    token.verifyResumeToken.mockResolvedValue("R404");
    storage.findCheckout.mockResolvedValue(null);
    expect((await open("t")).headers.get("location")).toBe("https://loja.test/checkout/pagamento");
    expect(storage.insertFunnelEvent).not.toHaveBeenCalled();
  });
});
