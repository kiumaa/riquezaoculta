import { z } from "zod";
import { createModalCharge } from "@/lib/providers/payment/paykb";
import { computeCharge } from "@/lib/payment/pricing";
import { verifyResumeToken } from "@/lib/recovery/resume-token";
import { normalizePhone } from "@/lib/phone";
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
    phone: z.string().min(7).max(24),
    product: z.enum(["ebook", "quiz", "ebook_upsell"]).default("ebook"),
    orderBump: z.boolean().default(false),
    affiliateToken: z.string().max(32).optional(),
    ab: z.record(z.string()).optional(),
    fbp: z.string().max(255).optional(),
    fbc: z.string().max(255).optional(),
    retryReference: z.string().max(64).optional(),
    resumeToken: z.string().max(512).optional()
  })
  .strict();

export type ChargeBody = z.infer<typeof chargeBodySchema>;

export type ChargeResult = { reference: string; modalUrl: string; reused: boolean };

const REUSE_WINDOW_MS = 30 * 60_000;

function makeReference() {
  const random = Math.random().toString(36).slice(2, 7).toUpperCase().padEnd(5, "0");
  return `ROV2-${Date.now().toString(36).toUpperCase()}-${random}`;
}

function storedModalUrl(c: CheckoutRecord): string | null {
  const p = c.providerPayload;
  if (!p || typeof p !== "object") return null;
  const rec = p as { flow?: unknown; modalUrl?: unknown };
  return rec.flow === "modal" && typeof rec.modalUrl === "string" && rec.modalUrl ? rec.modalUrl : null;
}

function samePhone(a: string, b: string): boolean {
  const strip = (p: string) => (p.startsWith("244") ? p.slice(3) : p);
  return strip(normalizePhone(a)) === strip(normalizePhone(b));
}

export async function createOrReuseModalCharge(
  input: ChargeBody,
  meta: { ip?: string; userAgent?: string }
): Promise<ChargeResult> {
  const phone = normalizePhone(input.phone);

  // 1) Reutilização: retryReference (mesmo telefone, pending, modal) ou checkout modal recente equivalente.
  if (input.retryReference) {
    const prev = await findCheckout(input.retryReference);
    const url = prev ? storedModalUrl(prev) : null;
    if (prev && url && prev.status === "pending" && samePhone(prev.phone, phone)) {
      return { reference: prev.reference, modalUrl: url, reused: true };
    }
  }

  const recent = await findRecentPendingModalCheckout({
    phone,
    product: input.product,
    orderBump: input.orderBump,
    sinceMs: REUSE_WINDOW_MS
  });
  const recentUrl = recent ? storedModalUrl(recent) : null;
  if (recent && recentUrl) {
    return { reference: recent.reference, modalUrl: recentUrl, reused: true };
  }

  // 2) Nova cobrança. O preço vem sempre do servidor.
  const settings = await getSettings();
  const { amount, description } = computeCharge({ product: input.product, orderBump: input.orderBump, settings });
  const recoveredFrom = input.resumeToken ? await verifyResumeToken(input.resumeToken) : null;
  const reference = makeReference();
  const now = new Date().toISOString();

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
      product: input.product,
      orderBump: input.orderBump,
      ab: input.ab,
      fbp: input.fbp,
      fbc: input.fbc,
      clientIpAddress: meta.ip,
      clientUserAgent: meta.userAgent,
      // Mesma forma que a rota legada: lida por extractMetaMatch para o Purchase do CAPI.
      _mq: { fbp: input.fbp, fbc: input.fbc, clientIpAddress: meta.ip, clientUserAgent: meta.userAgent },
      ...(recoveredFrom ? { recoveredFrom } : {})
    },
    affiliateToken: input.affiliateToken ?? null,
    createdAt: now,
    updatedAt: now
  });

  let charge: Awaited<ReturnType<typeof createModalCharge>>;
  try {
    charge = await createModalCharge({ amount, reference, description });
  } catch (error) {
    await updateCheckoutStatus(reference, "failed", { reason: "charge_error" }).catch(err =>
      logError("Payment", `Falha ao marcar checkout ${reference} como failed`, err)
    );
    throw error;
  }

  await updateCheckoutStatus(reference, "pending", { modalUrl: charge.modalUrl, charge: charge.raw });
  await insertFunnelEvent({ event: "pay_click", reference, phone });

  return { reference, modalUrl: charge.modalUrl, reused: false };
}
