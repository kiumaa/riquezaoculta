import { beforeEach, describe, expect, it, vi } from "vitest";

const findLatestPaidCheckoutByPhone = vi.fn();
const getCommunicationLogs = vi.fn();
const sendOrderConfirmation = vi.fn();

vi.mock("@/lib/storage", () => ({ findLatestPaidCheckoutByPhone, getCommunicationLogs }));
vi.mock("@/lib/communication-service", () => ({ sendOrderConfirmation }));

const { recoverAccess } = await import("@/lib/access-recovery");

const NOW = Date.parse("2026-12-11T20:00:00Z");
const checkout = {
  reference: "ROV2-ABC",
  name: "Ana Teste",
  phone: "244923000000",
  providerPayload: { catalog: "v2" }
};
const log = (minutesAgo: number, trigger: "auto" | "manual" = "manual") => ({
  type: "confirmation",
  trigger,
  createdAt: new Date(NOW - minutesAgo * 60_000).toISOString()
});

describe("recoverAccess", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCommunicationLogs.mockResolvedValue([]);
    sendOrderConfirmation.mockResolvedValue(true);
  });

  it("reenvia o link para o número da compra, com a referência dela", async () => {
    findLatestPaidCheckoutByPhone.mockResolvedValue(checkout);
    expect(await recoverAccess("923 000 000", NOW)).toBe("sent");
    expect(findLatestPaidCheckoutByPhone).toHaveBeenCalledWith("244923000000");
    expect(sendOrderConfirmation).toHaveBeenCalledWith("244923000000", "Ana Teste", expect.objectContaining({ reference: "ROV2-ABC", trigger: "manual" }));
  });

  it("sem compra paga não envia nada", async () => {
    findLatestPaidCheckoutByPhone.mockResolvedValue(null);
    expect(await recoverAccess("923000001", NOW)).toBe("not_found");
    expect(sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it("número inválido é recusado antes de procurar", async () => {
    expect(await recoverAccess("12", NOW)).toBe("invalid_phone");
    expect(findLatestPaidCheckoutByPhone).not.toHaveBeenCalled();
  });

  it("para ao fim de 4 envios manuais na última hora", async () => {
    findLatestPaidCheckoutByPhone.mockResolvedValue(checkout);
    getCommunicationLogs.mockResolvedValue([log(5), log(10), log(20), log(50)]);
    expect(await recoverAccess("923000000", NOW)).toBe("rate_limited");
    expect(sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it("a confirmação automática e envios com mais de 1 hora não contam", async () => {
    findLatestPaidCheckoutByPhone.mockResolvedValue(checkout);
    getCommunicationLogs.mockResolvedValue([log(1, "auto"), log(2, "auto"), log(5), log(70), log(90), log(120)]);
    expect(await recoverAccess("923000000", NOW)).toBe("sent");
  });
});
