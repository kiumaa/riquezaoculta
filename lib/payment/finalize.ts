import { markCheckoutPaid, updateCheckoutStatus, recordAffiliateSale, insertFunnelEvent } from "@/lib/storage";
import { sendFBConversionPurchase, extractMetaMatch } from "@/lib/capi";
import { sendOrderConfirmation } from "@/lib/communication-service";
import { normalizePaykbStatus } from "@/lib/providers/payment/paykb";
import { logError } from "@/lib/logger";
import type { CheckoutRecord } from "@/lib/types";

export type FinalizeResult = "paid" | "already" | "amount_mismatch";

const DEFAULT_SOURCE_URL = "https://www.riquezaoculta.click/checkout/pagamento";

/** `received` nulo/indefinido = sem informação → aceita. Não numérico → não bate. */
export function amountsMatch(expected: number, received: unknown): boolean {
  if (received === null || received === undefined) return true;
  const n = Number(received);
  if (!Number.isFinite(n)) return false;
  return Math.round(n) === expected;
}

export function isModalFlow(checkout: CheckoutRecord): boolean {
  const p = checkout.providerPayload;
  return !!p && typeof p === "object" && (p as { flow?: unknown }).flow === "modal";
}

function recoveredFrom(checkout: CheckoutRecord): unknown {
  const p = checkout.providerPayload;
  return p && typeof p === "object" ? (p as { recoveredFrom?: unknown }).recoveredFrom : undefined;
}

/**
 * Único ponto de confirmação de pagamento (webhook + rota de estado).
 * A transição para "paid" é atómica: os efeitos só correm para quem a realiza.
 * Os efeitos são fire-and-forget — uma falha de CAPI/WhatsApp nunca falha a confirmação.
 */
export async function finalizePaidCheckout(
  checkout: CheckoutRecord,
  raw: unknown,
  sourceUrl?: string
): Promise<FinalizeResult> {
  const reference = checkout.reference;
  const { amount } = normalizePaykbStatus(raw);

  if (!amountsMatch(checkout.amount, amount)) {
    console.warn("[Finalize] Valor não corresponde ao checkout", { reference, expected: checkout.amount, received: amount });
    await updateCheckoutStatus(reference, "failed", { reason: "amount_mismatch", raw });
    return "amount_mismatch";
  }

  if (!(await markCheckoutPaid(reference, raw))) return "already";

  const quiet = (label: string) => (err: unknown) => logError("Finalize", `${label} falhou para ${reference}`, err);

  void recordAffiliateSale(reference).catch(quiet("recordAffiliateSale"));
  void sendFBConversionPurchase(
    checkout.name,
    checkout.phone,
    checkout.amount,
    reference,
    sourceUrl ?? DEFAULT_SOURCE_URL,
    extractMetaMatch(checkout.providerPayload)
  ).catch(quiet("CAPI"));
  void sendOrderConfirmation(checkout.phone, checkout.name, { reference }).catch(quiet("sendOrderConfirmation"));
  void insertFunnelEvent({ event: "paid", reference, phone: checkout.phone }).catch(quiet("funnel paid"));
  if (recoveredFrom(checkout)) {
    void insertFunnelEvent({
      event: "recovery_paid",
      reference,
      phone: checkout.phone,
      meta: { recoveredFrom: recoveredFrom(checkout) }
    }).catch(quiet("funnel recovery_paid"));
  }

  return "paid";
}
