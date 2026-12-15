import {
  orderConfirmationText,
  sendReferenceReminderWhatsApp,
  sendAbandonedCartWhatsApp
} from "@/lib/whatsapp";
import { channelHealth, sendMessage } from "@/lib/messaging/recovery-channel";
import { safeFirstName } from "@/lib/messaging/names";
import { sendRecoveryMessage, sendOrderConfirmationSms, sendAccessSms } from "@/lib/providers/sms/bulkgate";
import { insertCommunicationLog, getWhatsAppGroupLink, getOptOutStatus, markConfirmationSent } from "@/lib/storage";
import { CURRENT_CATALOG, productNames } from "@/lib/catalog";
import { consumeRateLimit } from "@/lib/rate-limit";
import type { CommunicationChannel, CommunicationTrigger, CommunicationType } from "@/lib/types";

/**
 * Alerta o operador (Pushcut) quando um envio falha — para que falhas
 * silenciosas (ex: sessão WhatsApp caída) sejam notadas na hora.
 * Throttled a 1 alerta / 5 min para não inundar durante uma queda.
 */
function alertFailure(channel: CommunicationChannel, type: CommunicationType, phone: string, reason?: string) {
  const url = process.env.PUSHCUT_URL;
  if (!url) return;
  const { allowed } = consumeRateLimit("comm-fail-alert", 1, 300_000);
  if (!allowed) return;
  void fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "⚠️ Falha de envio (WhatsApp/SMS)",
      text: `${channel.toUpperCase()} "${type}" para ${phone} falhou: ${reason ?? "motivo desconhecido"}. Verifica a ligação da sessão WhatsApp no admin.`
    })
  }).catch(() => {});
}

/**
 * Serviço central de comunicação com o cliente.
 *
 * Envolve os emissores brutos (WhatsApp/SMS) e regista CADA envio na tabela
 * communicationLogs, para que cron, webhooks e ações manuais do admin partilhem
 * o mesmo caminho e deixem um rasto de auditoria por cliente.
 *
 * O logging é fail-safe (ver insertCommunicationLog), por isso uma falha a
 * gravar nunca interrompe o envio nem o fluxo de pagamento.
 */

export type CommunicationContext = {
  reference?: string | null;
  leadId?: number | null;
  trigger?: CommunicationTrigger;
  /** Nome do produto do checkout (segue o catálogo dele). Sem ele, o do catálogo atual. */
  productName?: string;
  /** O checkout inclui o grupo VIP (segundo bump). `false` → a confirmação não leva o link. Omitido = leva. */
  vip?: boolean;
};

const currentProductName = () => productNames(CURRENT_CATALOG).main;

const LABELS: Record<CommunicationType, string> = {
  confirmation: "Confirmação de pagamento",
  reminder_1h: "Lembrete de referência — 1h",
  reminder_6h: "Lembrete de referência — 6h",
  abandoned: "Recuperação de carrinho",
  recovery: "Recuperação (SMS)",
  recovery_10m: "Recuperação — 10 min",
  recovery_2h: "Recuperação — 2 h",
  access_code: "Código de acesso (recuperar)",
  followup: "Follow-up manual (WhatsApp)"
};

async function record(
  phone: string,
  type: CommunicationType,
  ok: boolean,
  ctx: CommunicationContext,
  channel: CommunicationChannel = "whatsapp",
  reason?: string,
  queued = false
) {
  await insertCommunicationLog({
    reference: ctx.reference ?? null,
    leadId: ctx.leadId ?? null,
    phone,
    type,
    channel,
    status: ok ? (queued ? "queued" : "sent") : "failed",
    trigger: ctx.trigger ?? "auto",
    messageText: LABELS[type],
    failureReason: ok ? null : (reason ?? "Envio devolveu falha")
  });
  if (!ok) alertFailure(channel, type, phone, reason);
}

function smsReason(res: { success: boolean; reason?: string }): string | undefined {
  return res.success ? undefined : (res.reason ?? "SMS falhou");
}

/** Sessão do canal com fila (Central ou Baileys) ligada. */
async function baileysSessionUp(): Promise<boolean> {
  try {
    return (await channelHealth()).connected === true;
  } catch {
    return false;
  }
}

/**
 * Confirmação de pagamento — entrega resiliente:
 * 0) nunca escreve para um número bloqueado (SAIR). Um erro a consultar o opt-out NÃO bloqueia:
 *    o cliente pagou e precisa do acesso;
 * 1) tenta WhatsApp pelo canal (Baileys se configurado, senão OpenWA), com o link de acesso;
 * 2) se o WhatsApp falha — ou o Baileys só pôs na fila com a sessão em baixo/desconhecida —
 *    envia SMS com o MESMO link de acesso (?ref=), para que o cliente que pagou consiga
 *    sempre chegar ao download;
 * 3) se entregou (qualquer canal) e temos reference, marca `confirmationSent` no
 *    checkout — idempotência (não reenviar) + visibilidade no admin.
 *
 * Se ambos falham, o checkout fica SEM `confirmationSent` e o cron reenvia mais tarde.
 */
