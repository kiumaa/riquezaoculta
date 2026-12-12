import { NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { extractWebhookReference, isWebhookPaid, getChargeStatus } from "@/lib/providers/payment/kbagency";
import { getPaykbStatus, normalizePaykbStatus } from "@/lib/providers/payment/paykb";
import { verifyWithAnySecret } from "@/lib/security/webhook-signature";
import { findCheckout } from "@/lib/storage";
import { finalizePaidCheckout, isModalFlow } from "@/lib/payment/finalize";

// Este handler pode chamar a API da KB (re-verificação de status), que faz
// whitelist por IP sul-africano — por isso é fixado à região cpt1 (Cape Town).
export const preferredRegion = "cpt1";
export const dynamic = "force-dynamic";

const SIGNATURE_HEADERS = ["x-paykb-signature", "x-kb-signature", "x-kbagency-signature", "x-signature"];

function ok() {
  return NextResponse.json({ status: "ok" });
}

export async function POST(req: NextRequest) {
  const startTime = Date.now();

  try {
    const raw = await req.text();

    // Nunca registar a assinatura nem os secrets.
    let signature: string | null = null;
    for (const h of SIGNATURE_HEADERS) {
      signature = req.headers.get(h);
      if (signature) break;
    }
    const signatureValid = verifyWithAnySecret(
      raw,
      [env.PAYKB_WEBHOOK_SECRET, env.KB_AGENCY_WEBHOOK_SECRET],
      signature
    );

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      console.error("[Webhook] JSON inválido");
      return NextResponse.json({ error: "invalid json" }, { status: 400 });
    }

    const reference = extractWebhookReference(payload);
    if (!reference) {
      console.warn("[Webhook] Referência em falta no payload");
      return NextResponse.json({ error: "missing reference" }, { status: 400 });
    }

    console.log("[Webhook] Processing reference", { reference, event: payload.event, signatureValid });

    const checkout = await findCheckout(reference);
    if (!checkout) {
      // 200 para evitar retries inúteis do gateway.
      console.warn("[Webhook] Checkout não encontrado", { reference });
      return ok();
    }

    // Já pago: nada a fazer (evita chamadas ao provider e um falso "valor divergente" num reenvio do webhook).
    if (checkout.status === "paid") {
      console.log("[Webhook] Checkout já pago — ignorado", { reference });
      return ok();
    }

    const claimsPaid =
      payload.event === "payment.success" ||
      isWebhookPaid(payload) ||
      normalizePaykbStatus(payload).status === "paid";

    if (!claimsPaid) {
      // payment.failed e afins: não mexe no estado (o cliente pode repetir dentro da mesma cobrança;
      // a rota de estado, via polling, é quem marca "failed").
      console.log("[Webhook] Evento não é de pagamento confirmado", { reference, event: payload.event });
      return ok();
    }

    // Assinatura válida = caminho de confiança. Caso contrário re-verificamos na API autenticada
    // da KB (fonte da verdade): um secret errado não perde pagamentos e um webhook forjado não confirma.
    let evidence: unknown = payload;
    if (!signatureValid) {
      if (isModalFlow(checkout)) {
        const provider = await getPaykbStatus(reference);
        if (provider.status !== "paid") {
          console.warn("[Webhook] Sem assinatura válida e a PayKB não confirma pago — ignorado", { reference, status: provider.status });
          return ok();
        }
        evidence = provider.raw;
      } else {
        const provider = await getChargeStatus(reference);
        if (provider.status !== "paid") {
          console.warn("[Webhook] Sem assinatura válida e a KB não confirma pago — ignorado", { reference, status: provider.status });
          return ok();
        }
        evidence = provider.raw;
      }
      console.log("[Webhook] Pagamento re-verificado e confirmado pelo provider", { reference });
    }

    try {
      const result = await finalizePaidCheckout(checkout, evidence, req.headers.get("referer") ?? undefined);
      console.log("[Webhook] Checkout finalizado", { reference, result, duration: Date.now() - startTime });
    } catch (error) {
      console.error("[Webhook] Falha ao finalizar checkout", { reference, error });
      // 500 para que o gateway faça retry.
      return NextResponse.json({ error: "failed to update status" }, { status: 500 });
    }

    return ok();
  } catch (error) {
    console.error("[Webhook] Erro não tratado", { error, duration: Date.now() - startTime });
    return NextResponse.json({ error: "internal error" }, { status: 500 });
  }
}
