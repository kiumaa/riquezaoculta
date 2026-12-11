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
      content={{
        support_label:         c.support_label         ?? "Precisas de ajuda para pagar? Tem alguma dúvida?",
        support_cta:           c.support_cta           ?? "Falar com a equipa no WhatsApp",
        support_context:       c.support_context       ?? "Atendimento humano imediato",
        benefit_1:             c.benefit_1             ?? "Download imediato do Guia Definitivo",
        benefit_2:             c.benefit_2             ?? "Acesso ao Grupo VIP no WhatsApp",
        benefit_3:             c.benefit_3             ?? "Garantia de 7 dias sem risco",
        quick_replies: [
          c.quick_reply_1 ?? "É seguro pagar aqui?",
          c.quick_reply_2 ?? "O que recebo exactamente?",
          c.quick_reply_3 ?? "Como pago no ATM?",
          c.quick_reply_4 ?? "2499 Kz é muito caro?",
        ],
        vip_cta:               c.vip_cta               ?? "Aceder ao Grupo VIP →",
        vip_context_payment:   c.vip_context_payment   ?? "Ainda estás a confirmar o pagamento. O grupo fica disponível após confirmação.",
        vip_context_confirmed: c.vip_context_confirmed ?? "Pagamento confirmado! Entra na comunidade",
        testimonial_1_name:  c.testimonial_1_name  ?? "Maria Santos",
        testimonial_1_text:  c.testimonial_1_text  ?? "Fiz o simulador por curiosidade e em 3 semanas mudei 2 hábitos que estavam a sabotar as minhas finanças.",
        testimonial_1_stars: c.testimonial_1_stars ?? "5",
        testimonial_2_name:  c.testimonial_2_name  ?? "Carlos Mendes",
        testimonial_2_text:  c.testimonial_2_text  ?? "O guia mostrou-me que o problema era a minha forma de pensar. Recomendo a toda a gente.",
        testimonial_2_stars: c.testimonial_2_stars ?? "5",
        testimonial_3_name:  c.testimonial_3_name  ?? "João Ferreira",
        testimonial_3_text:  c.testimonial_3_text  ?? "Conteúdo directo ao ponto. Sem teorias, só estratégias que funcionam mesmo.",
        testimonial_3_stars: c.testimonial_3_stars ?? "5",
        countdown_text:      c.countdown_text      ?? "A tua reserva expira em:",
        order_bump_title:    c.order_bump_title    ?? "SIM! Quero adicionar o Guia Riqueza Oculta à minha encomenda",
        order_bump_subtitle: c.order_bump_subtitle ?? "Por apenas mais {preço}, descobre como encontrar o dinheiro que estás a deixar na mesa.",
        order_bump_label:    c.order_bump_label    ?? "Oferta Única",
      }}
    />
  );
}
