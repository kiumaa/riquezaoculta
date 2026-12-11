import { cookies } from "next/headers";
import { findCheckout, getFunnelContentMap, getPaymentFlowSettings, getSettings, getWhatsAppGroupLink } from "@/lib/storage";
import { PAY_FLOW_COOKIE, resolveRequestPaymentFlow } from "@/lib/payment/flow";
import { isAdmin } from "@/lib/admin-auth";
import { verifyResumeToken } from "@/lib/recovery/resume-token";
import CheckoutPagamentoClient, { type CheckoutPrefill } from "./client";

export const dynamic = "force-dynamic";

/** Dados do checkout original a partir de um token de retoma válido. Qualquer falha → sem prefill. */
async function loadPrefill(token: string): Promise<CheckoutPrefill | null> {
  try {
    const ref = await verifyResumeToken(token);
    if (!ref) return null;
    const checkout = await findCheckout(ref);
    if (!checkout) return null;
    const payload = (checkout.providerPayload ?? {}) as { product?: unknown; orderBump?: unknown };
    const product =
      payload.product === "quiz" || payload.product === "ebook_upsell" ? payload.product : "ebook";
    return { name: checkout.name, phone: checkout.phone, product, orderBump: payload.orderBump === true };
  } catch {
    return null;
  }
}

export default async function CheckoutPagamentoPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const [prices, c, produto, whatsappLink, flowSettings, cookieStore, query] = await Promise.all([
    getSettings(),
    getFunnelContentMap("payment"),
    getFunnelContentMap("produto"),
    getWhatsAppGroupLink(),
    getPaymentFlowSettings(),
    cookies(),
    searchParams,
  ]);

  // Com o setting em "legacy", o cookie de teste só abre o modal a um admin com sessão válida.
  const flow = await resolveRequestPaymentFlow(flowSettings.paymentFlow, cookieStore.get(PAY_FLOW_COOKIE)?.value, isAdmin);
  const token = typeof query.r === "string" ? query.r : undefined;
  const prefill = flow === "modal" && token ? await loadPrefill(token) : null;

  return (
    <CheckoutPagamentoClient
      flow={flow}
      prefill={prefill ?? undefined}
      resumeToken={prefill ? token : undefined}
      initialPrices={prices}
      whatsappLink={whatsappLink}
      produto={produto}
      // Os defaults vêm de getFunnelContentMap("payment") (FUNNEL_CONTENT_DEFAULTS).
      content={{
        support_label:         c.support_label,
        support_cta:           c.support_cta,
        support_context:       c.support_context,
        benefit_2:             c.benefit_2,
        benefit_3:             c.benefit_3,
        quick_replies: [
          c.quick_reply_1,
          c.quick_reply_2,
          c.quick_reply_3,
          c.quick_reply_4,
        ],
        vip_cta:               c.vip_cta,
        vip_context_payment:   c.vip_context_payment,
        vip_context_confirmed: c.vip_context_confirmed,
        testimonial_1_name:  c.testimonial_1_name,
        testimonial_1_text:  c.testimonial_1_text,
        testimonial_1_stars: c.testimonial_1_stars,
        testimonial_2_name:  c.testimonial_2_name,
        testimonial_2_text:  c.testimonial_2_text,
        testimonial_2_stars: c.testimonial_2_stars,
        testimonial_3_name:  c.testimonial_3_name,
        testimonial_3_text:  c.testimonial_3_text,
        testimonial_3_stars: c.testimonial_3_stars,
        countdown_text:      c.countdown_text,
        order_bump_label:    c.order_bump_label,
      }}
    />
  );
}
