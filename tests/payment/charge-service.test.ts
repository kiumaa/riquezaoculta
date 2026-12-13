import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckoutRecord } from "@/lib/types";

const storage = vi.hoisted(() => ({
  getSettings: vi.fn(),
  insertCheckout: vi.fn(),
  findCheckout: vi.fn(),
  updateCheckoutStatus: vi.fn(),
  insertFunnelEvent: vi.fn(),
  findRecentPendingModalCheckout: vi.fn()
}));
const paykb = vi.hoisted(() => ({ createModalCharge: vi.fn() }));

vi.mock("@/lib/storage", () => storage);
vi.mock("@/lib/providers/payment/paykb", () => paykb);

import { chargeBodySchema, createOrReuseModalCharge } from "@/lib/payment/charge-service";
import { extractMetaMatch } from "@/lib/capi";
import { signResumeToken } from "@/lib/recovery/resume-token";

const none = { ownedRefs: [] as string[] };
const base = { name: "Ana Silva", phone: "923 000 000", product: "ebook" as const, orderBump: false };

function pending(over: Partial<CheckoutRecord> = {}): CheckoutRecord {
  return {
    reference: "ROV2-OLD",
    name: "Ana Silva",
    phone: "244923000000",
    amount: 2499,
    entity: "modal",
    paymentReference: "ROV2-OLD",
    status: "pending",
    providerPayload: { flow: "modal", catalog: "v2", product: "ebook", orderBump: false, modalUrl: "https://pay.kbagency.me/m/old?token=secret" },
    createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    updatedAt: new Date().toISOString(),
    ...over
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("JWT_SECRET", "test-secret");
  storage.getSettings.mockResolvedValue({ priceOriginal: 4500, pricePromo: 2499, priceQuiz: 1000, priceOrderBump: 999, priceVipBump: 999 });
  storage.insertCheckout.mockResolvedValue(undefined);
  storage.updateCheckoutStatus.mockResolvedValue(true);
  storage.insertFunnelEvent.mockResolvedValue(undefined);
  storage.findCheckout.mockResolvedValue(null);
  storage.findRecentPendingModalCheckout.mockResolvedValue(null);
  paykb.createModalCharge.mockResolvedValue({ mode: "live", modalUrl: "https://pay.kbagency.me/m/new", raw: { id: 1 } });
});

describe("chargeBodySchema", () => {
  it("rejeita campos desconhecidos como amount", () => {
    expect(chargeBodySchema.safeParse({ ...base, amount: 1 }).success).toBe(false);
  });
  it("aplica defaults", () => {
    const r = chargeBodySchema.parse({ name: "Ana", phone: "923000000" });
    expect(r.product).toBe("ebook");
    expect(r.orderBump).toBe(false);
  });
});

