import { randomBytes } from "node:crypto";
import { metaIdSchema } from "@/lib/meta-ids";
import { z } from "zod";
import { createModalCharge } from "@/lib/providers/payment/paykb";
import { computeCharge } from "@/lib/payment/pricing";
import { CURRENT_CATALOG, VIP_ADDON_PRODUCT, canBuyVipAddon, catalogOf, hasVipAccess, productNames, vipAddonTarget } from "@/lib/catalog";
import { sendCentralEvent } from "@/lib/messaging/central-events";
import { WHATSAPP_CONSENT_TEXT, type WhatsappConsent } from "@/lib/messaging/consent";
import { resumeLink } from "@/lib/recovery/resume-token";
import { runInBackground } from "@/lib/run-in-background";
import { isAllowedModalUrl } from "@/lib/payment/modal-url";
import { verifyResumeToken } from "@/lib/recovery/resume-token";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { formatPriceKz } from "@/lib/format";
import { logError } from "@/lib/logger";
import {
  findCheckout,
  findRecentPendingModalCheckout,
  getSettings,
  insertCheckout,
  insertFunnelEvent,
  updateCheckoutStatus
} from "@/lib/storage";
import type { CheckoutRecord } from "@/lib/types";

// Nenhum valor monetário vem do browser: `.strict()` rejeita `amount` e quaisquer campos desconhecidos.
export const chargeBodySchema = z
  .object({
    name: z.string().min(2).max(80),
    phone: z.string().min(7).max(24).refine(isValidPhone, "Telefone inválido"),
    product: z.enum(["ebook", "ebook_upsell"]).default("ebook"), // "quiz" já não se vende (as compras antigas continuam a ser entregues)
    orderBump: z.boolean().default(false),
    vipBump: z.boolean().optional(), // grupo VIP do WhatsApp (sem valor = não)
    affiliateToken: z.string().max(32).optional(),
    ab: z.record(z.string()).optional(),
    fbp: metaIdSchema,
    fbc: metaIdSchema,
    retryReference: z.string().max(64).optional(),
    resumeToken: z.string().max(512).optional(),
    // Caixa "Aceito receber mensagens no WhatsApp…" marcada pela pessoa (desmarcada por defeito).
    whatsappConsent: z.boolean().optional()
  })
  .strict();

export type ChargeBody = z.infer<typeof chargeBodySchema>;

export type ChargeResult =
  | { reference: string; modalUrl: string; reused: boolean; paidReference?: undefined }
  /** Este browser já pagou este produto: não cobrar outra vez, mandar para /acesso. */
  | { paidReference: string; reference?: undefined; modalUrl?: undefined; reused?: undefined };

const REUSE_WINDOW_MS = 30 * 60_000;

function makeReference() {
  // A reference é uma chave de acesso: parte aleatória criptográfica.
  const random = Array.from(randomBytes(8), b => (b % 36).toString(36)).join("").toUpperCase();
  return `ROV2-${Date.now().toString(36).toUpperCase()}-${random}`;
}

function storedModalUrl(c: CheckoutRecord): string | null {
  const p = c.providerPayload;
  if (!p || typeof p !== "object") return null;
  const rec = p as { flow?: unknown; modalUrl?: unknown };
  return rec.flow === "modal" && typeof rec.modalUrl === "string" && isAllowedModalUrl(rec.modalUrl) ? rec.modalUrl : null;
}

function samePhone(a: string, b: string): boolean {
  const strip = (p: string) => (p.startsWith("244") ? p.slice(3) : p);
  return strip(normalizePhone(a)) === strip(normalizePhone(b));
}

/**
 * Uma reference deste browser (cookie assinado — NUNCA o telefone) já paga para o mesmo produto
 * e do catálogo atual.
 * Erro de leitura → ignora essa reference (no pior caso cria-se uma cobrança, como antes).
 */
async function findOwnedPaidReference(ownedRefs: string[], product: ChargeBody["product"]): Promise<string | null> {
  const rows = await Promise.all(
    ownedRefs.map(ref =>
      findCheckout(ref).catch(err => {
        logError("Payment", `Falha ao verificar se ${ref} já foi pago (segue)`, err instanceof Error ? err.message : "erro");
        return null;
      })
    )
  );
  // A mais recente primeiro (o cookie acrescenta no fim).
  for (const c of rows.reverse()) {
    const p = (c?.providerPayload ?? {}) as { product?: unknown };
    // Só conta uma compra do catálogo atual: um comprador v1 pode comprar o v2.
    if (c && c.status === "paid" && p.product === product && catalogOf(c.providerPayload) === CURRENT_CATALOG) return c.reference;
  }
  return null;
}

