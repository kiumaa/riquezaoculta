export type PaymentFlow = "modal" | "legacy";

/** Cookie de override de teste (só definido por /api/admin/payment-test). */
export const PAY_FLOW_COOKIE = "ro_pay_flow";
export const PAY_FLOW_COOKIE_MAX_AGE = 2 * 60 * 60; // 2 h, em segundos

/**
 * Em produção, o modal sem PAYKB_SECRET_KEY não consegue cobrar: fica no legado até a chave existir.
 * Fora de produção o modal funciona simulado, por isso não muda nada.
 */
export function modalAvailable(setting: PaymentFlow, opts: { isProd: boolean; hasKey: boolean }): PaymentFlow {
  return setting === "modal" && opts.isProd && !opts.hasKey ? "legacy" : setting;
}

/** O cookie "modal"/"legacy" ganha sobre o setting; qualquer outro valor é ignorado. */
export function resolvePaymentFlow(setting: PaymentFlow, overrideCookie: string | undefined): PaymentFlow {
  return overrideCookie === "modal" || overrideCookie === "legacy" ? overrideCookie : setting;
}

/**
 * Fluxo para ESTE pedido. Com o setting em "legacy" (interruptor de recuo) o cookie "modal" só vale
 * com sessão de admin válida — o cookie sozinho nunca reabre o fluxo novo. Erro na verificação → legacy.
 */
export async function resolveRequestPaymentFlow(
  setting: PaymentFlow,
  overrideCookie: string | undefined,
  isAdmin: () => Promise<boolean>
): Promise<PaymentFlow> {
  const resolved = resolvePaymentFlow(setting, overrideCookie);
  if (setting === "legacy" && resolved === "modal") {
    try {
      return (await isAdmin()) ? "modal" : "legacy";
    } catch {
      return "legacy";
    }
  }
  return resolved;
}

/** Checkout criado pelo fluxo modal PayKB (`providerPayload.flow === "modal"`). */
export function isModalFlow(checkout: { providerPayload?: unknown }): boolean {
  const p = checkout.providerPayload;
  return !!p && typeof p === "object" && (p as { flow?: unknown }).flow === "modal";
}
