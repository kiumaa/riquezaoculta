import { describe, expect, it } from "vitest";
import { shouldShowStickyCta } from "@/lib/sticky-cta";

describe("shouldShowStickyCta", () => {
  it("aparece quando nem a oferta nem o CTA do topo estão à vista", () => {
    expect(shouldShowStickyCta({ offer: false, heroCta: false })).toBe(true);
  });

  it("esconde-se com a oferta à vista", () => {
    expect(shouldShowStickyCta({ offer: true, heroCta: false })).toBe(false);
  });

  it("esconde-se com o CTA do topo à vista", () => {
    expect(shouldShowStickyCta({ offer: false, heroCta: true })).toBe(false);
  });

  it("fica escondido antes da primeira medição", () => {
    expect(shouldShowStickyCta({})).toBe(false);
    expect(shouldShowStickyCta({ offer: false })).toBe(false);
  });
});
