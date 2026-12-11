import { describe, expect, it } from "vitest";
import { firstName, recoveryText } from "@/lib/recovery/messages";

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

  it("firstName", () => {
    expect(firstName("  Ana\tMaria ")).toBe("Ana");
    expect(firstName("   ")).toBe("");
  });
});
