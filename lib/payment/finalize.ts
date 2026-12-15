import { markCheckoutPaid, updateCheckoutStatus, recordAffiliateSale, insertFunnelEvent } from "@/lib/storage";
import { sendPurchaseAndMark } from "@/lib/payment/capi-purchase";
import { sendCentralEvent } from "@/lib/messaging/central-events";
import { sendOrderConfirmation } from "@/lib/communication-service";
import { catalogOf, hasVipAccess, productNames, vipAddonTarget } from "@/lib/catalog";
import { confirmVipAddon, grantVipForAddon } from "@/lib/payment/vip-addon";
import { normalizePaykbStatus } from "@/lib/providers/payment/paykb";
import { logError } from "@/lib/logger";
import { runInBackground } from "@/lib/run-in-background";
import { isModalFlow } from "@/lib/payment/flow";
import { sendAmountMismatchAlert } from "@/lib/recovery/alerts";
import type { CheckoutRecord } from "@/lib/types";

export { isModalFlow };

export type FinalizeResult = "paid" | "already" | "amount_mismatch";

/** `received` nulo/indefinido = sem informação → aceita. Não numérico → não bate. */
export function amountsMatch(expected: number, received: unknown): boolean {
  if (received === null || received === undefined) return true;
  const n = Number(received);
  if (!Number.isFinite(n)) return false;
  return Math.round(n) === expected;
}

function isAmountMismatch(checkout: CheckoutRecord): boolean {
  const p = checkout.providerPayload;
  return !!p && typeof p === "object" && (p as { reason?: unknown }).reason === "amount_mismatch";
}

function recoveredFrom(checkout: CheckoutRecord): unknown {
  const p = checkout.providerPayload;
  return p && typeof p === "object" ? (p as { recoveredFrom?: unknown }).recoveredFrom : undefined;
}

/**
 * Único ponto de confirmação de pagamento (webhook + rota de estado).
 * A transição para "paid" é atómica: os efeitos só correm para quem a realiza.
 * Os efeitos correm em `after()` (sobrevivem à resposta) — uma falha de CAPI/WhatsApp nunca falha a confirmação.
 */
export async function finalizePaidCheckout(
  checkout: CheckoutRecord,
  raw: unknown,
  sourceUrl?: string
): Promise<FinalizeResult> {
  const reference = checkout.reference;
  const { amount } = normalizePaykbStatus(raw);

  const mismatch = !amountsMatch(checkout.amount, amount);
  if (mismatch) {
    console.warn("[Finalize] Valor não corresponde ao checkout", { reference, expected: checkout.amount, received: amount });
    // `isModalFlow` lê só providerPayload.flow, escrito pelo servidor ao criar a cobrança — nunca um valor do cliente.
    if (isModalFlow(checkout)) {
      const alreadyFlagged = isAmountMismatch(checkout);
      await updateCheckoutStatus(reference, "failed", { reason: "amount_mismatch", raw });
      // Estado final sem entrega: um humano tem de resolver. Aguardado (com timeout) — serverless.
      if (!alreadyFlagged) await sendAmountMismatchAlert(checkout, amount, "modal");
      return "amount_mismatch";
    }
  }

  if (!(await markCheckoutPaid(reference, raw))) return "already";
  const paidAt = new Date();

  // Legado (API Ultra): o valor vem só da KB (webhook HMAC ou re-verificação autenticada) e a semântica
  // de `amount` não está verificada — confirma como em produção, mas alerta um humano (só quem transitou).
  if (mismatch) await sendAmountMismatchAlert(checkout, amount, "legacy");

  const quiet = (label: string) => (err: unknown) => logError("Finalize", `${label} falhou para ${reference}`, err);
  const recovered = recoveredFrom(checkout);

  // Cobrança avulsa do grupo VIP: o direito vai para o checkout principal ANTES de responder "paid",
  // para o /acesso já mostrar o link. Se falhar, o cron repete (idempotente) e um humano vê o erro no log.
  const isAddon = vipAddonTarget(checkout.providerPayload) !== null;
  if (isAddon && !(await grantVipForAddon(checkout).catch(() => false))) {
    logError("Finalize", `Grupo VIP pago mas não atribuído (${reference}); o cron repete`, new Error("grant_failed"));
  }

  // Efeitos depois da transição: uma falha de CAPI/WhatsApp nunca falha a confirmação.
  runInBackground("Finalize", () =>
    Promise.all([
      recordAffiliateSale(reference).catch(quiet("recordAffiliateSale")),
      // Falha da Meta → `_capi.purchase = "failed"` e o cron repete com o mesmo event_id e esta hora.
      sendPurchaseAndMark(checkout, { paidAt, attempts: 1, sourceUrl }).catch(quiet("CAPI")),
      // Pára a automação "Compra a meio" na Central (aceite sem consentimento; sem Central não faz nada).
      sendCentralEvent({ evento: "comprou", telefone: checkout.phone, id: reference }).catch(quiet("Central comprou")),
      (isAddon
        ? confirmVipAddon(checkout)
        : sendOrderConfirmation(checkout.phone, checkout.name, { reference, productName: productNames(catalogOf(checkout.providerPayload)).main, vip: hasVipAccess(checkout.providerPayload) })
      ).catch(quiet("sendOrderConfirmation")),
      insertFunnelEvent({ event: "paid", reference, phone: checkout.phone }).catch(quiet("funnel paid")),
      recovered
        ? insertFunnelEvent({
            event: "recovery_paid",
            reference,
            phone: checkout.phone,
            meta: { recoveredFrom: recovered }
          }).catch(quiet("funnel recovery_paid"))
        : undefined
    ])
  );

  return "paid";
}
