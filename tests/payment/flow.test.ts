import { describe, expect, it } from "vitest";
import { resolvePaymentFlow } from "@/lib/payment/flow";

describe("resolvePaymentFlow", () => {
  it("cookie modal ganha sobre setting legacy", () => {
    expect(resolvePaymentFlow("legacy", "modal")).toBe("modal");
  });
  it("cookie legacy ganha sobre setting modal", () => {
    expect(resolvePaymentFlow("modal", "legacy")).toBe("legacy");
  });
  it("sem cookie usa o setting", () => {
    expect(resolvePaymentFlow("modal", undefined)).toBe("modal");
  });
  it("cookie vazio é ignorado", () => {
    expect(resolvePaymentFlow("modal", "")).toBe("modal");
  });
  it("cookie inválido é ignorado", () => {
    expect(resolvePaymentFlow("legacy", "hack")).toBe("legacy");
  });
});
