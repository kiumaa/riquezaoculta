import { catalogOf, productNames } from "@/lib/catalog";
import { logError } from "@/lib/logger";
import {
  FOLLOWUP_HISTORY_DAYS,
  describeFollowupResult,
  followupBlock,
  followupText,
  hasWhatsappConsent,
  luandaDay,
  type FollowupBlock,
  type FollowupSendState
} from "@/lib/messaging/followup";
import { centralConfig, sendMessage } from "@/lib/messaging/recovery-channel";
import { normalizePhone } from "@/lib/phone";
import { resumeLink } from "@/lib/recovery/resume-token";
import {
  getCommunicationLogs,
  getOptOutStatus,
  hasPaidCheckoutSince,
  insertCommunicationLog,
  listCheckoutsSince,
  listCommunicationLogsSince,
  listOptOuts
} from "@/lib/storage";
import type { CheckoutRecord, CommunicationLog } from "@/lib/types";

const DAY_MS = 24 * 60 * 60 * 1000;
const FALLBACK_LINK = "https://riquezaoculta.vercel.app/checkout/pagamento?product=ebook";

/** Os dados de uma compra que o admin precisa de ver (sem o payload do fornecedor). */
export type FollowupCheckout = {
  reference: string;
  name: string;
  phone: string;
  amount: number;
  status: CheckoutRecord["status"];
  createdAt: string;
  productName: string;
};

export type FollowupPreview = {
  checkout: FollowupCheckout;
  consent: boolean;
  text: string;
  block: FollowupBlock | null;
  lastFollowupAt: string | null;
};

export type FollowupQueueRow = FollowupCheckout & {
  consent: boolean;
  block: FollowupBlock | null;
  lastFollowupAt: string | null;
};

function summary(c: CheckoutRecord): FollowupCheckout {
  return {
    reference: c.reference,
    name: c.name,
    phone: c.phone,
    amount: c.amount,
    status: c.status,
    createdAt: c.createdAt,
    productName: productNames(catalogOf(c.providerPayload)).main
  };
}

/** Só contam os que saíram ou ficaram na fila da Central: um envio falhado pode repetir-se. */
function isDelivered(l: CommunicationLog): boolean {
  return l.type === "followup" && l.status !== "failed";
}

async function previousFollowups(phone: string, now: Date): Promise<Date[]> {
  const since = now.getTime() - FOLLOWUP_HISTORY_DAYS * DAY_MS;
  const logs = await getCommunicationLogs({ phone: normalizePhone(phone), limit: 100 });
  return logs
    .filter(isDelivered)
    .map(l => new Date(l.createdAt))
    .filter(d => d.getTime() >= since);
}

async function evaluate(c: CheckoutRecord, now: Date): Promise<{ consent: boolean; block: FollowupBlock | null; previous: Date[] }> {
  const [paid, optOut, previous] = await Promise.all([
    hasPaidCheckoutSince(c.phone, new Date(c.createdAt)),
    getOptOutStatus(c.phone),
    previousFollowups(c.phone, now)
  ]);
  const consent = hasWhatsappConsent(c.providerPayload);
  const block = followupBlock({ status: c.status, createdAt: new Date(c.createdAt), paid, optOut, consent, previous, now });
  return { consent, block, previous };
}

async function linkFor(reference: string): Promise<string> {
  try {
    return await resumeLink(reference);
  } catch (error) {
    logError("Followup", `Link de retoma indisponível para ${reference}`, error instanceof Error ? error.message : "erro");
    return FALLBACK_LINK;
  }
}

function latest(dates: Date[]): string | null {
  if (dates.length === 0) return null;
  return new Date(Math.max(...dates.map(d => d.getTime()))).toISOString();
}

export async function previewFollowup(c: CheckoutRecord, now = new Date()): Promise<FollowupPreview> {
  const [{ consent, block, previous }, link] = await Promise.all([evaluate(c, now), linkFor(c.reference)]);
  const s = summary(c);
  return { checkout: s, consent, block, text: followupText(c.name, s.productName, link), lastFollowupAt: latest(previous) };
}

export type FollowupSendResult =
  | { sent: true; state: FollowupSendState; message: string }
  | { sent: false; state: FollowupSendState | "bloqueado"; message: string };

/** Volta a verificar as regras (o admin pode ter a página aberta há horas) e envia pela Central. */
export async function sendFollowup(c: CheckoutRecord, text: string, now = new Date()): Promise<FollowupSendResult> {
  const { block } = await evaluate(c, now);
  if (block) return { sent: false, state: "bloqueado", message: block.message };
  if (!centralConfig()) {
    return { sent: false, state: "erro", message: "A Central de WhatsApp não está configurada neste ambiente." };
  }

  // O id na Central impede o mesmo envio duas vezes (dois cliques, duas abas).
  const r = await sendMessage({ phone: c.phone, text, dedupeKey: `followup:${c.reference}:${luandaDay(now)}` });
  const d = describeFollowupResult(r);
  const delivered = d.state === "na_fila" || d.state === "sem_quota";
  await insertCommunicationLog({
    reference: c.reference,
    phone: c.phone,
    type: "followup",
    channel: "whatsapp",
    status: delivered ? "queued" : "failed",
    trigger: "manual",
    messageText: "Follow-up manual (WhatsApp)",
    failureReason: d.state === "na_fila" ? null : (r.error ?? d.message).slice(0, 200)
  });
  return delivered ? { sent: true, state: d.state, message: d.message } : { sent: false, state: d.state, message: d.message };
}

/**
 * Quem tentou pagar nas últimas `hours` horas e não pagou: a compra mais recente de cada número,
 * da mais nova para a mais antiga. As regras de envio vêm calculadas, para o admin ver logo quem pode receber.
 */
export async function listFollowupQueue(now = new Date(), hours = 48): Promise<FollowupQueueRow[]> {
  const since = new Date(now.getTime() - hours * 60 * 60 * 1000);
  const [open, paid, optOuts, logs] = await Promise.all([
    listCheckoutsSince({ since, statuses: ["pending", "failed"], limit: 300 }),
    // Uma compra paga pode ter sido criada antes da janela; 7 dias chega para quem voltou a tentar.
    listCheckoutsSince({ since: new Date(now.getTime() - 7 * DAY_MS), statuses: ["paid"], limit: 500 }),
    listOptOuts(),
    listCommunicationLogsSince({ since: new Date(now.getTime() - FOLLOWUP_HISTORY_DAYS * DAY_MS), type: "followup" })
  ]);

  const blocked = new Set(optOuts.map(o => normalizePhone(o.phone)));
  const seen = new Set<string>();
  const rows: FollowupQueueRow[] = [];

  for (const c of open) {
    const phone = normalizePhone(c.phone);
    if (seen.has(phone)) continue;
    seen.add(phone);

    const createdAt = new Date(c.createdAt);
    const hasPaid = paid.some(p => normalizePhone(p.phone) === phone && new Date(p.updatedAt).getTime() >= createdAt.getTime());
    if (hasPaid) continue;

    const previous = logs.filter(l => isDelivered(l) && normalizePhone(l.phone) === phone).map(l => new Date(l.createdAt));
    const consent = hasWhatsappConsent(c.providerPayload);
    const block = followupBlock({
      status: c.status,
      createdAt,
      paid: false,
      optOut: blocked.has(phone) ? "opted_out" : "not_opted_out",
      consent,
      previous,
      now
    });
    rows.push({ ...summary(c), consent, block, lastFollowupAt: latest(previous) });
  }
  return rows;
}
