import { describe, expect, it, vi } from "vitest";
import { resolvePaymentFlow, resolveRequestPaymentFlow } from "@/lib/payment/flow";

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

describe("resolveRequestPaymentFlow (interruptor: legacy só se contorna com admin)", () => {
  const yes = async () => true;
  const no = async () => false;

  it("setting legacy + cookie modal + admin → modal", async () => {
    expect(await resolveRequestPaymentFlow("legacy", "modal", yes)).toBe("modal");
  });
  it("setting legacy + cookie modal sem admin → legacy", async () => {
    expect(await resolveRequestPaymentFlow("legacy", "modal", no)).toBe("legacy");
  });
  it("verificação de admin a falhar → legacy", async () => {
    expect(await resolveRequestPaymentFlow("legacy", "modal", async () => { throw new Error("x"); })).toBe("legacy");
  });
  it("setting modal: o cookie legacy continua a valer sem admin; sem cookie é modal", async () => {
    const check = vi.fn(no);
    expect(await resolveRequestPaymentFlow("modal", "legacy", check)).toBe("legacy");
    expect(await resolveRequestPaymentFlow("modal", undefined, check)).toBe("modal");
    expect(check).not.toHaveBeenCalled();
  });
  it("setting legacy sem cookie não consulta o admin", async () => {
    const check = vi.fn(yes);
    expect(await resolveRequestPaymentFlow("legacy", undefined, check)).toBe("legacy");
    expect(check).not.toHaveBeenCalled();
  });
});

import { modalAvailable } from "@/lib/payment/flow";

describe("modalAvailable", () => {
  it("em produção sem chave PayKB, o modal cai para o legado", () => {
    expect(modalAvailable("modal", { isProd: true, hasKey: false })).toBe("legacy");
  });
  it("com chave, ou fora de produção, o modal mantém-se", () => {
    expect(modalAvailable("modal", { isProd: true, hasKey: true })).toBe("modal");
    expect(modalAvailable("modal", { isProd: false, hasKey: false })).toBe("modal");
  });
  it("o legado escolhido no admin fica legado", () => {
    expect(modalAvailable("legacy", { isProd: true, hasKey: true })).toBe("legacy");
  });
});
