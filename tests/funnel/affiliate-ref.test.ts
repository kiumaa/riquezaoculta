import { describe, expect, it } from "vitest";
import { affiliateRefFromUrl } from "@/lib/affiliate-ref";

describe("affiliateRefFromUrl", () => {
  it("lê o ref de afiliado nas páginas do funil", () => {
    expect(affiliateRefFromUrl("/", "ABC")).toBe("ABC");
    expect(affiliateRefFromUrl("/resultado", "ABC")).toBe("ABC");
  });

  it("ignora o ?ref= da /acesso (referência da compra)", () => {
    expect(affiliateRefFromUrl("/acesso", "ROV2-MAB12-XYZ")).toBeNull();
    expect(affiliateRefFromUrl("/acesso", "ABC")).toBeNull();
  });

  it("ignora o ?ref= no /checkout/*", () => {
    expect(affiliateRefFromUrl("/checkout/pagamento", "ROV2-MAB12-XYZ")).toBeNull();
    expect(affiliateRefFromUrl("/checkout/pagamento", "ABC")).toBeNull();
  });

  it("ignora valores com cara de referência de checkout em qualquer página", () => {
    expect(affiliateRefFromUrl("/", "ROV2-MAB12-XYZ")).toBeNull();
    expect(affiliateRefFromUrl("/", "rov2-abc")).toBeNull();
  });

  it("sem ref ou vazio → null", () => {
    expect(affiliateRefFromUrl("/", null)).toBeNull();
    expect(affiliateRefFromUrl("/", "  ")).toBeNull();
  });
});
