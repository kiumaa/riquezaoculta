import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckoutRecord } from "@/lib/types";

const storage = vi.hoisted(() => ({
  markCheckoutPaid: vi.fn(),
  markCapiPurchase: vi.fn(async () => {}),
  listCapiPurchaseRetries: vi.fn(async () => []),
  grantVipAccess: vi.fn(),
  findCheckout: vi.fn(),
  markConfirmationSent: vi.fn(),
  updateCheckoutStatus: vi.fn(),
  recordAffiliateSale: vi.fn(),
  insertFunnelEvent: vi.fn()
}));
const capi = vi.hoisted(() => ({
  sendFBConversionPurchase: vi.fn(),
  extractMetaMatch: vi.fn(() => undefined),
  isMetaTestPhone: vi.fn(() => false)
}));
const comm = vi.hoisted(() => ({ sendOrderConfirmation: vi.fn() }));
const alerts = vi.hoisted(() => ({ sendAmountMismatchAlert: vi.fn() }));
// Por defeito `after` comporta-se como fora de um pedido (lança) → os efeitos correm logo (fallback).
const nextServer = vi.hoisted(() => ({ after: vi.fn() }));

vi.mock("@/lib/storage", () => storage);
vi.mock("@/lib/capi", () => capi);
vi.mock("@/lib/communication-service", () => comm);
vi.mock("@/lib/recovery/alerts", () => alerts);
vi.mock("next/server", () => nextServer);
const central = vi.hoisted(() => ({ sendCentralEvent: vi.fn() }));
vi.mock("@/lib/messaging/central-events", () => central);

import { amountsMatch, finalizePaidCheckout, isModalFlow } from "@/lib/payment/finalize";

function checkout(over: Partial<CheckoutRecord> = {}): CheckoutRecord {
  return {
    reference: "R1",
    name: "Ana",
    phone: "+244923000000",
    amount: 3498,
    entity: "modal",
    paymentReference: "R1",
    status: "pending",
    providerPayload: { flow: "modal" },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...over
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  storage.recordAffiliateSale.mockResolvedValue(undefined);
  storage.insertFunnelEvent.mockResolvedValue(undefined);
  storage.updateCheckoutStatus.mockResolvedValue(true);
  capi.sendFBConversionPurchase.mockResolvedValue(undefined);
  comm.sendOrderConfirmation.mockResolvedValue(true);
  central.sendCentralEvent.mockResolvedValue(true);
  alerts.sendAmountMismatchAlert.mockResolvedValue(undefined);
  nextServer.after.mockImplementation(() => {
    throw new Error("`after` was called outside a request scope");
  });
});

describe("amountsMatch", () => {
  it("compara valores numéricos e strings decimais", () => {
    expect(amountsMatch(3498, "3498.00")).toBe(true);
    expect(amountsMatch(3498, 3498)).toBe(true);
    expect(amountsMatch(3498, 2499)).toBe(false);
  });
  it("sem informação (null/undefined) aceita", () => {
    expect(amountsMatch(3498, undefined)).toBe(true);
    expect(amountsMatch(3498, null)).toBe(true);
  });
  it("valor não numérico não bate", () => {
    expect(amountsMatch(3498, "abc")).toBe(false);
  });
});

describe("isModalFlow", () => {
  it("lê providerPayload.flow", () => {
    expect(isModalFlow(checkout())).toBe(true);
    expect(isModalFlow(checkout({ providerPayload: {} }))).toBe(false);
    expect(isModalFlow(checkout({ providerPayload: undefined }))).toBe(false);
  });
});

