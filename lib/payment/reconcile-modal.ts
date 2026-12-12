import { getPaykbStatus } from "@/lib/providers/payment/paykb";
import { finalizePaidCheckout, type FinalizeResult } from "@/lib/payment/finalize";
import { isModalFlow } from "@/lib/payment/flow";
import { updateCheckoutStatus } from "@/lib/storage";
import type { CheckoutRecord } from "@/lib/types";

/**
 * Reconciliação de um checkout MODAL com a PayKB (rota de estado + cron).
 *
 * A PayKB deixa o cliente repetir dentro da mesma cobrança: um `failed` do provider não é final.
 * Só passa a `failed` local se o provider disser expirado/cancelado ou se o checkout tiver mais de
 * 60 min. Um checkout modal `failed` (sem amount_mismatch) continua a ser verificado durante 24 h:
 * um pagamento depois de uma falha nunca se perde.
 */

const MIN = 60_000;
export const MODAL_FAILED_FINAL_AFTER_MS = 60 * MIN;
export const MODAL_FAILED_RECHECK_WINDOW_MS = 24 * 60 * MIN;

const FINAL_PROVIDER_STATUSES = new Set(["expired", "cancelled", "canceled"]);

export type ModalReconcileOutcome = `paid:${FinalizeResult}` | "failed" | "provider_failed" | "pending";

function asRecord(v: unknown): Record<string, unknown> | undefined {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
}

/** O provider diz expirado/cancelado (na raiz ou em `data`): não há repetição possível. */
export function isFinalProviderFailure(raw: unknown): boolean {
  const root = asRecord(raw);
  return [root, asRecord(root?.data)].some(l => {
    const s = l && typeof l.status === "string" ? l.status.toLowerCase() : "";
    return FINAL_PROVIDER_STATUSES.has(s);
  });
}

/**
 * Razões de `failed` que nunca podem passar a pagas: valor divergente (um humano resolve) e cobranças que o
 * cliente nunca chegou a ver (erro ao criar na PayKB, ou URL do modal fora da lista permitida).
 */
const UNPAYABLE_REASONS = new Set(["amount_mismatch", "charge_error", "modal_url_not_allowed"]);

function isUnpayableFailure(c: CheckoutRecord): boolean {
  const reason = asRecord(c.providerPayload)?.reason;
  return typeof reason === "string" && UNPAYABLE_REASONS.has(reason);
}

/** Checkout modal `failed` local que ainda pode ser pago: tem uma razão recuperável e menos de 24 h. */
export function isRecheckableFailedModal(c: CheckoutRecord, now: number): boolean {
  if (c.status !== "failed" || !isModalFlow(c) || isUnpayableFailure(c)) return false;
  const age = now - new Date(c.createdAt).getTime();
  return Number.isFinite(age) && age <= MODAL_FAILED_RECHECK_WINDOW_MS;
}

export async function reconcileModalCheckout(
  c: CheckoutRecord,
  opts: { now?: number; timeoutMs?: number } = {}
): Promise<ModalReconcileOutcome> {
  const now = opts.now ?? Date.now();
  const provider =
    opts.timeoutMs === undefined
      ? await getPaykbStatus(c.reference)
      : await getPaykbStatus(c.reference, { timeoutMs: opts.timeoutMs });

  if (provider.status === "paid") return `paid:${await finalizePaidCheckout(c, provider.raw)}`;
  if (provider.status !== "failed") return "pending";
  if (c.status !== "pending") return "failed"; // já failed localmente: nada a escrever

  const age = now - new Date(c.createdAt).getTime();
  if (isFinalProviderFailure(provider.raw) || age > MODAL_FAILED_FINAL_AFTER_MS) {
    await updateCheckoutStatus(c.reference, "failed", provider.raw);
    return "failed";
  }

  // Falha repetível: fica pending (o modal pode ainda ser pago). Escreve só na 1.ª vez: o polling do browser
  // (2,5 s) e o cron repetiriam a escrita e correriam contra outras escritas ao payload (leitura-e-escrita).
  if (asRecord(c.providerPayload)?.lastProviderStatus === "failed") return "provider_failed";
  // providerPayload faz merge raso.
  await updateCheckoutStatus(c.reference, "pending", {
    lastProviderStatus: "failed",
    lastProviderStatusAt: new Date(now).toISOString()
  });
  return "provider_failed";
}
