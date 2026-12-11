import { productNames, type Catalog } from "@/lib/catalog";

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
  /** Catálogo do checkout; por defeito o atual (v2). */
  catalog?: Catalog;
};

const QUIZ_DESCRIPTION = "Análise Completa do Quiz - 1M Em Uma Semana";

// O valor é sempre calculado no servidor a partir das settings; nada vem do browser.
export function computeCharge({ product, orderBump, settings, catalog = "v2" }: ChargeInput): {
  amount: number;
  description: string;
} {
  if (catalog === "v1") return computeChargeV1({ product, orderBump, settings });

  const names = productNames("v2");
  let amount = settings.pricePromo;
  let description = names.main;

  if (product === "quiz") {
    amount = settings.priceQuiz;
    description = QUIZ_DESCRIPTION;
  }

  if (orderBump) {
    amount += settings.priceOrderBump;
    description += ` + ${names.bump}`;
  }

  return { amount, description };
}

// Textos de cobrança v1, exatamente como eram antes do catálogo v2.
function computeChargeV1({ product, orderBump, settings }: ChargeInput): {
  amount: number;
  description: string;
} {
  let amount = settings.pricePromo;
  let description = "Guia 1M Em Uma Semana";

  if (product === "quiz") {
    amount = settings.priceQuiz;
    description = QUIZ_DESCRIPTION;
  } else if (product === "ebook_upsell") {
    description = "Guia 1M Em Uma Semana (Upsell Especial)";
  }

  if (orderBump) {
    amount += settings.priceOrderBump;
    description += " + Guia Riqueza Oculta";
  }

  return { amount, description };
}