describe("finalizePaidCheckout", () => {
  it("pagamento: avisa a Central com comprou (pára a Compra a meio) e grava o Purchase com a hora do pagamento", async () => {
    storage.markCheckoutPaid.mockResolvedValue(true);
    capi.sendFBConversionPurchase.mockResolvedValue("sent");
    const before = Date.now();
    await finalizePaidCheckout(checkout({ providerPayload: { flow: "modal", catalog: "v2" } }), { data: { amount: 3498 } });
    await vi.waitFor(() => expect(central.sendCentralEvent).toHaveBeenCalledWith({ evento: "comprou", telefone: "+244923000000", id: "R1" }));
    await vi.waitFor(() => expect(storage.markCapiPurchase).toHaveBeenCalledWith("R1", expect.objectContaining({ purchase: "sent", attempts: 1 })));
    const paidAt = capi.sendFBConversionPurchase.mock.calls[0][7] as Date;
    expect(paidAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  it("já pago: não volta a avisar a Central", async () => {
    storage.markCheckoutPaid.mockResolvedValue(false);
    await finalizePaidCheckout(checkout(), { data: { amount: 3498 } });
    expect(central.sendCentralEvent).not.toHaveBeenCalled();
  });

  it("checkout v2: a confirmação leva o nome Riqueza Oculta", async () => {
    storage.markCheckoutPaid.mockResolvedValue(true);
    await finalizePaidCheckout(checkout({ providerPayload: { flow: "modal", catalog: "v2" } }), { data: { amount: 3498 } });
    expect(comm.sendOrderConfirmation).toHaveBeenCalledWith(
      "+244923000000",
      "Ana",
      expect.objectContaining({ reference: "R1", productName: "Riqueza Oculta: O Método" })
    );
  });

  it("confirmação: vip false quando o checkout não comprou o grupo VIP; true no bump e em checkouts antigos", async () => {
    storage.markCheckoutPaid.mockResolvedValue(true);
    await finalizePaidCheckout(checkout({ providerPayload: { flow: "modal", catalog: "v2", vipBump: false } }), { data: { amount: 3498 } });
    expect(comm.sendOrderConfirmation).toHaveBeenLastCalledWith("+244923000000", "Ana", expect.objectContaining({ vip: false }));
    await finalizePaidCheckout(checkout({ reference: "R2", providerPayload: { flow: "modal", catalog: "v2", vipBump: true } }), { data: { amount: 3498 } });
    expect(comm.sendOrderConfirmation).toHaveBeenLastCalledWith("+244923000000", "Ana", expect.objectContaining({ vip: true }));
    await finalizePaidCheckout(checkout({ reference: "R3", providerPayload: { flow: "modal", catalog: "v2" } }), { data: { amount: 3498 } });
    expect(comm.sendOrderConfirmation).toHaveBeenLastCalledWith("+244923000000", "Ana", expect.objectContaining({ vip: true }));
  });

  it("checkout antigo (sem catalog): mantém o nome Guia 1M em Uma Semana", async () => {
    storage.markCheckoutPaid.mockResolvedValue(true);
    await finalizePaidCheckout(checkout(), { data: { amount: 3498 } });
    expect(comm.sendOrderConfirmation).toHaveBeenCalledWith(
      "+244923000000",
      "Ana",
      expect.objectContaining({ productName: "Guia 1M em Uma Semana" })
    );
  });

  it("chamadas paralelas: efeitos disparados apenas uma vez", async () => {
    storage.markCheckoutPaid.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const c = checkout();
    const raw = { data: { amount: 3498 } };
    const [a, b] = await Promise.all([finalizePaidCheckout(c, raw), finalizePaidCheckout(c, raw)]);
    expect([a, b].sort()).toEqual(["already", "paid"]);
    expect(comm.sendOrderConfirmation).toHaveBeenCalledTimes(1);
    expect(capi.sendFBConversionPurchase).toHaveBeenCalledTimes(1);
    expect(storage.recordAffiliateSale).toHaveBeenCalledTimes(1);
    expect(storage.insertFunnelEvent).toHaveBeenCalledTimes(1);
    expect(storage.insertFunnelEvent).toHaveBeenCalledWith(expect.objectContaining({ event: "paid", reference: "R1" }));
  });

  it("modal com valor diferente: amount_mismatch, não marca pago, alerta Pushcut aguardado", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let alerted = false;
    alerts.sendAmountMismatchAlert.mockImplementation(async () => {
      await new Promise(r => setTimeout(r, 5));
      alerted = true;
    });
    const r = await finalizePaidCheckout(checkout(), { data: { amount: 1 } });
    expect(r).toBe("amount_mismatch");
    expect(alerted).toBe(true);
    expect(alerts.sendAmountMismatchAlert).toHaveBeenCalledWith(expect.objectContaining({ reference: "R1" }), 1, "modal");
    expect(storage.markCheckoutPaid).not.toHaveBeenCalled();
    expect(storage.updateCheckoutStatus).toHaveBeenCalledWith("R1", "failed", expect.objectContaining({ reason: "amount_mismatch" }));
    expect(comm.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it("modal já marcado amount_mismatch: não repete o alerta", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const c = checkout({ status: "failed", providerPayload: { flow: "modal", reason: "amount_mismatch" } });
    expect(await finalizePaidCheckout(c, { data: { amount: 1 } })).toBe("amount_mismatch");
    expect(alerts.sendAmountMismatchAlert).not.toHaveBeenCalled();
  });

  it("legado com valor diferente: confirma o pagamento E alerta (aguardado) para revisão humana", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let alerted = false;
    alerts.sendAmountMismatchAlert.mockImplementation(async () => {
      await new Promise(r => setTimeout(r, 5));
      alerted = true;
    });
    storage.markCheckoutPaid.mockResolvedValue(true);
    const legacy = checkout({ entity: "12345", providerPayload: {} });
    const r = await finalizePaidCheckout(legacy, { data: { amount: 1 } });
    expect(r).toBe("paid");
    expect(alerted).toBe(true);
    expect(storage.markCheckoutPaid).toHaveBeenCalledTimes(1);
    expect(storage.updateCheckoutStatus).not.toHaveBeenCalled();
    expect(alerts.sendAmountMismatchAlert).toHaveBeenCalledTimes(1);
    expect(alerts.sendAmountMismatchAlert).toHaveBeenCalledWith(expect.objectContaining({ reference: "R1" }), 1, "legacy");
    expect(comm.sendOrderConfirmation).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalled();
  });

  it("legado com valor diferente já pago: não repete o alerta", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    storage.markCheckoutPaid.mockResolvedValue(false);
    const legacy = checkout({ entity: "12345", providerPayload: {} });
    expect(await finalizePaidCheckout(legacy, { data: { amount: 1 } })).toBe("already");
    expect(alerts.sendAmountMismatchAlert).not.toHaveBeenCalled();
  });

  it("legado com valor certo: sem alerta", async () => {
    storage.markCheckoutPaid.mockResolvedValue(true);
    await finalizePaidCheckout(checkout({ entity: "12345", providerPayload: {} }), { data: { amount: 3498 } });
    expect(alerts.sendAmountMismatchAlert).not.toHaveBeenCalled();
  });

  it("raw sem valor: finaliza", async () => {
    storage.markCheckoutPaid.mockResolvedValue(true);
    expect(await finalizePaidCheckout(checkout(), { simulatedAutoPaid: true })).toBe("paid");
  });

  it("recuperação: regista recovery_paid", async () => {
    storage.markCheckoutPaid.mockResolvedValue(true);
    await finalizePaidCheckout(checkout({ providerPayload: { flow: "modal", recoveredFrom: "m10" } }), {});
    const events = storage.insertFunnelEvent.mock.calls.map(c => c[0].event);
    expect(events).toEqual(["paid", "recovery_paid"]);
  });

  it("falha nos efeitos não rejeita", async () => {
    storage.markCheckoutPaid.mockResolvedValue(true);
    comm.sendOrderConfirmation.mockRejectedValue(new Error("x"));
    capi.sendFBConversionPurchase.mockRejectedValue(new Error("x"));
    storage.recordAffiliateSale.mockRejectedValue(new Error("x"));
    await expect(finalizePaidCheckout(checkout(), {})).resolves.toBe("paid");
  });

  it("markCheckoutPaid a lançar propaga (para o gateway repetir)", async () => {
    storage.markCheckoutPaid.mockRejectedValue(new Error("db"));
    await expect(finalizePaidCheckout(checkout(), {})).rejects.toThrow("db");
  });

  it("dentro de um pedido: os efeitos vão para after() (não congelam depois da resposta)", async () => {
    const tasks: (() => Promise<unknown>)[] = [];
    nextServer.after.mockImplementation((fn: () => Promise<unknown>) => {
      tasks.push(fn);
    });
    storage.markCheckoutPaid.mockResolvedValue(true);
    expect(await finalizePaidCheckout(checkout({ providerPayload: { flow: "modal", recoveredFrom: "m10" } }), {})).toBe("paid");
    expect(nextServer.after).toHaveBeenCalled();
    expect(comm.sendOrderConfirmation).not.toHaveBeenCalled();
    expect(capi.sendFBConversionPurchase).not.toHaveBeenCalled();

    await Promise.all(tasks.map(t => t()));
    expect(comm.sendOrderConfirmation).toHaveBeenCalledTimes(1);
    expect(capi.sendFBConversionPurchase).toHaveBeenCalledTimes(1);
    expect(storage.recordAffiliateSale).toHaveBeenCalledTimes(1);
    expect(storage.insertFunnelEvent.mock.calls.map(c => c[0].event)).toEqual(["paid", "recovery_paid"]);
  });

  it("fora de um pedido (cron/testes): after() lança e os efeitos correm na mesma", async () => {
    storage.markCheckoutPaid.mockResolvedValue(true);
    expect(await finalizePaidCheckout(checkout(), {})).toBe("paid");
    expect(nextServer.after).toHaveBeenCalled();
    expect(comm.sendOrderConfirmation).toHaveBeenCalledTimes(1);
    expect(capi.sendFBConversionPurchase).toHaveBeenCalledTimes(1);
  });

  it("efeitos em after() a falhar não rejeitam a tarefa", async () => {
    const tasks: (() => Promise<unknown>)[] = [];
    nextServer.after.mockImplementation((fn: () => Promise<unknown>) => {
      tasks.push(fn);
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    storage.markCheckoutPaid.mockResolvedValue(true);
    comm.sendOrderConfirmation.mockRejectedValue(new Error("x"));
    capi.sendFBConversionPurchase.mockRejectedValue(new Error("x"));
    await finalizePaidCheckout(checkout(), {});
    await expect(Promise.all(tasks.map(t => t()))).resolves.toBeDefined();
  });
});

describe("finalizePaidCheckout — grupo VIP avulso", () => {
  const addon = () =>
    checkout({ reference: "ADDON1", amount: 999, providerPayload: { flow: "modal", catalog: "v2", product: "vip_addon", vipFor: "MAIN1", vipBump: false } });

  it("dá o grupo ao checkout principal, envia o acesso dele com o link e não trata a cobrança como compra", async () => {
    storage.markCheckoutPaid.mockResolvedValue(true);
    storage.grantVipAccess.mockResolvedValue(true);
    storage.markConfirmationSent.mockResolvedValue(undefined);
    storage.findCheckout.mockResolvedValue(checkout({ reference: "MAIN1", status: "paid", providerPayload: { flow: "modal", catalog: "v2", product: "ebook", vipBump: true } }));

    expect(await finalizePaidCheckout(addon(), { data: { amount: 999 } })).toBe("paid");

    expect(storage.grantVipAccess).toHaveBeenCalledWith("MAIN1");
    // O envio corre em segundo plano (lê o checkout principal primeiro).
    await vi.waitFor(() => expect(comm.sendOrderConfirmation).toHaveBeenCalledTimes(1));
    expect(comm.sendOrderConfirmation).toHaveBeenCalledWith(
      "+244923000000", "Ana", expect.objectContaining({ reference: "MAIN1", trigger: "manual", vip: true })
    );
    await vi.waitFor(() => expect(storage.markConfirmationSent).toHaveBeenCalledWith("ADDON1"));
    expect(capi.sendFBConversionPurchase.mock.calls[0][6]).toBe("vip_group");
  });

  it("falha a atribuir → ainda confirma o pagamento (o cron repete), sem enviar o acesso", async () => {
    storage.markCheckoutPaid.mockResolvedValue(true);
    storage.grantVipAccess.mockResolvedValue(false);
    storage.findCheckout.mockResolvedValue(checkout({ reference: "MAIN1", status: "paid", providerPayload: { flow: "modal", catalog: "v2", product: "ebook", vipBump: false } }));
    expect(await finalizePaidCheckout(addon(), { data: { amount: 999 } })).toBe("paid");
    expect(storage.grantVipAccess).toHaveBeenCalled();
  });

  it("um checkout normal não toca no grupo avulso", async () => {
    storage.markCheckoutPaid.mockResolvedValue(true);
    await finalizePaidCheckout(checkout({ providerPayload: { flow: "modal", catalog: "v2", product: "ebook", vipBump: false } }), { amount: 3498 });
    expect(storage.grantVipAccess).not.toHaveBeenCalled();
    expect(capi.sendFBConversionPurchase.mock.calls[0][6]).toBeUndefined();
  });
});
