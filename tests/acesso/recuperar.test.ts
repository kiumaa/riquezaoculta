import { beforeEach, describe, expect, it, vi } from "vitest";

const findLatestPaidCheckoutByPhone = vi.fn();
vi.mock("@/lib/storage", () => ({ findLatestPaidCheckoutByPhone }));

const { findAccessByPhone } = await import("@/lib/access-recovery");

describe("findAccessByPhone", () => {
  beforeEach(() => vi.clearAllMocks());

  it("número com compra paga devolve só a referência da compra", async () => {
    findLatestPaidCheckoutByPhone.mockResolvedValue({ reference: "ROV2-ABC", name: "Ana Teste", phone: "244923000000" });
    expect(await findAccessByPhone("923 000 000")).toEqual({ status: "found", reference: "ROV2-ABC" });
    expect(findLatestPaidCheckoutByPhone).toHaveBeenCalledWith("244923000000");
  });

  it("sem compra paga não encontra nada", async () => {
    findLatestPaidCheckoutByPhone.mockResolvedValue(null);
    expect(await findAccessByPhone("923000001")).toEqual({ status: "not_found" });
  });

  it("número inválido é recusado antes de procurar", async () => {
    expect(await findAccessByPhone("12")).toEqual({ status: "invalid_phone" });
    expect(findLatestPaidCheckoutByPhone).not.toHaveBeenCalled();
  });
});
