import { sendOrderConfirmation } from "@/lib/communication-service";
import { catalogOf, productNames } from "@/lib/catalog";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { findLatestPaidCheckoutByPhone, getCommunicationLogs } from "@/lib/storage";

/**
 * Limite por número, contado nos registos de comunicação (vale entre instâncias): no máximo
 * 4 envios manuais numa hora. Um reenvio pode gerar 2 registos (WhatsApp e SMS), por isso
 * são pelo menos 2 reenvios. A confirmação automática depois de pagar não conta.
 */
export const RECOVERY_MAX_PER_HOUR = 4;

export type RecoveryOutcome = "invalid_phone" | "not_found" | "rate_limited" | "sent" | "send_failed";

/**
 * Reenvia o link pessoal de acesso para o número da compra (WhatsApp, ou SMS se falhar).
 * O link nunca é devolvido a quem pede: só chega ao telemóvel de quem pagou.
 */
export async function recoverAccess(rawPhone: string, now = Date.now()): Promise<RecoveryOutcome> {
  if (!isValidPhone(rawPhone)) return "invalid_phone";
  const phone = normalizePhone(rawPhone);

  const checkout = await findLatestPaidCheckoutByPhone(phone);
  if (!checkout) return "not_found";

  const logs = await getCommunicationLogs({ phone: checkout.phone, limit: 20 });
  const recent = logs.filter(l => l.type === "confirmation" && l.trigger === "manual" && now - Date.parse(l.createdAt) < 60 * 60 * 1000);
  if (recent.length >= RECOVERY_MAX_PER_HOUR) return "rate_limited";

  const ok = await sendOrderConfirmation(checkout.phone, checkout.name, {
    reference: checkout.reference,
    productName: productNames(catalogOf(checkout.providerPayload)).main,
    trigger: "manual"
  });
  return ok ? "sent" : "send_failed";
}
