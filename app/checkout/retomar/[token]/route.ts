import { NextRequest, NextResponse } from "next/server";
import { logError } from "@/lib/logger";
import { vipAddonTarget } from "@/lib/catalog";
import { verifyResumeToken } from "@/lib/recovery/resume-token";
import { findCheckout, insertFunnelEvent } from "@/lib/storage";

export const dynamic = "force-dynamic";

const CHECKOUT_PATH = "/checkout/pagamento";

/**
 * Link de retoma enviado na recuperação por WhatsApp. Token válido → checkout pré-preenchido
 * (o preço é sempre recalculado no servidor); se já foi pago → página de acesso.
 * Token inválido/expirado → checkout normal, sem erro.
 */
export async function GET(req: NextRequest, context: { params: Promise<{ token: string }> }) {
  const fallback = () => NextResponse.redirect(new URL(CHECKOUT_PATH, req.url), 302);

  try {
    const { token } = await context.params;
    const ref = await verifyResumeToken(token);
    if (!ref) return fallback();
    const checkout = await findCheckout(ref);
    if (!checkout) return fallback();

    await insertFunnelEvent({ event: "recovery_link_open", reference: checkout.reference, phone: checkout.phone });

    // Já pago: leva ao acesso, nunca a um checkout novo (evita uma segunda cobrança).
    if (checkout.status === "paid") {
      return NextResponse.redirect(new URL(`/acesso?ref=${encodeURIComponent(checkout.reference)}`, req.url), 302);
    }

    // Grupo VIP avulso por pagar: volta ao acesso do checkout principal, nunca ao checkout do produto.
    const addonTarget = vipAddonTarget(checkout.providerPayload);
    if (addonTarget) {
      return NextResponse.redirect(new URL(`/acesso?ref=${encodeURIComponent(addonTarget)}`, req.url), 302);
    }

    const p = (checkout.providerPayload ?? {}) as { product?: unknown };
    const product = p.product === "quiz" || p.product === "ebook_upsell" ? p.product : "ebook";
    const target = `${CHECKOUT_PATH}?product=${product}&r=${encodeURIComponent(token)}`;
    return NextResponse.redirect(new URL(target, req.url), 302);
  } catch (error) {
    logError("Resume", "Falha ao abrir link de retoma", error instanceof Error ? error.message : "erro");
    return fallback();
  }
}
