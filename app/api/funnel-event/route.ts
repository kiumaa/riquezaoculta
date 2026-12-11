import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { consumeRateLimit } from "@/lib/rate-limit";
import { computeCharge } from "@/lib/payment/pricing";
import { isModalFlow } from "@/lib/payment/finalize";
import { env } from "@/lib/env";
import { logError } from "@/lib/logger";
import { findCheckout, getPaymentFlowSettings, getSettings, hasFunnelEvent, insertFunnelEvent } from "@/lib/storage";
import type { CheckoutRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    event: z.enum(["checkout_view", "modal_open", "modal_close_unpaid", "rescue_retry_click"]),
    reference: z.string().min(1).max(64).optional()
  })
  .strict();

async function alertHumanClose(checkout: CheckoutRecord) {
  const { humanCloseEnabled } = await getPaymentFlowSettings();
  if (!humanCloseEnabled) return;
  if (await hasFunnelEvent({ event: "human_alert_sent", reference: checkout.reference })) return;

  // Dedupe primeiro: grava o evento ANTES de enviar o alerta.
  await insertFunnelEvent({ event: "human_alert_sent", reference: checkout.reference, phone: checkout.phone });

  const url = env.PUSHCUT_URL;
  if (!url) return;

  const p = (checkout.providerPayload ?? {}) as { product?: unknown; orderBump?: unknown };
  const product = p.product === "quiz" || p.product === "ebook_upsell" ? p.product : "ebook";
  const settings = await getSettings();
  const { description } = computeCharge({ product, orderBump: p.orderBump === true, settings });

  // Aguardado (com timeout): em serverless o pedido pode ser congelado após a resposta e o alerta perder-se.
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "🛒 Pagamento por fechar",
        text: `${checkout.name} · ${checkout.phone} · ${description} · ${Math.round(checkout.amount)} Kz`
      }),
      signal: AbortSignal.timeout(5000)
    });
  } catch (error) {
    logError("FunnelEvent", "Falha ao enviar alerta Pushcut", error instanceof Error ? error.message : "erro");
  }
}

export async function POST(req: NextRequest) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  if (!consumeRateLimit(`funnel-event:${ip}`, 60, 60_000).allowed) {
    return NextResponse.json({ error: "Demasiados pedidos." }, { status: 429 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const { event, reference } = parsed.data;

  try {
    const checkout = reference ? await findCheckout(reference) : null;
    await insertFunnelEvent({
      event,
      reference: checkout ? checkout.reference : undefined,
      phone: checkout?.phone
    });

    if (event === "modal_close_unpaid" && checkout && checkout.status === "pending" && isModalFlow(checkout)) {
      await alertHumanClose(checkout);
    }
  } catch (error) {
    logError("FunnelEvent", "Falha ao processar evento de funil", error instanceof Error ? error.message : "erro");
  }

  return new NextResponse(null, { status: 204 });
}
