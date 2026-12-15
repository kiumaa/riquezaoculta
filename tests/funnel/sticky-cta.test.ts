import { describe, expect, it } from "vitest";
import { shouldShowStickyCta } from "@/lib/sticky-cta";

describe("shouldShowStickyCta", () => {
  it("aparece depois da amostra, quando nem a oferta nem o botão do topo estão à vista", () => {
    expect(shouldShowStickyCta({ offer: false, heroCta: false, previewSeen: true })).toBe(true);
  });

  it("não aparece antes de a pessoa chegar às páginas do livro", () => {
    expect(shouldShowStickyCta({ offer: false, heroCta: false })).toBe(false);
    expect(shouldShowStickyCta({ offer: false, heroCta: false, previewSeen: false })).toBe(false);
  });

  it("esconde-se com a oferta à vista", () => {
    expect(shouldShowStickyCta({ offer: true, heroCta: false, previewSeen: true })).toBe(false);
  });

  it("esconde-se com o botão do topo à vista", () => {
    expect(shouldShowStickyCta({ offer: false, heroCta: true, previewSeen: true })).toBe(false);
  });

  it("fica escondido antes da primeira medição", () => {
    expect(shouldShowStickyCta({ previewSeen: true })).toBe(false);
    expect(shouldShowStickyCta({ offer: false, previewSeen: true })).toBe(false);
  });
});
