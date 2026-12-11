import { describe, expect, it } from "vitest";
// @ts-expect-error -- next.config.mjs não tem declarações de tipos
import rawConfig from "../../next.config.mjs";

type Rule = { source: string; destination: string; permanent: boolean; has?: unknown; missing?: unknown };
const nextConfig = rawConfig as { redirects: () => Promise<Rule[]> };

const EXPECTED: Record<string, string> = {
  "/simulador/inicio": "/",
  "/simulador/quiz": "/diagnostico",
  "/simulador/resultado": "/resultado",
  "/oferta": "/resultado",
  "/checkout/contato": "/diagnostico/contacto",
  "/provas-sociais": "/"
};

describe("redirects do funil antigo", () => {
  it("cada rota antiga aponta para a nova, sem redirecionamento permanente", async () => {
    const rules = await nextConfig.redirects();
    for (const [source, destination] of Object.entries(EXPECTED)) {
      const rule = rules.find(r => r.source === source);
      expect(rule, source).toBeDefined();
      expect(rule!.destination).toBe(destination);
      expect(rule!.permanent).toBe(false);
    }
  });

  it("nenhuma regra usa has/missing (a query string passa sempre)", async () => {
    const rules = await nextConfig.redirects();
    for (const rule of rules) {
      expect(rule.has).toBeUndefined();
      expect(rule.missing).toBeUndefined();
      expect(rule.destination).not.toContain("?");
    }
  });
});
