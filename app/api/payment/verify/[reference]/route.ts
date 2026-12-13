import { NextRequest, NextResponse } from "next/server";
import { getDeliverables } from "@/lib/fulfillment";
import { canBuyVipAddon, catalogOf, hasVipAccess } from "@/lib/catalog";
import { findCheckout, getSettings, getWhatsAppGroupLink } from "@/lib/storage";

// GET /api/payment/verify/{reference}
// Verificação read-only (sem efeitos colaterais) usada pela página /acesso para
// validar um link tokenizado vindo do WhatsApp em QUALQUER dispositivo e saber
// que entregáveis (guia 1M e/ou bónus) mostrar.
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ reference: string }> }
) {
  const { reference } = await context.params;
  const record = await findCheckout(reference);
  const paid = record?.status === "paid";

  const items =
    paid && record
      ? (await getDeliverables(record.providerPayload, record.amount)).map(d => ({
          id: d.id,
          title: d.title
        }))
      : [];

  // `catalog` diz ao /acesso qual dos entregáveis é o principal e qual é o bump.
  const catalog = paid && record ? catalogOf(record.providerPayload) : null;

  // O link do grupo só sai para quem tem direito (bump comprado ou compra anterior ao bump).
  const vipLink =
    paid && record && hasVipAccess(record.providerPayload) ? await getWhatsAppGroupLink().catch(() => null) : null;

  // Pago sem o grupo VIP (e ainda vendável): o /acesso mostra a oferta avulsa, ao preço atual.
  const vipOffer =
    paid && record && !vipLink && canBuyVipAddon(record.providerPayload)
      ? { price: (await getSettings().catch(() => null))?.priceVipBump ?? null }
      : null;

  return NextResponse.json({ paid, name: record?.name ?? null, items, catalog, vipLink, vipOffer: vipOffer && vipOffer.price ? vipOffer : null });
}
