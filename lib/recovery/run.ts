import { env } from "@/lib/env";
import { logError } from "@/lib/logger";
import { isBaileysConfigured, sendMessage } from "@/lib/messaging/recovery-channel";
import { normalizePhone } from "@/lib/phone";
import { recoveryText } from "@/lib/recovery/messages";
import { signResumeToken } from "@/lib/recovery/resume-token";
import { pickRecoveryStep, type RecoveryStep } from "@/lib/recovery/schedule";
import {
  countRecoveryMessagesSince,
  findCheckout,
  hasPaidCheckoutSince,
  insertCommunicationLog,
  insertFunnelEvent,
  isPhoneOptedOut,
  listCheckoutsSince,
  updateCheckoutStatus
} from "@/lib/storage";
import type { CheckoutRecord } from "@/lib/types";

/**
 * Recuperação por WhatsApp aos 10 min e às 2 h. Na dúvida, não envia:
 * todos os guards de storage são fail-closed e o checkout é relido mesmo antes do envio.
 */

export const MAX_RECOVERY_PER_RUN = 10;
const CANDIDATE_WINDOW_MS = 24 * 3_600_000;
const CANDIDATE_LIMIT = 500;
const WEEKLY_WINDOW_MS = 7 * 24 * 3_600_000;
const MAX_PER_PHONE_PER_WEEK = 2;

const STEP_META: Record<RecoveryStep, {
  type: "recovery_10m" | "recovery_2h";
  event: "recovery_sent_m10" | "recovery_sent_h2";
  label: string;
}> = {
  m10: { type: "recovery_10m", event: "recovery_sent_m10", label: "Recuperação — 10 min" },
  h2: { type: "recovery_2h", event: "recovery_sent_h2", label: "Recuperação — 2 h" }
};

type RecoveryMarks = { m10?: unknown; h2?: unknown };
type Due = { checkout: CheckoutRecord; step: RecoveryStep };

function recoveryMarks(c: CheckoutRecord): RecoveryMarks {
  const p = c.providerPayload;
  const r = p && typeof p === "object" ? (p as { recovery?: unknown }).recovery : undefined;
  return r && typeof r === "object" ? (r as RecoveryMarks) : {};
}

