import { describe, expect, it } from "vitest";
import { withPrice } from "@/lib/chat-quick-replies";

describe("withPrice (respostas rápidas do chat)", () => {
  it("substitui {preço} pelo preço do admin", () => {
    expect(withPrice("{preço} é muito caro?", 2999)).toBe("2.999 Kz é muito caro?");
  });
  it("um preço antigo escrito à mão passa a seguir o admin", () => {
    expect(withPrice("2499 Kz é muito caro?", 1999)).toBe("1.999 Kz é muito caro?");
    expect(withPrice("2.499 Kz é muito caro?", 1999)).toBe("1.999 Kz é muito caro?");
  });
  it("outras respostas ficam iguais", () => {
    expect(withPrice("É seguro pagar aqui?", 2499)).toBe("É seguro pagar aqui?");
  });
});
