import { describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => ({
  getSettings: vi.fn(async () => ({ priceOriginal: 4500, pricePromo: 2499, priceOrderBump: 999 }))
}));
vi.mock("@/lib/storage", () => settings);
vi.mock("@/lib/env", () => ({ env: { DEEPSEEK_API_KEY: "" } }));
vi.mock("@/lib/rate-limit", () => ({ consumeRateLimit: () => ({ allowed: true }) }));

async function ask(content: string) {
  const { POST } = await import("@/app/api/chat/route");
  const req = new Request("http://x/api/chat", {
    method: "POST",
    body: JSON.stringify({ messages: [{ role: "user", content }] })
  });
  const res = await POST(req as never);
  return ((await res.json()) as { reply: string }).reply;
}

describe("Sofia (fallback)", () => {
  it("o custo por dia vem do preço (ceil(2499/30) = 84)", async () => {
    const reply = await ask("é caro");
    expect(reply).toContain("menos de 84 Kz por dia");
    expect(reply).not.toContain("{porDia}");
  });

  it("não manda para um contacto inexistente", async () => {
    const reply = await ask("como contactar?");
    expect(reply).toContain("pergunta-me aqui no chat");
  });

  it("pricePromo 1999 e bump 1500: cada token é trocado uma vez, sem reescrever valores já trocados", async () => {
    settings.getSettings.mockResolvedValue({ priceOriginal: 4500, pricePromo: 1999, priceOrderBump: 1500 });
    const recebo = await ask("o que recebo?");
    expect(recebo).toContain("+ 1.500 Kz");
    expect(recebo).not.toMatch(/\{(promo|bump|ancora|porDia)\}/);
    const preco = await ask("qual o preço?");
    expect(preco).toContain("1.999 Kz é o preço promocional (era 4.500 Kz)");
    expect(preco).not.toContain("1.1.500");
    const ajuda = await ask("ajuda");
    expect(ajuda).toContain("preço (1.999 Kz promoção)");
    expect(ajuda).toContain("(+ 1.500 Kz)");
    const caro = await ask("é caro");
    expect(caro).toContain("1.999 Kz é menos de 67 Kz por dia");
  });
});
