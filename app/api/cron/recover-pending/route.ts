import { catalogOf, hasVipAccess, productNames, vipAddonTarget } from "@/lib/catalog";
import { confirmVipAddon, grantVipForAddon } from "@/lib/payment/vip-addon";
import { NextRequest, NextResponse } from "next/server";
import { getPaidCheckoutsNeedingConfirmation, getPaymentFlowSettings, listCheckoutsSince, updateCheckoutStatus } from "@/lib/storage";
import { getChargeStatus } from "@/lib/providers/payment/kbagency";
import { finalizePaidCheckout, isModalFlow } from "@/lib/payment/finalize";
import { isRecheckableFailedModal, reconcileModalCheckout } from "@/lib/payment/reconcile-modal";
import { runRecovery } from "@/lib/recovery/run";
import { retryFailedCapiPurchases } from "@/lib/payment/capi-purchase";
import { dueRecoveryStep } from "@/lib/recovery/schedule";
import { sendChannelDownAlert, sendHumanCloseAlert } from "@/lib/recovery/alerts";
import { channelHealth } from "@/lib/messaging/recovery-channel";
import { sendOrderConfirmation } from "@/lib/communication-service";
import { env, isProd } from "@/lib/env";
import type { CheckoutRecord } from "@/lib/types";

// A KB Agency (API Ultra) faz whitelist por IP sul-africano. Este cron consulta o
// status na KB, por isso é fixado à região cpt1 (Cape Town).
export const preferredRegion = "cpt1";
export const dynamic = "force-dynamic";
// vercel.json já limita app/api/** a 30 s; explícito aqui porque o orçamento abaixo depende disso.
export const maxDuration = 30;

const MIN = 60_000;
const HOUR = 60 * MIN;

// Orçamento de tempo (maxDuration 30 s; cada chamada KB/PayKB do cron tem timeout de 8 s):
// reconcilia em paralelo no máximo 15 checkouts das últimas 24 h (pendentes + modais `failed`
// que ainda podem ser pagos), com prioridade para os que vão receber recuperação nesta execução
// (ver rankForReconcile).
const RECONCILE_WINDOW_MS = 24 * HOUR;
const RECONCILE_LIMIT = 15;
// Referências do fluxo legado expiram às 24 h (tempo para ir ao ATM); expiram sem consultar a KB.
const REFERENCE_EXPIRY_MS = 24 * HOUR;
const EXPIRY_LOOKBACK_MS = 48 * HOUR;
const PENDING_SCAN_LIMIT = 100;
// Express: a KB pode dar "failed" antes de o cliente confirmar na app.
const EXPRESS_GRACE_MS = 10 * MIN;
// Alerta humano: modal `pending` há ≥ 3 min. O tecto evita alertas de checkouts antigos ao ligar o interruptor.
const HUMAN_ALERT_MIN_AGE_MS = 3 * MIN;
const HUMAN_ALERT_MAX_AGE_MS = HOUR;
// Status PayKB a partir do cron: timeout mais curto do que o das rotas (12 s).
const PAYKB_STATUS_TIMEOUT_MS = 8_000;
// Reenvio de confirmações: não começa envios novos passados ~20 s desde o início (um envio pode
// levar até ~8 s por canal).
const CONFIRMATION_BUDGET_MS = 20_000;
// O finalize envia a confirmação sem esperar; um pagamento mais recente do que isto pode ter
// o envio original ainda em curso — reenviar agora daria mensagem dupla (o OpenWA não deduplica).
const CONFIRMATION_RESEND_MIN_AGE_MS = 5 * MIN;
// Repetição do Purchase à Meta: só começa um envio novo até aos 18 s (cada envio pode levar 8 s).
const CAPI_RETRY_BUDGET_MS = 18_000;

function ageMs(c: CheckoutRecord, now: number): number {
  return now - new Date(c.createdAt).getTime();
}

