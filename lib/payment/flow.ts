export type PaymentFlow = "modal" | "legacy";

/** Cookie de override de teste (só definido por /api/admin/payment-test). */
export const PAY_FLOW_COOKIE = "ro_pay_flow";
export const PAY_FLOW_COOKIE_MAX_AGE = 2 * 60 * 60; // 2 h, em segundos

/** O cookie "modal"/"legacy" ganha sobre o setting; qualquer outro valor é ignorado. */
export function resolvePaymentFlow(setting: PaymentFlow, overrideCookie: string | undefined): PaymentFlow {
  return overrideCookie === "modal" || overrideCookie === "legacy" ? overrideCookie : setting;
}