describe("createOrReuseModalCharge", () => {
  it("orderBump true com priceOrderBump 999 → amount 3498", async () => {
    const r = await createOrReuseModalCharge({ ...base, orderBump: true }, none);
    expect(r.reused).toBe(false);
    expect(storage.insertCheckout).toHaveBeenCalledTimes(1);
    expect(storage.insertCheckout.mock.calls[0][0].amount).toBe(3498);
    expect(paykb.createModalCharge.mock.calls[0][0].amount).toBe(3498);
    expect(r.reference).toMatch(/^ROV2-[0-9A-Z]+-[0-9A-Z]{8}$/);
  });

  it("vipBump true → soma 999, grava vipBump e põe o Grupo VIP na descrição", async () => {
    await createOrReuseModalCharge({ ...base, vipBump: true }, none);
    const rec = storage.insertCheckout.mock.calls[0][0];
    expect(rec.amount).toBe(3498);
    expect(rec.providerPayload.vipBump).toBe(true);
    expect(paykb.createModalCharge.mock.calls[0][0].description).toBe("Riqueza Oculta: O Método + Grupo VIP");
  });

  it("os dois bumps → 4497; sem vipBump grava vipBump false (não é um checkout antigo)", async () => {
    await createOrReuseModalCharge({ ...base, orderBump: true, vipBump: true }, none);
    expect(storage.insertCheckout.mock.calls[0][0].amount).toBe(4497);
    await createOrReuseModalCharge({ ...base }, none);
    expect(storage.insertCheckout.mock.calls[1][0].providerPayload.vipBump).toBe(false);
  });

  it("a procura de pending recente inclui vipBump", async () => {
    await createOrReuseModalCharge({ ...base, vipBump: true }, none);
    expect(storage.findRecentPendingModalCheckout).toHaveBeenCalledWith(expect.objectContaining({ vipBump: true }));
  });

  it("retryReference sem VIP e pedido com VIP → nova cobrança (o valor é outro)", async () => {
    storage.findCheckout.mockResolvedValue(pending({ providerPayload: { flow: "modal", catalog: "v2", product: "ebook", orderBump: false, vipBump: false, modalUrl: "https://pay.kbagency.me/m/old" } }));
    const r = await createOrReuseModalCharge({ ...base, vipBump: true, retryReference: "ROV2-OLD" }, { ownedRefs: ["ROV2-OLD"] });
    expect(r.reused).toBe(false);
    expect(storage.insertCheckout.mock.calls[0][0].amount).toBe(3498);
  });

  it("retryReference igual (com VIP) → reutiliza", async () => {
    storage.findCheckout.mockResolvedValue(pending({ amount: 3498, providerPayload: { flow: "modal", catalog: "v2", product: "ebook", orderBump: false, vipBump: true, modalUrl: "https://pay.kbagency.me/m/old" } }));
    const r = await createOrReuseModalCharge({ ...base, vipBump: true, retryReference: "ROV2-OLD" }, { ownedRefs: ["ROV2-OLD"] });
    expect(r).toEqual({ reference: "ROV2-OLD", modalUrl: "https://pay.kbagency.me/m/old", reused: true });
  });

  it("grava catalog v2 e cobra com a descrição do catálogo v2", async () => {
    await createOrReuseModalCharge({ ...base, orderBump: true }, none);
    expect(storage.insertCheckout.mock.calls[0][0].providerPayload.catalog).toBe("v2");
    expect(paykb.createModalCharge.mock.calls[0][0].description).toBe("Riqueza Oculta: O Método + 1M em Uma Semana");
  });

  it("insere o checkout ANTES de chamar a PayKB e grava modalUrl + pay_click", async () => {
    const order: string[] = [];
    storage.insertCheckout.mockImplementation(async () => { order.push("insert"); });
    paykb.createModalCharge.mockImplementation(async () => { order.push("paykb"); return { mode: "live", modalUrl: "https://pay.kbagency.me/m/new", raw: { id: 1 } }; });
    const r = await createOrReuseModalCharge({ ...base, fbp: "fb.1.123", fbc: "fb.1.456" }, { ip: "1.2.3.4", userAgent: "UA", ownedRefs: [] });
    expect(order).toEqual(["insert", "paykb"]);
    const rec = storage.insertCheckout.mock.calls[0][0];
    expect(rec.entity).toBe("modal");
    expect(rec.phone).toBe("244923000000");
    expect(rec.providerPayload).toMatchObject({ flow: "modal", product: "ebook", orderBump: false, clientIpAddress: "1.2.3.4", clientUserAgent: "UA" });
    expect(extractMetaMatch(rec.providerPayload)).toEqual({ fbp: "fb.1.123", fbc: "fb.1.456", clientIpAddress: "1.2.3.4", clientUserAgent: "UA" });
    expect(storage.updateCheckoutStatus).toHaveBeenCalledWith(r.reference, "pending", { modalUrl: "https://pay.kbagency.me/m/new", charge: { id: 1 } });
    expect(storage.insertFunnelEvent).toHaveBeenCalledWith({ event: "pay_click", reference: r.reference, phone: "244923000000" });
  });

  it("reutiliza checkout modal pending recente do mesmo telefone/produto/bump", async () => {
    storage.findRecentPendingModalCheckout.mockResolvedValue(pending());
    const first = await createOrReuseModalCharge({ ...base, phone: "+244 923 000 000" }, { ownedRefs: ["ROV2-OLD"] });
    expect(first).toEqual({ reference: "ROV2-OLD", modalUrl: "https://pay.kbagency.me/m/old?token=secret", reused: true });
    expect(paykb.createModalCharge).not.toHaveBeenCalled();
    expect(storage.insertCheckout).not.toHaveBeenCalled();
    expect(storage.findRecentPendingModalCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ phone: "244923000000", product: "ebook", orderBump: false, sinceMs: 30 * 60_000 })
    );
  });

  it("mesmo cenário SEM a ref em ownedRefs → nova cobrança (sem IDOR)", async () => {
    storage.findRecentPendingModalCheckout.mockResolvedValue(pending());
    const r = await createOrReuseModalCharge({ ...base, phone: "+244 923 000 000" }, none);
    expect(r.reused).toBe(false);
    expect(r.reference).not.toBe("ROV2-OLD");
    expect(paykb.createModalCharge).toHaveBeenCalledTimes(1);
  });

  // Pending v1 (sem `catalog`, criado antes do deploy do funil novo): reutilizá-lo daria ao
  // comprador v2 os entregáveis v1. Tem de criar uma cobrança nova, nos dois caminhos.
  const v1Payload = { flow: "modal", product: "ebook", orderBump: false, modalUrl: "https://pay.kbagency.me/m/old?token=secret" };

  it("pending recente v1 (sem catalog) possuído → não reutiliza, nova cobrança v2", async () => {
    storage.findRecentPendingModalCheckout.mockResolvedValue(pending({ providerPayload: v1Payload }));
    const r = await createOrReuseModalCharge(base, { ownedRefs: ["ROV2-OLD"] });
    expect(r.reused).toBe(false);
    expect(r.reference).not.toBe("ROV2-OLD");
    expect(paykb.createModalCharge).toHaveBeenCalledTimes(1);
    expect(storage.insertCheckout.mock.calls[0][0].providerPayload.catalog).toBe("v2");
  });

  it("retryReference v1 (sem catalog) possuída → não reutiliza, nova cobrança v2", async () => {
    storage.findCheckout.mockResolvedValue(pending({ providerPayload: v1Payload }));
    const r = await createOrReuseModalCharge({ ...base, retryReference: "ROV2-OLD" }, { ownedRefs: ["ROV2-OLD"] });
    expect(r.reused).toBe(false);
    expect(paykb.createModalCharge).toHaveBeenCalledTimes(1);
    expect(storage.insertCheckout.mock.calls[0][0].providerPayload.catalog).toBe("v2");
  });

  it("retryReference não possuída → nova cobrança", async () => {
    storage.findCheckout.mockResolvedValue(pending());
    const r = await createOrReuseModalCharge({ ...base, retryReference: "ROV2-OLD" }, none);
    expect(r.reused).toBe(false);
  });

  it("retryReference possuída mas orderBump diferente → nova cobrança", async () => {
    storage.findCheckout.mockResolvedValue(pending());
    const r = await createOrReuseModalCharge({ ...base, orderBump: true, retryReference: "ROV2-OLD" }, { ownedRefs: ["ROV2-OLD"] });
    expect(r.reused).toBe(false);
    expect(storage.insertCheckout.mock.calls[0][0].amount).toBe(3498);
  });

  it("modalUrl fora da allowlist → checkout failed e erro (a rota responde 502)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    paykb.createModalCharge.mockResolvedValue({ mode: "live", modalUrl: "https://evil.example/m/new", raw: {} });
    await expect(createOrReuseModalCharge(base, none)).rejects.toThrow(/modalUrl/);
    const ref = storage.insertCheckout.mock.calls[0][0].reference;
    expect(storage.updateCheckoutStatus).toHaveBeenCalledWith(ref, "failed", { reason: "modal_url_not_allowed" });
    expect(storage.insertFunnelEvent).not.toHaveBeenCalled();
  });

  it("simulado fora de produção é aceite", async () => {
    paykb.createModalCharge.mockResolvedValue({ mode: "simulated", modalUrl: "/checkout/simulado?ref=x", raw: {} });
    const r = await createOrReuseModalCharge(base, none);
    expect(r.modalUrl).toBe("/checkout/simulado?ref=x");
  });

  it("modalUrl guardado fora da allowlist não é reutilizado", async () => {
    storage.findCheckout.mockResolvedValue(pending({ providerPayload: { flow: "modal", product: "ebook", orderBump: false, modalUrl: "https://evil.example/m" } }));
    const r = await createOrReuseModalCharge({ ...base, retryReference: "ROV2-OLD" }, { ownedRefs: ["ROV2-OLD"] });
    expect(r.reused).toBe(false);
    expect(paykb.createModalCharge).toHaveBeenCalledTimes(1);
  });

  it("o schema aceita vipBump boolean e rejeita outros tipos", () => {
    expect(chargeBodySchema.safeParse({ name: "Ana Silva", phone: "923000000", vipBump: true }).success).toBe(true);
    expect(chargeBodySchema.safeParse({ name: "Ana Silva", phone: "923000000", vipBump: 999 }).success).toBe(false);
  });

  it("telefone inválido é rejeitado pelo schema", () => {
    expect(chargeBodySchema.safeParse({ ...base, phone: "abcdefgh" }).success).toBe(false);
  });

  it("retryReference pending do mesmo telefone com modalUrl → reutiliza", async () => {
    storage.findCheckout.mockResolvedValue(pending());
    const r = await createOrReuseModalCharge({ ...base, retryReference: "ROV2-OLD" }, { ownedRefs: ["ROV2-OLD"] });
    expect(r.reused).toBe(true);
    expect(r.reference).toBe("ROV2-OLD");
    expect(paykb.createModalCharge).not.toHaveBeenCalled();
  });

  it("ref possuída (cookie) já paga para o mesmo produto → devolve paidReference, sem nova cobrança", async () => {
    storage.findCheckout.mockImplementation(async (ref: string) => (ref === "ROV2-OLD" ? pending({ status: "paid" }) : null));
    const r = await createOrReuseModalCharge({ ...base, retryReference: "ROV2-OLD" }, { ownedRefs: ["ROV2-X", "ROV2-OLD"] });
    expect(r).toEqual({ paidReference: "ROV2-OLD" });
    expect(paykb.createModalCharge).not.toHaveBeenCalled();
    expect(storage.insertCheckout).not.toHaveBeenCalled();
  });

  it("ref possuída paga, mesmo sem retryReference (novo clique em Pagar) → paidReference", async () => {
    storage.findCheckout.mockImplementation(async (ref: string) => (ref === "ROV2-OLD" ? pending({ status: "paid" }) : null));
    const r = await createOrReuseModalCharge(base, { ownedRefs: ["ROV2-OLD"] });
    expect(r).toEqual({ paidReference: "ROV2-OLD" });
  });

  it("ref possuída paga do catálogo v1 (sem catalog) → nova cobrança v2, não reutiliza a compra antiga", async () => {
    storage.findCheckout.mockResolvedValue(
      pending({ status: "paid", providerPayload: { flow: "modal", product: "ebook", orderBump: false } })
    );
    const r = await createOrReuseModalCharge(base, { ownedRefs: ["ROV2-OLD"] });
    expect("paidReference" in r).toBe(false);
    expect(paykb.createModalCharge).toHaveBeenCalledTimes(1);
    expect(storage.insertCheckout.mock.calls[0][0].providerPayload.catalog).toBe("v2");
  });

  it("ref possuída paga mas de OUTRO produto → nova cobrança", async () => {
    storage.findCheckout.mockResolvedValue(pending({ status: "paid", providerPayload: { flow: "modal", product: "quiz", orderBump: false } }));
    const r = await createOrReuseModalCharge(base, { ownedRefs: ["ROV2-OLD"] });
    expect("paidReference" in r).toBe(false);
    expect(paykb.createModalCharge).toHaveBeenCalledTimes(1);
  });

  it("checkout pago do mesmo telefone mas NÃO possuído (sem cookie) → nova cobrança (o telefone nunca basta)", async () => {
    storage.findCheckout.mockResolvedValue(pending({ status: "paid" }));
    const r = await createOrReuseModalCharge({ ...base, retryReference: "ROV2-OLD" }, none);
    expect("paidReference" in r).toBe(false);
    expect(paykb.createModalCharge).toHaveBeenCalledTimes(1);
  });

  it("retryReference de outro telefone → não reutiliza", async () => {
    storage.findCheckout.mockResolvedValue(pending({ phone: "244911111111" }));
    const r = await createOrReuseModalCharge({ ...base, retryReference: "ROV2-OLD" }, { ownedRefs: ["ROV2-OLD"] });
    expect(r.reused).toBe(false);
  });

  it("resumeToken válido grava recoveredFrom", async () => {
    const resumeToken = await signResumeToken("ROV2-PREV");
    await createOrReuseModalCharge({ ...base, resumeToken }, none);
    expect(storage.insertCheckout.mock.calls[0][0].providerPayload.recoveredFrom).toBe("ROV2-PREV");
  });

  it("resumeToken inválido é ignorado sem erro", async () => {
    await createOrReuseModalCharge({ ...base, resumeToken: "lixo" }, none);
    expect(storage.insertCheckout.mock.calls[0][0].providerPayload.recoveredFrom).toBeUndefined();
  });

  it("falha da PayKB → checkout failed com charge_error e o erro sobe", async () => {
    paykb.createModalCharge.mockRejectedValue(new Error("boom"));
    await expect(createOrReuseModalCharge(base, none)).rejects.toThrow("boom");
    const ref = storage.insertCheckout.mock.calls[0][0].reference;
    expect(storage.updateCheckoutStatus).toHaveBeenCalledWith(ref, "failed", { reason: "charge_error" });
    expect(storage.insertFunnelEvent).not.toHaveBeenCalled();
  });
});
