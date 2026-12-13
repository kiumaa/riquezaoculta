/**
 * Catálogo de produtos por geração do funil.
 * - v1: "Guia 1M em Uma Semana" é o principal e "Guia Riqueza Oculta" o order bump.
 * - v2: "Riqueza Oculta: O Método" é o principal e "1M em Uma Semana" o order bump.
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

/**
 * O `ebookPaid` persistido no browser só conta como pago para o catálogo atual.
 * Um `ebookPaid: true` antigo sem catálogo é de uma compra v1: não desbloqueia o v2
 * (o comprador v1 continua a aceder pela /acesso?ref=).
 */
export function isPaidForCurrentCatalog(paid: boolean, paidCatalog: unknown): boolean {
  return paid === true && paidCatalog === CURRENT_CATALOG;
}

const NAMES: Record<Catalog, { main: string; bump: string }> = {
  v1: { main: "Guia 1M em Uma Semana", bump: "Guia Riqueza Oculta" },
  v2: { main: "Riqueza Oculta: O Método", bump: "1M em Uma Semana" }
};

/** Nome do segundo bump (acesso ao grupo VIP do WhatsApp), nas descrições de cobrança e no resumo. */
export const VIP_BUMP_NAME = "Grupo VIP";

/** `providerPayload.product` da cobrança avulsa do grupo VIP (comprada depois, no /acesso). */
export const VIP_ADDON_PRODUCT = "vip_addon";

function payloadRecord(providerPayload: unknown): Record<string, unknown> | null {
  return providerPayload && typeof providerPayload === "object" ? (providerPayload as Record<string, unknown>) : null;
}

/** Esta cobrança é só o grupo VIP (não entrega ficheiros e não é uma compra do produto). */
export function isVipAddon(providerPayload: unknown): boolean {
  return payloadRecord(providerPayload)?.product === VIP_ADDON_PRODUCT;
}

/** Referência do checkout principal a que a cobrança avulsa dá o grupo VIP; null se não for uma. */
export function vipAddonTarget(providerPayload: unknown): string | null {
  const p = payloadRecord(providerPayload);
  return p?.product === VIP_ADDON_PRODUCT && typeof p.vipFor === "string" && p.vipFor ? p.vipFor : null;
}

/**
 * Checkout principal (já pago) a que ainda se pode juntar o grupo VIP: catálogo atual, produto vendável
 * e `vipBump:false` EXPLÍCITO. Sem a chave (compra anterior ao bump) já tem o grupo; com `true` também.
 */
export function canBuyVipAddon(providerPayload: unknown): boolean {
  const p = payloadRecord(providerPayload);
  if (!p || catalogOf(p) !== CURRENT_CATALOG) return false;
  if (p.product !== "ebook" && p.product !== "ebook_upsell") return false;
  return p.vipBump === false;
}

/** Textos do cartão do segundo bump no checkout (o preço vem das settings). Sem promessas de resultados. */
export const VIP_BUMP_COPY = {
  label: "Acompanhamento",
  title: "Grupo VIP no WhatsApp",
  subtitle: "Tira dúvidas e tem acompanhamento."
} as const;

/**
 * Direito ao grupo VIP do WhatsApp (segundo bump). Cada cobrança nova grava `vipBump` de forma explícita
 * (`true` = comprou, `false` = não comprou), incluindo os fluxos legado (session/express), que gravam `false`.
 * Só um checkout SEM a chave é anterior ao bump e mantém o acesso que já tinha (o grupo vinha incluído).
 * Nenhum fluxo novo pode depender desta omissão.
 */
export function hasVipAccess(providerPayload: unknown): boolean {
  const p = providerPayload && typeof providerPayload === "object" ? (providerPayload as Record<string, unknown>) : null;
  if (!p) return true;
  return typeof p.vipBump === "boolean" ? p.vipBump : true;
}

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
  bumpTitle: `Junta o ${NAMES.v2.bump}`,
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

export type PaidCheckoutView = {
  heading: string;
  mainLabel: string;
  /** Capa do principal; null enquanto o catálogo da compra não é conhecido. */
  mainCover: CatalogItemId | null;
  /** Botão do bónus, só se o verify disser que o bump foi pago. */
  bump: { id: CatalogItemId; label: string } | null;
  /** Restantes entregáveis (as Fichas do Método), um botão cada. */
  extras: { id: string; label: string }[];
  /** Link do grupo VIP; só vem do servidor a quem o comprou (ou a compras anteriores ao bump). */
  vipLink: string | null;
};

const NEUTRAL_VIEW: PaidCheckoutView = {
  heading: "Bem-vindo!",
  mainLabel: "Descarregar o teu guia",
  mainCover: null,
  bump: null,
  extras: [],
  vipLink: null
};

/**
 * Textos do ecrã de sucesso do checkout a partir da resposta de /api/payment/verify/<ref>.
 * Segue o catálogo da COMPRA (um comprador v1 vê o 1M), nunca o atual. Sem resposta válida
 * (a carregar, sem ref, erro) devolve texto neutro: nenhum botão nomeia um produto que o
 * download não serve.
 */
export function paidCheckoutView(verify: unknown): PaidCheckoutView {
  if (!verify || typeof verify !== "object") return NEUTRAL_VIEW;
  const v = verify as { paid?: unknown; catalog?: unknown; items?: unknown; vipLink?: unknown };
  if (v.paid !== true || (v.catalog !== "v1" && v.catalog !== "v2") || !Array.isArray(v.items)) return NEUTRAL_VIEW;
  const catalog: Catalog = v.catalog;
  const items = v.items.filter(
    (it): it is { id: string; title: string } =>
      !!it && typeof it === "object" && typeof (it as { id?: unknown }).id === "string" && typeof (it as { title?: unknown }).title === "string"
  );
  const mainId = mainDeliverableId(catalog);
  const main = items.find(it => it.id === mainId);
  if (!main) return NEUTRAL_VIEW;
  const bumpId = bumpDeliverableId(catalog);
  const bump = items.find(it => it.id === bumpId);
  return {
    heading: `Bem-vindo ao ${NAMES[catalog].main}!`,
    mainLabel: `Descarregar ${main.title}`,
    mainCover: mainId,
    bump: bump ? { id: bumpId, label: `Descarregar ${bump.title}` } : null,
    extras: items
      .filter(it => it.id !== mainId && it.id !== bumpId)
      .map(it => ({ id: it.id, label: `Descarregar ${it.title}` })),
    vipLink: typeof v.vipLink === "string" && v.vipLink ? v.vipLink : null
  };
}
