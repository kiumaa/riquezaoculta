/**
 * Catálogo de produtos por geração do funil.
 * - v1: "Guia 1M em Uma Semana" é o principal e "Guia Riqueza Oculta" o order bump.
 * - v2: "Riqueza Oculta: o método" é o principal e "1M em Uma Semana" o order bump.
 *
 * Cada checkout grava `catalog` no providerPayload. Checkouts antigos não têm o
 * campo e continuam v1, com os nomes e as regras de entrega de sempre.
 */
export type Catalog = "v1" | "v2";

export const CURRENT_CATALOG: Catalog = "v2";

export function catalogOf(providerPayload: unknown): Catalog {
  if (!providerPayload || typeof providerPayload !== "object") return "v1";
  return (providerPayload as Record<string, unknown>).catalog === "v2" ? "v2" : "v1";
}

const NAMES: Record<Catalog, { main: string; bump: string }> = {
  v1: { main: "Guia 1M em Uma Semana", bump: "Guia Riqueza Oculta" },
  v2: { main: "Riqueza Oculta: o método", bump: "1M em Uma Semana" }
};

export function productNames(catalog: Catalog): { main: string; bump: string } {
  return { ...NAMES[catalog] };
}

/** Id de um entregável (o mesmo `DeliverableId` de lib/fulfillment). */
export type CatalogItemId = "riqueza" | "guia1m";

const ITEM_IDS: Record<Catalog, { main: CatalogItemId; bump: CatalogItemId }> = {
  v1: { main: "guia1m", bump: "riqueza" },
  v2: { main: "riqueza", bump: "guia1m" }
};

/** Entregável principal do catálogo (o que o checkout vende sem bump). */
export function mainDeliverableId(catalog: Catalog): CatalogItemId {
  return ITEM_IDS[catalog].main;
}

/** Entregável do order bump do catálogo. */
export function bumpDeliverableId(catalog: Catalog): CatalogItemId {
  return ITEM_IDS[catalog].bump;
}

export type CheckoutCopy = {
  mainName: string;
  bumpTitle: string;
  bumpSubtitle: string;
  benefit1: string;
  mainCover: CatalogItemId;
  bumpCover: CatalogItemId;
};

/** Textos do checkout v1 (os de sempre, antes do funil novo). */
const V1_COPY: Omit<CheckoutCopy, "mainCover" | "bumpCover"> = {
  mainName: NAMES.v1.main,
  bumpTitle: "SIM! Quero adicionar o Guia Riqueza Oculta à minha encomenda",
  bumpSubtitle: "Por apenas mais {preço}, descobre como encontrar o dinheiro que estás a deixar na mesa.",
  benefit1: "Download imediato do Guia 1M em Uma Semana"
};

/** Valores v2 por omissão (iguais aos defaults de `produto` em lib/storage). */
const V2_FALLBACK: Omit<CheckoutCopy, "mainCover" | "bumpCover"> = {
  mainName: NAMES.v2.main,
  bumpTitle: `+{preço} · ${NAMES.v2.bump}`,
  bumpSubtitle: "Acelera: lança uma renda extra em 7 dias.",
  benefit1: "Acesso imediato ao método Riqueza Oculta"
};

/**
 * Textos do produto no checkout para um catálogo.
 * - v2: lê os campos de `produto` (admin), com os defaults v2 se vierem vazios.
 * - v1: devolve os textos de sempre; `produto` é ignorado.
 * `{preço}` nos textos do bump é substituído pelo preço do bump no cliente.
 */
export function checkoutCopy(catalog: Catalog, produto: Record<string, string>): CheckoutCopy {
  const covers = { mainCover: mainDeliverableId(catalog), bumpCover: bumpDeliverableId(catalog) };
  if (catalog === "v1") return { ...V1_COPY, ...covers };
  const pick = (key: string, fallback: string) => {
    const v = produto[key];
    return typeof v === "string" && v.trim() ? v : fallback;
  };
  return {
    mainName: pick("main_name", V2_FALLBACK.mainName),
    bumpTitle: pick("bump_title", V2_FALLBACK.bumpTitle),
    bumpSubtitle: pick("bump_subtitle", V2_FALLBACK.bumpSubtitle),
    benefit1: pick("benefit_1", V2_FALLBACK.benefit1),
    ...covers
  };
}
