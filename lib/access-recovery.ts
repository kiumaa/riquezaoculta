import { isValidPhone, normalizePhone } from "@/lib/phone";
import { findLatestPaidCheckoutByPhone } from "@/lib/storage";

export type AccessLookup =
  | { status: "invalid_phone" }
  | { status: "not_found" }
  | { status: "found"; reference: string };

/**
 * "Já compraste? Recupera o teu acesso": com o número da compra, devolve a referência da
 * última compra paga, que abre a entrega no /acesso. Só a referência: nem nome nem valores.
 */
export async function findAccessByPhone(rawPhone: string): Promise<AccessLookup> {
  if (!isValidPhone(rawPhone)) return { status: "invalid_phone" };
  const checkout = await findLatestPaidCheckoutByPhone(normalizePhone(rawPhone));
  if (!checkout) return { status: "not_found" };
  return { status: "found", reference: checkout.reference };
}
