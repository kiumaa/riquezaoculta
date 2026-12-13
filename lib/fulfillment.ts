import { getSettings } from "@/lib/storage";
import { resolveProductType } from "@/lib/product";
import { catalogOf, isVipAddon, type Catalog } from "@/lib/catalog";

export type DeliverableId = "guia1m" | "riqueza" | "fichas";

export type Deliverable = {
  id: DeliverableId;
  title: string;
  /** Nome do ficheiro em data/ (servido só pela rota de download autenticada). */
  file: string;
  /** Nome sugerido para o ficheiro descarregado. */
  downloadName: string;
};

const FILES: Record<DeliverableId, Pick<Deliverable, "file" | "downloadName">> = {
  guia1m: { file: "guia-1m-em-uma-semana.pdf", downloadName: "1M-em-Uma-Semana.pdf" },
  riqueza: { file: "riqueza-oculta-o-metodo.pdf", downloadName: "Riqueza-Oculta-O-Metodo.pdf" },
  fichas: { file: "riqueza-oculta-fichas.pdf", downloadName: "Riqueza-Oculta-Fichas.pdf" }
};

const TITLES: Record<Catalog, Record<DeliverableId, string>> = {
  v1: { guia1m: "Guia 1M em Uma Semana", riqueza: "Bónus: Riqueza Oculta", fichas: "Bónus: Fichas do Método" },
  v2: { riqueza: "Riqueza Oculta: O Método", guia1m: "Bónus: 1M em Uma Semana", fichas: "Fichas do Método" }
};

function deliverable(id: DeliverableId, catalog: Catalog): Deliverable {
  return { id, title: TITLES[catalog][id], ...FILES[id] };
}

/** "bonus" é o id dos links antigos (?item=bonus) e aponta para o Riqueza Oculta. */
const ID_ALIASES: Record<string, DeliverableId> = {
  guia1m: "guia1m",
  riqueza: "riqueza",
  fichas: "fichas",
  bonus: "riqueza"
};

/** Resolve um id (ou alias antigo) para o entregável; o título é o do catálogo v1. */
export function getDeliverableById(id: string): Deliverable | undefined {
  const resolved = Object.hasOwn(ID_ALIASES, id) ? ID_ALIASES[id] : undefined;
  return resolved ? deliverable(resolved, "v1") : undefined;
}

/** Valor da flag `orderBump` gravada no providerPayload (boolean ou valor em Kz). */
function bumpFlag(payload: Record<string, unknown> | null): boolean | undefined {
  const ob = payload?.orderBump;
  if (typeof ob === "number") return ob > 0;
  if (typeof ob === "boolean") return ob;
  return undefined;
}

/**
 * Lista de entregáveis (ficheiros) a que um checkout pago dá direito.
 * - quiz → [] (análise é on-page, sem PDF)
 * - v1 (sem `catalog`): guia 1M, mais Riqueza Oculta e as Fichas do Método se houve bump. Sem flag,
 *   o bump deduz-se de ter pago acima do preço do ebook (checkouts legados).
 * - v2: Riqueza Oculta e Fichas do Método, mais guia 1M se `orderBump` for verdadeiro.
 * As Fichas acompanham sempre o Riqueza Oculta.
 */
export async function getDeliverables(
  providerPayload: unknown,
  amount: number
): Promise<Deliverable[]> {
  // A cobrança avulsa do grupo VIP não leva ficheiros (os do checkout principal já foram entregues).
  if (isVipAddon(providerPayload)) return [];
  const productType = await resolveProductType(providerPayload, amount);
  if (productType !== "ebook") return [];

  const payload =
    providerPayload && typeof providerPayload === "object"
      ? (providerPayload as Record<string, unknown>)
      : null;
  const catalog = catalogOf(payload);

  if (catalog === "v2") {
    const items = [deliverable("riqueza", "v2"), deliverable("fichas", "v2")];
    if (bumpFlag(payload) === true) items.push(deliverable("guia1m", "v2"));
    return items;
  }

  const { pricePromo } = await getSettings();
  const hasBump = bumpFlag(payload) ?? amount > pricePromo;
  const items = [deliverable("guia1m", "v1")];
  if (hasBump) items.push(deliverable("riqueza", "v1"), deliverable("fichas", "v1"));
  return items;
}

export { hasVipAccess } from "@/lib/catalog";
