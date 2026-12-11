import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ prod: false }));
vi.mock("@/lib/env", () => ({
  env: {},
  get isProd() {
    return state.prod;
  }
}));

import { isAllowedModalUrl } from "@/lib/payment/modal-url";

describe("isAllowedModalUrl", () => {
  it("aceita https em pay.kbagency.me e pay.wiza.ao", () => {
    expect(isAllowedModalUrl("https://pay.kbagency.me/m/abc?t=1")).toBe(true);
    expect(isAllowedModalUrl("https://pay.wiza.ao/checkout/xyz")).toBe(true);
  });

  it.each([
    "http://pay.kbagency.me/m/abc",
    "https://evil.example/m/abc",
    "https://pay.kbagency.me.evil.example/m",
    "https://evil.pay.wiza.ao/m",
    "https://pay.kbagency.me:8443/m",
    "https://user:pw@pay.kbagency.me/m",
    "javascript:alert(1)",
    "//pay.kbagency.me/m",
    "/outra/rota",
    "",
    "nada"
  ])("recusa %j", url => {
    expect(isAllowedModalUrl(url)).toBe(false);
  });

  it("/checkout/simulado só fora de produção", () => {
    state.prod = false;
    expect(isAllowedModalUrl("/checkout/simulado?ref=R1")).toBe(true);
    state.prod = true;
    expect(isAllowedModalUrl("/checkout/simulado?ref=R1")).toBe(false);
    state.prod = false;
  });
});
