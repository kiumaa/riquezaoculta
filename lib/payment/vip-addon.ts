import { catalogOf, productNames, vipAddonTarget } from "@/lib/catalog";
import { sendOrderConfirmation } from "@/lib/communication-service";
import { findCheckout, grantVipAccess, markConfirmationSent } from "@/lib/storage";
import type { CheckoutRecord } from "@/lib/types";

/**
 * Cobrança avulsa do grupo VIP já paga: dá o direito ao checkout principal (`vipFor`).
 * Idempotente: pode correr outra vez (cron) sem efeitos duplicados. false = não deu (sem alvo ou falha).
 */
export async function grantVipForAddon(addon: CheckoutRecord): Promise<boolean> {
  const target = vipAddonTarget(addon.providerPayload);
  if (!target) return false;
  return grantVipAccess(target);
}

/**
 * Envia ao cliente o acesso do checkout principal, agora com o link do grupo, e marca a cobrança avulsa
 * como confirmada (o cron não a volta a tratar como uma compra por confirmar). Chave de dedupe nova:
 * o acesso original já foi enviado com a mesma chave automática.
 */
export async function confirmVipAddon(addon: CheckoutRecord): Promise<boolean> {
  const target = vipAddonTarget(addon.providerPayload);
  if (!target) return false;
  const main = await findCheckout(target);
  if (!main) return false;
  const delivered = await sendOrderConfirmation(main.phone, main.name, {
    reference: target,
    trigger: "manual",
    productName: productNames(catalogOf(main.providerPayload)).main,
    vip: true
  });
  if (delivered) await markConfirmationSent(addon.reference).catch(() => {});
  return delivered;
}
