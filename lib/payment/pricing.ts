import { productNames, VIP_BUMP_NAME, type Catalog } from "@/lib/catalog";

export type PaymentProduct = "ebook" | "quiz" | "ebook_upsell" | "vip_addon";

export type PricingSettings = {
  pricePromo: number;
  priceQuiz: number;
  priceOrderBump: number;
  priceVipBump: number;
};

export type ChargeInput = {
  product: PaymentProduct;
  orderBump: boolean;
  /** Segundo bump (grupo VIP). Só no catálogo v2 e fora do quiz. */
  vipBump?: boolean;
  settings: PricingSettings;
  /** Catálogo do checkout; por defeito o atual (v2). */
  catalog?: Catalog;
};

const QUIZ_DESCRIPTION = "Análise Completa do Quiz - 1M Em Uma Semana";

// O valor é sempre calculado no servidor a partir das settings; nada vem do browser.
export function computeCharge({ product, orderBump, vipBump = false, settings, catalog = "v2" }: ChargeInput): {
  amount: number;
  description: string;
} {
  // Cobrança avulsa do grupo VIP (pós-compra): só o preço do grupo, nunca mais nada.
  if (product === "vip_addon") {
    return { amount: settings.priceVipBump, description: `${productNames("v2").main}: ${VIP_BUMP_NAME}` };
  }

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

  if (vipBump && product !== "quiz") {
    amount += settings.priceVipBump;
    description += ` + ${VIP_BUMP_NAME}`;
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