export async function createOrReuseModalCharge(
  input: ChargeBody,
  meta: { ip?: string; userAgent?: string; ownedRefs: string[] }
): Promise<ChargeResult> {
  const phone = normalizePhone(input.phone);
  const vipBump = input.vipBump === true;

  // 1) Reutilização, só com prova de posse: a reference tem de ter sido criada por ESTE browser
  //    (cookie assinado). Só o telefone nunca basta — a reference dá acesso a download/estado.
  const owns = (ref: string) => meta.ownedRefs.includes(ref);

  // 0) Já pagou este produto neste browser (p.ex. voltou ao checkout depois de pagar): nunca cobrar de novo.
  const paidReference = await findOwnedPaidReference(meta.ownedRefs, input.product);
  if (paidReference) return { paidReference };

  if (input.retryReference && owns(input.retryReference)) {
    const prev = await findCheckout(input.retryReference);
    const url = prev ? storedModalUrl(prev) : null;
    const p = (prev?.providerPayload ?? {}) as { product?: unknown; orderBump?: unknown; vipBump?: unknown };
    if (
      prev && url && prev.status === "pending" && samePhone(prev.phone, phone) &&
      catalogOf(prev.providerPayload) === CURRENT_CATALOG &&
      p.product === input.product && p.orderBump === input.orderBump && (p.vipBump === true) === vipBump
    ) {
      return { reference: prev.reference, modalUrl: url, reused: true };
    }
  }

  const recent = await findRecentPendingModalCheckout({
    phone,
    product: input.product,
    orderBump: input.orderBump,
    vipBump,
    sinceMs: REUSE_WINDOW_MS
  });
  const recentUrl = recent ? storedModalUrl(recent) : null;
  // O catálogo também é verificado aqui: um pending v1 nunca é reutilizado para um comprador v2.
  if (recent && recentUrl && owns(recent.reference) && catalogOf(recent.providerPayload) === CURRENT_CATALOG) {
    return { reference: recent.reference, modalUrl: recentUrl, reused: true };
  }

  // 2) Nova cobrança. O preço vem sempre do servidor.
  const settings = await getSettings();
  const { amount, description } = computeCharge({ product: input.product, orderBump: input.orderBump, vipBump, settings, catalog: CURRENT_CATALOG });
  const recoveredFrom = input.resumeToken ? await verifyResumeToken(input.resumeToken) : null;
  const reference = makeReference();
  const now = new Date().toISOString();
  // Resposta à caixa de consentimento, guardada com a data e o texto que a pessoa viu.
  const consent: WhatsappConsent | null = input.whatsappConsent === true ? { aceitou: true, em: now, texto: WHATSAPP_CONSENT_TEXT } : null;

  // Checkout gravado ANTES de chamar a PayKB: o webhook nunca chega a um checkout inexistente.
  await insertCheckout({
    reference,
    name: input.name.trim(),
    phone,
    amount,
    entity: "modal",
    paymentReference: reference,
    status: "pending",
    providerPayload: {
      flow: "modal",
      catalog: CURRENT_CATALOG,
      product: input.product,
      orderBump: input.orderBump,
      vipBump,
      ab: input.ab,
      fbp: input.fbp,
      fbc: input.fbc,
      clientIpAddress: meta.ip,
      clientUserAgent: meta.userAgent,
      // Mesma forma que a rota legada: lida por extractMetaMatch para o Purchase do CAPI.
      _mq: { fbp: input.fbp, fbc: input.fbc, clientIpAddress: meta.ip, clientUserAgent: meta.userAgent },
      ...(recoveredFrom ? { recoveredFrom } : {}),
      ...(consent ? { whatsappConsent: consent } : {})
    },
    affiliateToken: input.affiliateToken ?? null,
    createdAt: now,
    updatedAt: now
  });

  const modalUrl = await openModalCharge({ reference, amount, description, phone });
  // Compra a meio: só com consentimento. A Central espera o tempo definido no painel e pára ao receber `comprou`.
  if (consent) {
    runInBackground("CentralEvents", () => notifyPurchaseStarted({ reference, name: input.name, phone, amount }));
  }
  return { reference, modalUrl, reused: false };
}

async function notifyPurchaseStarted(c: { reference: string; name: string; phone: string; amount: number }): Promise<void> {
  const dados: Record<string, string | number> = {
    produto: productNames(CURRENT_CATALOG).main,
    valor: formatPriceKz(c.amount),
    referencia: c.reference
  };
  try {
    dados.link = await resumeLink(c.reference);
  } catch (error) {
    // Sem link a mensagem não serve para retomar: não avisa.
    logError("CentralEvents", `Link de retoma indisponível para ${c.reference}`, error instanceof Error ? error.message : "erro");
    return;
  }
  // O consentimento é uma caixa no formulário: qualquer pessoa pode pôr o número de outra. O id por
  // telefone e por dia faz a Central ignorar os repetidos (deduplica 7 dias), por isso cada número
  // recebe no máximo uma recuperação por dia, por muitas cobranças que se criem com ele.
  const day = new Date().toISOString().slice(0, 10);
  await sendCentralEvent({
    evento: "compra_a_meio",
    telefone: c.phone,
    nome: c.name,
    aceitou: true,
    dados,
    id: `compra_a_meio:${normalizePhone(c.phone)}:${day}`
  });
}

