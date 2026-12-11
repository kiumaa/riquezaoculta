import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: null }));

const PROMESSA =
  "Riqueza Oculta: o método definitivo para parar de perder o dinheiro que já ganhas e pô-lo a render, em 30 dias, com o salário que tens hoje.";

describe("textos do funil novo (defaults)", () => {
  it("gancho tem o CTA e o headline aprovados", async () => {
    const { getFunnelContentMap } = await import("@/lib/storage");
    const g = await getFunnelContentMap("gancho");
    expect(g.cta_text).toBe("▶ Ouvir a mensagem");
    expect(g.cta_hint).toBe("3 min · com som");
    expect(g.headline).toBe("Ganhas dinheiro todos os meses… e no fim não sobra nada?");
    for (const k of ["badge_text", "subtitle", "trust_badge_1", "trust_badge_2"]) expect(g[k]).toBeTruthy();
  });

  it("resultado_v2 usa a promessa exata e tem 6 bullets", async () => {
    const { getFunnelContentMap } = await import("@/lib/storage");
    const r = await getFunnelContentMap("resultado_v2");
    expect(r.offer_headline).toBe(PROMESSA);
    expect(r.eyebrow).toBe("a tua fuga principal é");
    expect(r.cta_text).toBe("Quero fechar a minha fuga →");
    for (let i = 1; i <= 6; i++) expect(r[`bullet_${i}`]).toBeTruthy();
    expect(r.bullet_1).toContain("Parte 1 — Descobrir para onde o dinheiro foge");
    expect(r.bullet_2).toContain("Parte 2 — Prender o dinheiro");
    expect(r.bullet_3).toContain("Parte 3 — Multiplicá-lo");
    expect(r.guarantee_text).toBe("Se não gostares, devolvemos o valor pago, sem perguntas.");
    expect(r.bullet_6).toBe("Garantia de 7 dias: se não gostares, devolvemos o teu dinheiro");
    for (const k of ["offer_subheading", "closing_text"]) expect(r[k]).toBeTruthy();
  });

  it("mensagem tem os vídeos e o segundo do botão", async () => {
    const { getFunnelContentMap } = await import("@/lib/storage");
    const m = await getFunnelContentMap("mensagem");
    expect(Number(m.cta_second)).toBe(120);
    expect(m.video_720).toBe("/vsl/vsl-720.mp4");
    expect(m.video_480).toBe("/vsl/vsl-480.mp4");
    expect(m.poster).toBe("/vsl/poster.jpg");
    expect(m.cta_text).toBe("Descobrir a minha fuga de dinheiro →");
    expect(m.headline).toBeTruthy();
  });

  it("contacto e produto têm os valores definidos", async () => {
    const { getFunnelContentMap } = await import("@/lib/storage");
    const c = await getFunnelContentMap("contacto");
    expect(c.step_label).toBe("Diagnóstico pronto ✓");
    expect(c.headline).toBe("Para onde enviamos o teu resultado?");
    expect(c.cta_text).toBe("Ver o meu resultado");
    expect(c.privacy_text).toBe("Sem spam. Só o teu diagnóstico.");
    expect(c.subtitle).toBeTruthy();
    const p = await getFunnelContentMap("produto");
    expect(p.main_name).toBe("Riqueza Oculta: O Método");
    expect(p.bump_title).toBe("Junta o 1M em Uma Semana");
    expect(p.bump_title).not.toMatch(/Kz|999/);
    expect(p.bump_subtitle).toBe("Acelera: lança uma renda extra em 7 dias.");
    expect(p.benefit_1).toBe("Acesso imediato ao método Riqueza Oculta");
  });

  it("'1M em Uma Semana' não aparece como produto principal", async () => {
    const { getFunnelContentMap } = await import("@/lib/storage");
    for (const page of ["gancho", "mensagem", "contacto", "resultado_v2", "produto"]) {
      const map = await getFunnelContentMap(page);
      for (const [key, value] of Object.entries(map)) {
        if (page === "produto" && (key === "bump_title" || key === "bump_subtitle")) continue;
        expect(value, `${page}.${key}`).not.toContain("1M em Uma Semana");
      }
    }
  });
});
