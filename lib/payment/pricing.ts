export type PaymentProduct = "ebook" | "quiz" | "ebook_upsell";

export type PricingSettings = {
  pricePromo: number;
  priceQuiz: number;
  priceOrderBump: number;
};

export type ChargeInput = {
  product: PaymentProduct;
  orderBump: boolean;
  settings: PricingSettings;
};

// O valor é sempre calculado no servidor a partir das settings; nada vem do browser.
export function computeCharge({ product, orderBump, settings }: ChargeInput): {
  amount: number;
  description: string;
} {
  let amount = settings.pricePromo;
  let description = "Guia 1M Em Uma Semana";

  if (product === "quiz") {
    amount = settings.priceQuiz;
    description = "Análise Completa do Quiz - 1M Em Uma Semana";
  } else if (product === "ebook_upsell") {
    description = "Guia 1M Em Uma Semana (Upsell Especial)";
  }

  if (orderBump) {
    amount += settings.priceOrderBump;
    description += " + Guia Riqueza Oculta";
  }

  return { amount, description };
}
