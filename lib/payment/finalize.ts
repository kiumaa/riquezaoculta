import { after } from "next/server";
import { markCheckoutPaid, updateCheckoutStatus, recordAffiliateSale, insertFunnelEvent } from "@/lib/storage";
import { sendFBConversionPurchase, extractMetaMatch } from "@/lib/capi";
import { sendOrderConfirmation } from "@/lib/communication-service";
import { catalogOf, hasVipAccess, productNames, vipAddonTarget } from "@/lib/catalog";
import { confirmVipAddon, grantVipForAddon } from "@/lib/payment/vip-addon";
import { normalizePaykbStatus } from "@/lib/providers/payment/paykb";
import { logError } from "@/lib/logger";
import { isModalFlow } from "@/lib/payment/flow";
import { sendAmountMismatchAlert } from "@/lib/recovery/alerts";
import type { CheckoutRecord } from "@/lib/types";

export { isModalFlow };

export type FinalizeResult = "paid" | "already" | "amount_mismatch";

const DEFAULT_SOURCE_URL = "https://riquezaoculta.vercel.app/checkout/pagamento";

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
 * Corre `task` depois da resposta, sem a função ser congelada (Vercel: `after` → waitUntil).
 * Fora de um pedido (cron chamado directamente, scripts, testes) `after` lança: corre já, sem esperar.
 */
function runInBackground(task: () => Promise<unknown>): void {
  const safe = () => Promise.resolve().then(task).catch(err => logError("Finalize", "Efeitos em segundo plano falharam", err));
  try {
    after(safe);
  } catch {
    void safe();
  }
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
  runInBackground(() =>
    Promise.all([
      recordAffiliateSale(reference).catch(quiet("recordAffiliateSale")),
      sendFBConversionPurchase(
        checkout.name,
        checkout.phone,
        checkout.amount,
        reference,
        sourceUrl ?? DEFAULT_SOURCE_URL,
        extractMetaMatch(checkout.providerPayload),
        isAddon ? "vip_group" : undefined
      ).catch(quiet("CAPI")),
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
