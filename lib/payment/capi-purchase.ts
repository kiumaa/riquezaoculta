import { extractMetaMatch, sendFBConversionPurchase, type CapiOutcome } from "@/lib/capi";
import { vipAddonTarget } from "@/lib/catalog";
import { listCapiPurchaseRetries, markCapiPurchase, type CapiPurchaseMark } from "@/lib/storage";
import type { CheckoutRecord } from "@/lib/types";

const DEFAULT_SOURCE_URL = "https://riquezaoculta.vercel.app/checkout/pagamento";
const HOUR = 3_600_000;
// A Meta só aceita eventos com até 7 dias: fica uma hora de folga.
const RETRY_WINDOW_MS = 7 * 24 * HOUR - HOUR;
export const CAPI_MAX_ATTEMPTS = 5;
const RETRY_LIMIT = 5;

/**
 * Envia o Purchase de um checkout pago e grava o resultado em `_capi`, para o cron repetir se falhar.
 * Sempre o mesmo `event_id` (`purchase_<referência>`) e a hora real do pagamento.
 */
export async function sendPurchaseAndMark(
  checkout: CheckoutRecord,
  opts: { paidAt: Date; attempts: number; sourceUrl?: string }
): Promise<CapiOutcome> {
  const isAddon = vipAddonTarget(checkout.providerPayload) !== null;
  const outcome = await sendFBConversionPurchase(
    checkout.name,
    checkout.phone,
    checkout.amount,
    checkout.reference,
    opts.sourceUrl ?? DEFAULT_SOURCE_URL,
    extractMetaMatch(checkout.providerPayload),
    isAddon ? "vip_group" : undefined,
    opts.paidAt
  );
  if (outcome !== "skipped") {
    await markCapiPurchase(checkout.reference, {
      purchase: outcome,
      paidAt: opts.paidAt.toISOString(),
      attempts: opts.attempts,
      lastAt: new Date().toISOString()
    });
  }
  return outcome;
}

function capiMark(c: CheckoutRecord): CapiPurchaseMark | null {
  const p = c.providerPayload;
  const m = p && typeof p === "object" ? (p as { _capi?: unknown })._capi : undefined;
  if (!m || typeof m !== "object") return null;
  const mark = m as Partial<CapiPurchaseMark>;
  return typeof mark.paidAt === "string" && typeof mark.attempts === "number" ? (mark as CapiPurchaseMark) : null;
}

/** Repete, um a um e dentro do prazo, os Purchase que a Meta não aceitou. */
export async function retryFailedCapiPurchases(deadline: number): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  const due = await listCapiPurchaseRetries(RETRY_WINDOW_MS, CAPI_MAX_ATTEMPTS, RETRY_LIMIT);
  for (const c of due) {
    if (Date.now() > deadline) break;
    const mark = capiMark(c);
    if (!mark) continue;
    const paidAt = new Date(mark.paidAt);
    if (!Number.isFinite(paidAt.getTime()) || Date.now() - paidAt.getTime() > RETRY_WINDOW_MS) continue;
    const outcome = await sendPurchaseAndMark(c, { paidAt, attempts: mark.attempts + 1 });
    if (outcome === "sent") sent++;
    else if (outcome === "failed") failed++;
  }
  return { sent, failed };
}
