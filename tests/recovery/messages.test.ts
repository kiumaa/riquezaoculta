import { describe, expect, it } from "vitest";
import { safeFirstName } from "@/lib/messaging/names";
import { recoveryText } from "@/lib/recovery/messages";

const SAIR = "\n\nSe não quiseres mais mensagens, responde SAIR.";
const LINK = "https://x.test/checkout/retomar/tok";

describe("recoveryText", () => {
  it("m10 v0 / v1", () => {
    expect(recoveryText("m10", "Ana Maria Silva", LINK, 0)).toBe(
      `Olá Ana! Vi que o teu pagamento ficou a meio. Se deu algum problema, é só tocar aqui para continuar de onde paraste: ${LINK}\nPodes pagar por Multicaixa Express ou referência (no ATM ou na app do banco).${SAIR}`
    );
    expect(recoveryText("m10", "Ana Maria", LINK, 1)).toBe(
      `Ana, a tua encomenda ainda está guardada. Para terminar o pagamento em 1 minuto: ${LINK}\nAlguma dúvida? Responde a esta mensagem.${SAIR}`
    );
  });

  it("h2 v0 / v1", () => {
    expect(recoveryText("h2", "  Ana  Maria ", LINK, 2)).toBe(
      `Olá Ana, ainda queres o teu acesso ao guia? O link continua activo: ${LINK}\nTens garantia de 7 dias: se não gostares, devolvemos o valor.${SAIR}`
    );
    expect(recoveryText("h2", "Ana", LINK, 3)).toBe(
      `Ana, só para lembrar: o teu pedido continua à espera. Terminas aqui: ${LINK}\nGarantia de 7 dias, sem risco.${SAIR}`
    );
  });

  it("sem nome seguro → texto sem nome, nas 4 variantes", () => {
    expect(recoveryText("m10", "evil.co/x", LINK, 0)).toBe(
      `Olá! Vi que o teu pagamento ficou a meio. Se deu algum problema, é só tocar aqui para continuar de onde paraste: ${LINK}\nPodes pagar por Multicaixa Express ou referência (no ATM ou na app do banco).${SAIR}`
    );
    expect(recoveryText("m10", "", LINK, 1)).toBe(
      `A tua encomenda ainda está guardada. Para terminar o pagamento em 1 minuto: ${LINK}\nAlguma dúvida? Responde a esta mensagem.${SAIR}`
    );
    expect(recoveryText("h2", "http://x", LINK, 0)).toBe(
      `Olá, ainda queres o teu acesso ao guia? O link continua activo: ${LINK}\nTens garantia de 7 dias: se não gostares, devolvemos o valor.${SAIR}`
    );
    expect(recoveryText("h2", "123", LINK, 1)).toBe(
      `Só para lembrar: o teu pedido continua à espera. Terminas aqui: ${LINK}\nGarantia de 7 dias, sem risco.${SAIR}`
    );
  });
});

describe("safeFirstName (anti-phishing: o nome vem do formulário)", () => {
  it("mantém nomes com acentos, hífen e apóstrofo", () => {
    expect(safeFirstName("João Silva")).toBe("João");
    expect(safeFirstName("Ana-Maria")).toBe("Ana-Maria");
    expect(safeFirstName("D'Ávila")).toBe("D'Ávila");
    expect(safeFirstName("  Ana\tMaria ")).toBe("Ana");
    expect(safeFirstName("Joa\u0303o")).toBe("João"); // forma decomposta (NFD)
  });

  it("rejeita links, domínios, e-mails, dígitos e vazio", () => {
    for (const bad of ["evil.co/x", "http://x", "visita.evil.co", "a@b", "Ana1", "-Ana", "wa.me/244900", "", "   "]) {
      expect(safeFirstName(bad)).toBe("");
    }
  });

  it("corta em 30 caracteres", () => {
    expect(safeFirstName("A".repeat(40))).toBe("A".repeat(30));
  });
});