async function reconcileOne(c: CheckoutRecord, now: number): Promise<string> {
  const reference = c.reference;

  // Modal: um `failed` da PayKB não é final (o cliente pode repetir na mesma cobrança).
  if (isModalFlow(c)) return reconcileModalCheckout(c, { now, timeoutMs: PAYKB_STATUS_TIMEOUT_MS });

  // API Ultra indexa o status pela NOSSA reference, para ambos os métodos.
  const provider = await getChargeStatus(reference);
  if (provider.status === "paid") return `paid:${await finalizePaidCheckout(c, provider.raw)}`;
  if (provider.status === "failed") {
    if (c.entity === "express" && ageMs(c, now) < EXPRESS_GRACE_MS) return "grace";
    await updateCheckoutStatus(reference, "failed", provider.raw);
    return "failed";
  }
  return "pending";
}

function isLegacyReference(c: CheckoutRecord): boolean {
  return !isModalFlow(c) && c.entity !== "express";
}

/**
 * Ordem de reconciliação: 1) devidos para recuperação agora (antes de lhes escrever, confirmar que
 * não pagaram — p.ex. no ATM), 2) referências legadas e modais `failed` (pagos depois de falhar; o
 * browser já não os acompanha), 3) o resto, do mais recente para o mais antigo.
 * O browser já faz polling dos mais recentes, por isso estes ficam por último.
 */