/** undefined = não enviado; null = marca presente mas ilegível (estado duvidoso → não enviar). */
function parseMark(v: unknown): Date | undefined | null {
  if (v === undefined || v === null) return undefined;
  const d = typeof v === "string" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

function isAmountMismatch(c: CheckoutRecord): boolean {
  const p = c.providerPayload;
  return !!p && typeof p === "object" && (p as { reason?: unknown }).reason === "amount_mismatch";
}

/** Hash estável da referência: o mesmo cliente recebe a mesma família de variantes. */
function variantFor(reference: string): number {
  let sum = 0;
  for (let i = 0; i < reference.length; i++) sum += reference.charCodeAt(i);
  return sum % 2;
}

function appUrl(): string {
  return (env.NEXT_PUBLIC_APP_URL || "https://www.riquezaoculta.click").replace(/\/+$/, "");
}

/** O mais recente por telefone normalizado; ignora `paid`. */
function newestPerPhone(list: CheckoutRecord[]): CheckoutRecord[] {
  const sorted = [...list].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const seen = new Set<string>();
  const out: CheckoutRecord[] = [];
  for (const c of sorted) {
    if (c.status === "paid") continue;
    const phone = normalizePhone(c.phone);
    if (seen.has(phone)) continue;
    seen.add(phone);
    out.push(c);
  }
  return out;
}

/** Verificações por esta ordem: passo → opt-out → pago noutro checkout → limite semanal. Devolve o motivo de exclusão. */
async function eligibility(c: CheckoutRecord, now: Date): Promise<{ step: RecoveryStep } | { skip: string }> {
  if (isAmountMismatch(c)) return { skip: "amount_mismatch" };

  const marks = recoveryMarks(c);
  const sentM10At = parseMark(marks.m10);
  const sentH2At = parseMark(marks.h2);
  if (sentM10At === null || sentH2At === null) return { skip: "invalid_marks" };

  const createdAt = new Date(c.createdAt);
  if (Number.isNaN(createdAt.getTime())) return { skip: "invalid_created_at" };

  const step = pickRecoveryStep({ createdAt, now, sentM10At, sentH2At });
  if (!step) return { skip: "not_due" };
  if (await isPhoneOptedOut(c.phone)) return { skip: "opted_out" };
  if (await hasPaidCheckoutSince(c.phone, createdAt)) return { skip: "paid_other" };
  if ((await countRecoveryMessagesSince(c.phone, new Date(now.getTime() - WEEKLY_WINDOW_MS))) >= MAX_PER_PHONE_PER_WEEK) {
    return { skip: "weekly_cap" };
  }
  return { step };
}

/** Relê o checkout, envia e regista. Devolve true se a mensagem foi aceite pelo canal; ou o motivo de não envio. */
async function sendOne({ checkout, step }: Due, now: Date): Promise<true | string> {
  const reference = checkout.reference;
  const meta = STEP_META[step];

  // Releitura: o cliente pode ter pago (ou outra execução enviado) desde a listagem.
  const current = await findCheckout(reference);
  if (!current || current.status === "paid") return "paid_on_reread";
  if (recoveryMarks(current)[step] !== undefined) return "already_sent";

  let link: string;
  try {
    link = `${appUrl()}/checkout/retomar/${await signResumeToken(reference)}`;
  } catch (error) {
    logError("Recovery", `Token de retoma indisponível para ${reference}:${step}`, error instanceof Error ? error.message : "erro");
    return "token_error";
  }

  const text = recoveryText(step, current.name, link, variantFor(reference));
  const result = await sendMessage({ phone: current.phone, text, dedupeKey: `${reference}:${step}` });

  await insertCommunicationLog({
    reference,
    phone: current.phone,
    type: meta.type,
    channel: "whatsapp",
    status: result.ok ? (result.queued ? "queued" : "sent") : "failed",
    trigger: "auto",
    messageText: meta.label,
    failureReason: result.ok ? null : (result.error ?? "Envio devolveu falha")
  });

  if (!result.ok) {
    logError("Recovery", `Envio falhou ${reference}:${step} (${result.channel})`, result.error);
    return "send_failed";
  }

  // providerPayload faz merge RASO: reescrever `recovery` inteiro a partir do estado actual,
  // senão marcar h2 apagava m10.
  const fresh = (await findCheckout(reference)) ?? current;
  if (fresh.status !== "paid") {
    const marked = await updateCheckoutStatus(reference, fresh.status, {
      recovery: { ...recoveryMarks(fresh), [step]: now.toISOString() }
    });
    // O limite semanal (contado pelos logs) trava repetições; o Baileys ignora a dedupeKey repetida.
    if (!marked) logError("Recovery", `Envio feito mas marca não gravada ${reference}:${step}`);
  }
  await insertFunnelEvent({ event: meta.event, reference, phone: current.phone, meta: { channel: result.channel } });
  return true;
}

export async function runRecovery(now: Date): Promise<{ queued: number; skipped: Record<string, number> }> {
  const skipped: Record<string, number> = {};
  const skip = (reason: string) => {
    skipped[reason] = (skipped[reason] ?? 0) + 1;
  };

  const listed = await listCheckoutsSince({
    since: new Date(now.getTime() - CANDIDATE_WINDOW_MS),
    statuses: ["pending", "failed"],
    limit: CANDIDATE_LIMIT
  });
  const candidates = newestPerPhone(listed);

  // Spec §7: sem Baileys a recuperação fica pronta mas SEM envios. O OpenWA (número principal,
  // sem fila nem ritmo) nunca envia recuperação — risco de banimento.
  if (!isBaileysConfigured()) {
    if (candidates.length > 0) skipped.no_channel = candidates.length;
    return { queued: 0, skipped };
  }

  const checks = await Promise.all(
    candidates.map(async checkout => {
      try {
        return { checkout, result: await eligibility(checkout, now) };
      } catch (error) {
        logError("Recovery", `Erro a avaliar ${checkout.reference}`, error instanceof Error ? error.message : "erro");
        return { checkout, result: { skip: "check_error" } as const };
      }
    })
  );

  const due: Due[] = [];
  for (const { checkout, result } of checks) {
    if ("skip" in result) {
      if (result.skip !== "not_due") skip(result.skip);
    } else if (due.length < MAX_RECOVERY_PER_RUN) {
      due.push({ checkout, step: result.step });
    } else {
      skip("run_limit");
    }
  }

  const settled = await Promise.allSettled(due.map(d => sendOne(d, now)));
  let queued = 0;
  settled.forEach((s, i) => {
    if (s.status === "fulfilled") {
      if (s.value === true) queued++;
      else skip(s.value);
    } else {
      logError("Recovery", `Erro inesperado em ${due[i].checkout.reference}:${due[i].step}`, s.reason instanceof Error ? s.reason.message : "erro");
      skip("error");
    }
  });

  return { queued, skipped };
}
