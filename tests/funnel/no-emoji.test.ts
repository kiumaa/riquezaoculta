import { describe, expect, it } from "vitest";
import { stripEmoji } from "@/lib/no-emoji";

describe("stripEmoji", () => {
  it("tira os glifos antigos dos textos guardados", () => {
    expect(stripEmoji("▶ Ouvir a mensagem")).toBe("Ouvir a mensagem");
    expect(stripEmoji("✓ Gratuito")).toBe("Gratuito");
    expect(stripEmoji("Diagnóstico pronto ✓")).toBe("Diagnóstico pronto");
    expect(stripEmoji("Entra na comunidade 🎉")).toBe("Entra na comunidade");
    expect(stripEmoji("🔒 Pagamento seguro ✅")).toBe("Pagamento seguro");
    expect(stripEmoji("🇦🇴 +244")).toBe("+244");
  });

  it("deixa o texto normal, acentos, setas e números intactos", () => {
    for (const t of ["Ganhas dinheiro todos os meses… e no fim não sobra nada?", "Quero fechar a minha fuga →", "2.499 Kz", "3 min · com som"]) {
      expect(stripEmoji(t)).toBe(t);
    }
  });
});
