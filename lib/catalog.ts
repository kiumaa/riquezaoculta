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