/** Chama a PayKB para um checkout já gravado e guarda o modalUrl. Falha → checkout `failed` e o erro sobe. */
async function openModalCharge(c: { reference: string; amount: number; description: string; phone: string }): Promise<string> {
  const { reference, amount, description, phone } = c;
  let charge: Awaited<ReturnType<typeof createModalCharge>>;
  try {
    charge = await createModalCharge({ amount, reference, description });
  } catch (error) {
    await updateCheckoutStatus(reference, "failed", { reason: "charge_error" }).catch(err =>
      logError("Payment", `Falha ao marcar checkout ${reference} como failed`, err)
    );
    throw error;
  }

  // O URL vai para um <iframe> no nosso domínio: só hosts PayKB conhecidos (ou o simulador fora de produção).
  if (!isAllowedModalUrl(charge.modalUrl)) {
    logError("Payment", `modalUrl recusado para ${reference} (host fora da allowlist)`);
    await updateCheckoutStatus(reference, "failed", { reason: "modal_url_not_allowed" }).catch(err =>
      logError("Payment", `Falha ao marcar checkout ${reference} como failed`, err)
    );
    throw new Error("PayKB devolveu um modalUrl fora da allowlist");
  }

  await updateCheckoutStatus(reference, "pending", { modalUrl: charge.modalUrl, charge: charge.raw });
  await insertFunnelEvent({ event: "pay_click", reference, phone });

  return charge.modalUrl;
}

// Grupo VIP comprado depois, no /acesso. Nenhum valor nem dados pessoais vêm do browser: só a reference
// do checkout principal (a reference já é a chave de acesso a esse checkout).
export const vipAddonBodySchema = z
  .object({
    vipFor: z.string().min(8).max(64),
    ab: z.record(z.string()).optional(),
    fbp: metaIdSchema,
    fbc: metaIdSchema
  })
  .strict();

export type VipAddonBody = z.infer<typeof vipAddonBodySchema>;

export type VipAddonResult =
  | { reference: string; modalUrl: string; reused: boolean }
  /** Não há nada a vender: checkout inexistente, por pagar, de outro catálogo, ou já com o grupo. */
  | { unavailable: "not_found" | "not_eligible" | "already_vip" };

export async function createVipAddonCharge(
  input: VipAddonBody,
  meta: { ip?: string; userAgent?: string }
): Promise<VipAddonResult> {
  const main = await findCheckout(input.vipFor);
  if (!main || main.status !== "paid") return { unavailable: "not_found" };
  const mp = main.providerPayload as { vipBump?: unknown } | null;
  if (mp && typeof mp === "object" && mp.vipBump === true) return { unavailable: "already_vip" };
  if (!canBuyVipAddon(main.providerPayload)) return { unavailable: hasVipAccess(main.providerPayload) ? "already_vip" : "not_eligible" };

  // Reutiliza a cobrança pendente deste grupo (duplo clique, voltar a abrir): nunca duas em paralelo.
  const recent = await findRecentPendingModalCheckout({
    phone: main.phone,
    product: VIP_ADDON_PRODUCT,
    orderBump: false,
    vipBump: false,
    sinceMs: REUSE_WINDOW_MS
  });
  const recentUrl = recent ? storedModalUrl(recent) : null;
  if (recent && recentUrl && vipAddonTarget(recent.providerPayload) === main.reference) {
    return { reference: recent.reference, modalUrl: recentUrl, reused: true };
  }

  const settings = await getSettings();
  const { amount, description } = computeCharge({ product: "vip_addon", orderBump: false, settings, catalog: CURRENT_CATALOG });
  const reference = makeReference();
  const now = new Date().toISOString();

  await insertCheckout({
    reference,
    name: main.name,
    phone: main.phone,
    amount,
    entity: "modal",
    paymentReference: reference,
    status: "pending",
    providerPayload: {
      flow: "modal",
      catalog: CURRENT_CATALOG,
      product: VIP_ADDON_PRODUCT,
      vipFor: main.reference,
      orderBump: false,
      vipBump: false,
      ab: input.ab,
      fbp: input.fbp,
      fbc: input.fbc,
      clientIpAddress: meta.ip,
      clientUserAgent: meta.userAgent,
      _mq: { fbp: input.fbp, fbc: input.fbc, clientIpAddress: meta.ip, clientUserAgent: meta.userAgent }
    },
    affiliateToken: null,
    createdAt: now,
    updatedAt: now
  });

  const modalUrl = await openModalCharge({ reference, amount, description, phone: main.phone });
  return { reference, modalUrl, reused: false };
}