export async function sendOrderConfirmation(
  phone: string,
  name: string,
  ctx: CommunicationContext = {}
): Promise<boolean> {
  if ((await getOptOutStatus(phone)) === "opted_out") {
    console.warn("[Comm] Confirmação não enviada: número bloqueado", { reference: ctx.reference ?? null });
    return false;
  }

  const base = process.env.NEXT_PUBLIC_APP_URL || "https://riquezaoculta.vercel.app";
  const accessUrl = ctx.reference
    ? `${base}/acesso?ref=${encodeURIComponent(ctx.reference)}`
    : `${base}/acesso`;
  const vipLink = ctx.vip === false ? undefined : await getWhatsAppGroupLink().catch(() => undefined);

  // O Baileys ignora uma dedupeKey repetida: o envio automático é idempotente por checkout,
  // mas um reenvio manual do admin (ou sem reference) precisa de uma chave nova.
  const dedupeKey = ctx.reference && ctx.trigger !== "manual"
    ? `${ctx.reference}:confirmation`
    : `${ctx.reference ?? "sem-ref"}:confirmation:${ctx.trigger ?? "auto"}:${Date.now()}`;

  const wa = await sendMessage({ phone, text: orderConfirmationText(name, accessUrl, vipLink || undefined, ctx.productName ?? currentProductName()), dedupeKey });
  await record(phone, "confirmation", wa.ok, ctx, "whatsapp", wa.error, wa.queued);

  // "Aceite na fila" do Baileys não é entrega: com a sessão WhatsApp em baixo (ou estado
  // desconhecido) a mensagem pode ficar presa. Envia também por SMS. (O OpenWA nunca, para não duplicar.)
  const needsSms = !wa.ok || (wa.channel !== "openwa" && !(await baileysSessionUp()));

  let delivered = wa.ok;
  if (needsSms) {
    const sms = await sendOrderConfirmationSms(phone, safeFirstName(name), accessUrl, ctx.productName ?? currentProductName());
    await record(phone, "confirmation", sms.success, ctx, "sms", smsReason(sms));
    delivered = wa.ok || sms.success;
  }

  if (delivered && ctx.reference) {
    await markConfirmationSent(ctx.reference).catch(() => {});
  }
  return delivered;
}

export async function sendReferenceReminder(
  phone: string,
  name: string,
  entity: string,
  reference: string,
  amount: number,
  timeframe: "1h" | "6h",
  ctx: CommunicationContext = {}
): Promise<boolean> {
  const r = await sendReferenceReminderWhatsApp(phone, name, entity, reference, amount, timeframe, ctx.productName ?? currentProductName());
  await record(phone, timeframe === "1h" ? "reminder_1h" : "reminder_6h", r.ok, ctx, "whatsapp", r.reason);
  return r.ok;
}

export async function sendAbandonedCart(
  phone: string,
  name: string,
  ctx: CommunicationContext = {}
): Promise<boolean> {
  const r = await sendAbandonedCartWhatsApp(phone, name, ctx.productName ?? currentProductName());
  await record(phone, "abandoned", r.ok, ctx, "whatsapp", r.reason);
  return r.ok;
}

/** SMS de recuperação (BulkGate) — registado como channel "sms", type "recovery". */
export async function sendRecoverySms(
  phone: string,
  name: string,
  offerUrl: string,
  ctx: CommunicationContext = {}
): Promise<boolean> {
  const res = await sendRecoveryMessage(phone, name, offerUrl, ctx.productName ?? currentProductName());
  await record(phone, "recovery", res.success, ctx, "sms", smsReason(res));
  return res.success;
}

/**
 * Código de 6 dígitos para recuperar o acesso: WhatsApp e, se falhar (ou o Baileys só pôs na
 * fila com a sessão em baixo), SMS. O texto nunca leva o link de acesso.
 */
export async function sendAccessCode(phone: string, code: string, ctx: CommunicationContext = {}): Promise<boolean> {
  if ((await getOptOutStatus(phone)) === "opted_out") return false;
  const text = `Riqueza Oculta: o teu código de acesso é *${code}*. Vale 10 minutos. Não o partilhes com ninguém.`;
  const wa = await sendMessage({ phone, text, dedupeKey: `access-code:${phone}:${Date.now()}` });
  await record(phone, "access_code", wa.ok, ctx, "whatsapp", wa.error, wa.queued);
  const needsSms = !wa.ok || (wa.channel !== "openwa" && !(await baileysSessionUp()));
  if (!needsSms) return true;
  const sms = await sendAccessSms(phone, code);
  await record(phone, "access_code", sms.success, ctx, "sms", smsReason(sms));
  return wa.ok || sms.success;
}
