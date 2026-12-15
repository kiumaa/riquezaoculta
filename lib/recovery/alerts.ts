import { env } from "@/lib/env";
import { logError } from "@/lib/logger";
import { isModalFlow } from "@/lib/payment/flow";
import { computeCharge } from "@/lib/payment/pricing";
import { catalogOf, isVipAddon } from "@/lib/catalog";
import { getPaymentFlowSettings, getSettings, hasFunnelEvent, insertFunnelEvent } from "@/lib/storage";
import type { CheckoutRecord } from "@/lib/types";

/**
 * Alertas Pushcut ao operador. Em ambos: o marcador de dedupe é gravado ANTES do envio, e o
 * envio é aguardado (com timeout) — em serverless o pedido pode ser congelado após a resposta.
 */

const PUSHCUT_TIMEOUT_MS = 5000;
const CHANNEL_DOWN_DEDUPE_MS = 3_600_000;

async function pushcut(title: string, text: string): Promise<void> {
  const url = env.PUSHCUT_URL;
  if (!url) return;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, text }),
      signal: AbortSignal.timeout(PUSHCUT_TIMEOUT_MS)
    });
  } catch (error) {
    logError("Alerts", `Falha ao enviar alerta Pushcut "${title}"`, error instanceof Error ? error.message : "erro");
  }
}

/**
 * Alerta de fecho humano: só com `humanCloseEnabled`, checkout modal `pending`, no máximo 1 por checkout.
 * Devolve true se o alerta foi disparado.
 */
export async function sendHumanCloseAlert(checkout: CheckoutRecord): Promise<boolean> {
  if (checkout.status !== "pending" || !isModalFlow(checkout) || isVipAddon(checkout.providerPayload)) return false;
  const { humanCloseEnabled } = await getPaymentFlowSettings();
  if (!humanCloseEnabled) return false;
  if (await hasFunnelEvent({ event: "human_alert_sent", reference: checkout.reference })) return false;

  await insertFunnelEvent({ event: "human_alert_sent", reference: checkout.reference, phone: checkout.phone });

  const p = (checkout.providerPayload ?? {}) as { product?: unknown; orderBump?: unknown };
  const product = p.product === "quiz" || p.product === "ebook_upsell" ? p.product : "ebook";
  const settings = await getSettings();
  const { description } = computeCharge({ product, orderBump: p.orderBump === true, settings, catalog: catalogOf(checkout.providerPayload) });

  await pushcut(
    "🛒 Pagamento por fechar",
    `${checkout.name} · ${checkout.phone} · ${description} · ${Math.round(checkout.amount)} Kz`
  );
  return true;
}

/** Canal WhatsApp (Central ou Baileys) desligado: no máximo 1 alerta por hora. Devolve true se disparou. */
export async function sendChannelDownAlert(): Promise<boolean> {
  if (await hasFunnelEvent({ event: "channel_down_alert", sinceMs: CHANNEL_DOWN_DEDUPE_MS })) return false;
  await insertFunnelEvent({ event: "channel_down_alert" });
  await pushcut(
    "⚠️ WhatsApp desligado",
    "O serviço de WhatsApp diz que a sessão não está ligada. As mensagens de recuperação e confirmação podem não sair. Verifica o serviço."
  );
  return true;
}

/**
 * Pagamento com valor diferente do checkout. Modal: fica `failed` sem entrega. Legado: é confirmado
 * (paridade com produção) mas um humano tem de rever. Sem dados pessoais além da referência.
 * Sem dedupe próprio — o caller só chama uma vez por checkout.
 */
export async function sendAmountMismatchAlert(
  checkout: CheckoutRecord,
  received: number | null,
  flow: "modal" | "legacy"
): Promise<void> {
  const outcome = flow === "modal" ? "não entregue (failed)" : "confirmado como pago";
  await pushcut(
    "⚠️ Pagamento com valor diferente",
    `${checkout.reference} · fluxo ${flow} · esperado ${Math.round(checkout.amount)} Kz, recebido ${received ?? "?"} Kz · ${outcome}. Verifica no provider e resolve à mão.`
  );
}
