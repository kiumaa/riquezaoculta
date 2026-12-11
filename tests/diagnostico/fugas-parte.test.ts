import { describe, expect, it } from "vitest";
import { FUGAS } from "@/lib/diagnostico/fugas";

describe("fugas: parte do Método", () => {
  it("as quatro fugas apontam para a Parte 2", () => {
    expect(FUGAS).toHaveLength(4);
    for (const f of FUGAS) {
      expect(f.parteMetodo, f.id).toBe(2);
      expect(f.parteMetodoTexto, f.id).toBe("Parte 2: Prender o dinheiro");
    }
  });
});
