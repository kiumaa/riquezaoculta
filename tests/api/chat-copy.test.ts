import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/storage", () => ({
  getSettings: vi.fn(async () => ({ priceOriginal: 4500, pricePromo: 2499, priceOrderBump: 999 }))
}));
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
});
