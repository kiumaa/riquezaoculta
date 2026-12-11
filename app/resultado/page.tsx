import { getFunnelContentMap, getSettings, getSocialProofEnabled } from "@/lib/storage";
import ResultadoClient from "./client";

// ISR: preços e textos mudam raramente (via admin). Revalida a cada 5 min.
export const revalidate = 300;

export default async function ResultadoPage() {
  const [prices, c, socialProofEnabled] = await Promise.all([
    getSettings(),
    getFunnelContentMap("resultado_v2"),
    getSocialProofEnabled()
  ]);

  return (
    <ResultadoClient
      prices={{ priceOriginal: prices.priceOriginal, pricePromo: prices.pricePromo }}
      socialProofEnabled={socialProofEnabled}
      content={{
        eyebrow: c.eyebrow ?? "a tua fuga principal é",
        offer_headline:
          c.offer_headline ??
          "Riqueza Oculta: o método definitivo para parar de perder o dinheiro que já ganhas e pô-lo a render, em 30 dias, com o salário que tens hoje.",
        offer_subheading:
          c.offer_subheading ??
          "Um método simples, em 3 partes, pensado para quem ganha todos os meses e quer finalmente ver o dinheiro ficar.",
        bullets: [
          c.bullet_1 ?? "Parte 1 — Descobrir para onde o dinheiro foge",
          c.bullet_2 ?? "Parte 2 — Prender o dinheiro",
          c.bullet_3 ?? "Parte 3 — Multiplicá-lo",
          c.bullet_4 ?? "Acesso imediato depois do pagamento",
          c.bullet_5 ?? "Entrada no grupo VIP no WhatsApp",
          c.bullet_6 ?? "Garantia de 7 dias: se não gostares, devolvemos o teu dinheiro"
        ],
        guarantee_text: c.guarantee_text ?? "Se não gostares, devolvemos o valor pago, sem perguntas.",
        cta_text: c.cta_text ?? "Quero fechar a minha fuga →",
        closing_text: c.closing_text ?? "A tua fuga já tem nome. Falta só decidires fechá-la."
      }}
    />
  );
}