function rankForReconcile(list: CheckoutRecord[], now: number): CheckoutRecord[] {
  const nowDate = new Date(now);
  const rank = (c: CheckoutRecord) =>
    dueRecoveryStep(c, nowDate) ? 0 : isLegacyReference(c) || c.status === "failed" ? 1 : 2;
  return list
    .map((c, i) => ({ c, i, r: rank(c) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map(x => x.c);
}

async function reconcilePending(now: number) {
  const pending = await listCheckoutsSince({
    since: new Date(now - EXPIRY_LOOKBACK_MS),
    statuses: ["pending"],
    limit: PENDING_SCAN_LIMIT
  });

  const expired = pending.filter(c => isLegacyReference(c) && ageMs(c, now) > REFERENCE_EXPIRY_MS);
  await Promise.allSettled(
    expired.map(c =>
      updateCheckoutStatus(c.reference, "failed", { reason: "Reference expired", expiredAfter: ageMs(c, now) })
    )
  );

  // Modais `failed` (sem amount_mismatch) das últimas 24 h: a PayKB pode ter aceite uma nova tentativa.
  const failed = await listCheckoutsSince({
    since: new Date(now - RECONCILE_WINDOW_MS),
    statuses: ["failed"],
    limit: PENDING_SCAN_LIMIT
  });
  const recheckFailed = failed.filter(c => isRecheckableFailedModal(c, now));

  const seen = new Set<string>();
  const candidates = [...pending.filter(c => ageMs(c, now) <= RECONCILE_WINDOW_MS), ...recheckFailed].filter(c =>
    seen.has(c.reference) ? false : (seen.add(c.reference), true)
  );
  const recent = rankForReconcile(candidates, now).slice(0, RECONCILE_LIMIT);
  const settled = await Promise.allSettled(recent.map(c => reconcileOne(c, now)));

  const outcomes: Record<string, number> = {};
  settled.forEach((s, i) => {
    const key = s.status === "fulfilled" ? s.value : "error";
    outcomes[key] = (outcomes[key] ?? 0) + 1;
    if (s.status === "rejected") {
      console.error(`[Cron Recover] Erro a reconciliar ${recent[i].reference}:`, s.reason instanceof Error ? s.reason.message : s.reason);
    }
  });
  return { checked: recent.length, expired: expired.length, outcomes };
}

async function alertHumanCloses(now: number): Promise<number> {
  const { humanCloseEnabled } = await getPaymentFlowSettings();
  if (!humanCloseEnabled) return 0;

  const pending = await listCheckoutsSince({
    since: new Date(now - HUMAN_ALERT_MAX_AGE_MS),
    statuses: ["pending"],
    limit: 50
  });
  const due = pending.filter(c => isModalFlow(c) && ageMs(c, now) >= HUMAN_ALERT_MIN_AGE_MS);
  const settled = await Promise.allSettled(due.map(c => sendHumanCloseAlert(c)));
  return settled.filter(s => s.status === "fulfilled" && s.value).length;
}

async function checkChannel(): Promise<{ connected: boolean | null; alerted: boolean }> {
  const { connected } = await channelHealth();
  const alerted = connected === false ? await sendChannelDownAlert() : false;
  return { connected, alerted };
}

/**
 * Entrega resiliente da confirmação: reenvia a clientes que PAGARAM mas ainda não têm
 * `confirmationSent` (ex.: canal em baixo no momento da transição).
 */
async function resendConfirmations(startedAt: number): Promise<number> {
  let resent = 0;
  const needConfirm = await getPaidCheckoutsNeedingConfirmation(48 * HOUR, 50);
  for (const c of needConfirm) {
    if (Date.now() - startedAt > CONFIRMATION_BUDGET_MS) break;
    // Não há paidAt: updatedAt é a hora da transição para "paid" (markCheckoutPaid).
    if (Date.now() - new Date(c.updatedAt).getTime() < CONFIRMATION_RESEND_MIN_AGE_MS) continue;
    if (vipAddonTarget(c.providerPayload)) {
      // Grupo VIP avulso pago: repete o direito (idempotente) e reenvia o acesso com o link.
      await grantVipForAddon(c).catch(() => false);
      if (await confirmVipAddon(c)) resent++;
      await new Promise(resolve => setTimeout(resolve, 300));
      continue;
    }
    if (await sendOrderConfirmation(c.phone, c.name, {
      reference: c.reference,
      trigger: "auto",
      productName: productNames(catalogOf(c.providerPayload)).main,
      vip: hasVipAccess(c.providerPayload)
    })) resent++;
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  if (needConfirm.length > 0) {
    console.log(`[Cron Recover] Confirmações reenviadas: ${resent}/${needConfirm.length}`);
  }
  return resent;
}

async function step<T>(label: string, fn: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await fn();
  } catch (error) {
    console.error(`[Cron Recover] Erro em ${label}:`, error instanceof Error ? error.message : error);
    return { error: error instanceof Error ? error.message : "erro" };
  }
}

async function handler(req: NextRequest) {
  const startedAt = Date.now();

  // Auth fail-closed. A Vercel Cron envia `Authorization: Bearer ${CRON_SECRET}`; o cron-job.org usa POST
  // com o mesmo header. Sem o secret correcto, recusamos — excepto em dev local sem secret.
  const authHeader = req.headers.get("authorization");
  const cronSecret = env.CRON_SECRET;
  if (!cronSecret) {
    if (isProd) {
      console.error("[Cron Recover] CRON_SECRET em falta — endpoint trancado em produção. Define CRON_SECRET na Vercel.");
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  } else if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Ordem: reconciliar primeiro (quem pagou não recebe recuperação), saúde do canal, recuperar,
  // alertas humanos e confirmações.
  const reconciliation = await step("reconciliação", () => reconcilePending(Date.now()));
  const channel = await step("saúde do canal", () => checkChannel());
  // Fail-closed: só recupera com o canal positivamente ligado (true) ou sem Baileys (null → o
  // runRecovery não envia nada). Desligado ou erro na verificação → não pôr mensagens na fila:
  // sairiam tarde, talvez depois de o cliente pagar.
  const channelDown = !("connected" in channel) || channel.connected === false;
  if (channelDown) console.warn("[Cron Recover] Canal WhatsApp desligado ou estado desconhecido — recuperação saltada nesta execução");
  const recovery = channelDown
    ? { skipped: "channel_down" }
    : await step("recuperação", () => runRecovery(new Date()));
  const humanAlerts = await step("alerta humano", () => alertHumanCloses(Date.now()));
  const confirmationsResent = await step("reenvio de confirmações", () => resendConfirmations(startedAt));
  // Purchase que a Meta não aceitou: repete com o mesmo event_id, sem passar dos ~26 s (cada envio até 8 s).
  const capiRetries = await step("repetição CAPI", () => retryFailedCapiPurchases(startedAt + CAPI_RETRY_BUDGET_MS));

  const duration = Date.now() - startedAt;
  const summary = { reconciliation, recovery, humanAlerts, channel, confirmationsResent, capiRetries };
  console.log(`[Cron Recover] Concluído em ${duration}ms`, JSON.stringify(summary));

  return NextResponse.json({ success: true, duration, ...summary });
}

export const GET = handler;
export const POST = handler;
