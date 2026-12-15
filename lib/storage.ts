import fs from "fs/promises";
import path from "path";
import { affiliates, checkouts, communicationLogs, funnelContent, funnelEvents, leads, memberContent, messagingOptouts, payoutRequests, quizSubmissions, settings } from "@/db/schema";
import type { AffiliateInsert, FunnelContentInsert, MemberContentInsert, PayoutRequestInsert, QuizSubmissionInsert } from "@/db/schema";
import { db } from "@/lib/db";
import { logError } from "@/lib/logger";
import { env, isProd } from "@/lib/env";
import { modalAvailable } from "@/lib/payment/flow";
import { normalizePhone } from "@/lib/phone";
import { CURRENT_CATALOG, catalogOf } from "@/lib/catalog";
import type { AffiliateRecord, AffiliateStatus, CheckoutRecord, CheckoutStatus, CommunicationLog, FunnelContentRecord, FunnelEventName, FunnelEventRecord, LeadPayload, LeadStatus, MemberContentRecord, OptOutRecord, PayoutRequestRecord, PayoutStatus, QuizSubmissionRecord } from "@/lib/types";
import { and, asc, desc, eq, gt, gte, inArray, ne, sql } from "drizzle-orm";

const fallbackPath = path.join(process.cwd(), "data", "runtime.json");

type Settings = {
  priceOriginal: number;
  pricePromo: number;
  priceQuiz: number;
  priceOrderBump: number;
  /** Segundo bump: acesso ao grupo VIP do WhatsApp. */
  priceVipBump: number;
};

const SETTINGS_DEFAULTS: Settings = { priceOriginal: 4500, pricePromo: 2499, priceQuiz: 1000, priceOrderBump: 999, priceVipBump: 999 };

// Sem cache em memória: cada instância lia o seu valor durante 60 s e uma alteração no admin
// demorava a chegar ao funil. A leitura é uma query pequena; as páginas ISR são renovadas
// por revalidatePath quando o admin grava (lib/revalidate-funnel.ts).

type RuntimeData = {
  leads: LeadPayload[];
  checkouts: CheckoutRecord[];
  settings?: Settings;
  communicationLogs?: CommunicationLog[];
  optOuts?: OptOutRecord[];
  funnelEvents?: FunnelEventRecord[];
};

async function ensureFallbackFile() {
  try {
    await fs.access(fallbackPath);
  } catch {
    const empty: RuntimeData = { leads: [], checkouts: [] };
    await fs.mkdir(path.dirname(fallbackPath), { recursive: true });
    await fs.writeFile(fallbackPath, JSON.stringify(empty, null, 2), "utf8");
  }
}

async function readFallback(): Promise<RuntimeData> {
  await ensureFallbackFile();
  const raw = await fs.readFile(fallbackPath, "utf8");
  return JSON.parse(raw) as RuntimeData;
}

// Escrita atómica (ficheiro temporário + rename): leituras concorrentes nunca vêem um JSON a meio.
async function writeFallback(data: RuntimeData) {
  const tmp = `${fallbackPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
  await fs.rename(tmp, fallbackPath);
}

export async function insertLead(payload: LeadPayload) {
  if (db) {
    await db.insert(leads).values(payload);
    return;
  }

  const data = await readFallback();
  data.leads.push(payload);
  await writeFallback(data);
}

export async function insertCheckout(record: CheckoutRecord) {
  if (db) {
    const base = {
      reference: record.reference,
      name: record.name,
      phone: record.phone,
      entity: record.entity,
      paymentReference: record.paymentReference,
      amount: record.amount,
      status: record.status,
      providerPayload: record.providerPayload,
      updatedAt: new Date(record.updatedAt)
    };
    try {
      await db.insert(checkouts).values({ ...base, affiliateToken: record.affiliateToken ?? null });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("affiliate_token") || msg.includes("column")) {
        // Column not yet migrated — insert without it so checkouts are never lost
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await db.insert(checkouts).values(base as any);
      } else {
        throw err;
      }
    }
    return;
  }

  const data = await readFallback();
  data.checkouts.unshift(record);
  await writeFallback(data);
}

export async function findCheckout(reference: string): Promise<CheckoutRecord | null> {
  if (db) {
    const rows = await db
      .select()
      .from(checkouts)
      .where(eq(checkouts.reference, reference))
      .orderBy(desc(checkouts.createdAt))
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    return {
      reference: row.reference,
      name: row.name,
      phone: row.phone,
      entity: row.entity,
      paymentReference: row.paymentReference,
      amount: row.amount,
      status: row.status,
      providerPayload: row.providerPayload,
      affiliateToken: row.affiliateToken ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString()
    };
  }

  const data = await readFallback();
  return data.checkouts.find(item => item.reference === reference) ?? null;
}

/** Chaves que dão direito a entregáveis: são NOSSAS (gravadas no insert) e nunca vêm do provider. */
const ENTITLEMENT_KEYS = ["catalog", "product", "orderBump", "vipBump"] as const;

/**
 * Junta o payload do provider (webhook/consulta) ao que já temos gravado.
 * `catalog`, `product` e `orderBump` mantêm sempre o valor gravado por nós: são reaplicados
 * depois da junção e, se não existiam, o provider não os pode acrescentar.
 */
export function mergeProviderPayload(oldPayload: unknown, payload: unknown): unknown {
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  if (!isObj(payload)) {
    if ((payload === undefined || payload === null) && isObj(oldPayload)) return oldPayload;
    return payload;
  }
  const ours = isObj(oldPayload) ? oldPayload : {};
  const merged: Record<string, unknown> = { ...ours, ...payload };
  for (const key of ENTITLEMENT_KEYS) {
    if (key in ours) merged[key] = ours[key];
    else delete merged[key];
  }
  return merged;
}

/**
 * Atualiza o estado de um checkout.
 * - Devolve `true` se gravou, `false` se recusado/falhou.
 * - NUNCA faz downgrade de um checkout já "paid" (protege contra races onde um
 *   snapshot antigo — ex.: do cron — reescreve um pagamento já confirmado).
 * Para a transição -> "paid" usa `markCheckoutPaid` (atómica e idempotente).
 */
export async function updateCheckoutStatus(reference: string, status: CheckoutStatus, payload?: unknown): Promise<boolean> {
  const current = await findCheckout(reference);
  if (!current) return false;

  // Anti-downgrade: um pagamento confirmado é terminal.
  if (current.status === "paid" && status !== "paid") {
    console.warn("[Storage] Recusado downgrade de checkout pago", { reference, attempted: status });
    return false;
  }

  const mergedPayload = mergeProviderPayload(current.providerPayload, payload);

  if (db) {
    try {
      await db
        .update(checkouts)
        .set({ status, providerPayload: mergedPayload, updatedAt: new Date() })
        .where(and(eq(checkouts.reference, reference), ne(checkouts.status, "paid")));
      return true;
    } catch (error) {
      logError("Storage", "Failed to update checkout status", error);
      return false;
    }
  }

  const data = await readFallback();
  data.checkouts = data.checkouts.map(item => {
    if (item.reference !== reference) return item;
    if (item.status === "paid" && status !== "paid") return item;
    return {
      ...item,
      status,
      providerPayload: mergedPayload ?? item.providerPayload,
      updatedAt: new Date().toISOString()
    };
  });
  await writeFallback(data);
  return true;
}

/**
 * Transição atómica e idempotente para "paid".
 * Devolve `true` APENAS para o caller que realizou a transição (de não-pago para pago).
 * Chamadas concorrentes ou repetidas devolvem `false`. Os callers devem disparar os
 * side-effects (afiliado, CAPI, confirmação) somente quando o retorno for `true`.
 */
export async function markCheckoutPaid(reference: string, payload?: unknown): Promise<boolean> {
  const current = await findCheckout(reference);
  if (!current) return false;
  if (current.status === "paid") return false; // já pago — idempotente

  const mergedPayload = mergeProviderPayload(current.providerPayload, payload);

  if (db) {
    // UPDATE condicional: só transita linhas que ainda NÃO estão "paid". Em concorrência,
    // o row-lock do Postgres garante que apenas a 1ª chamada encontra status != 'paid'.
    const rows = await db
      .update(checkouts)
      .set({ status: "paid", providerPayload: mergedPayload, updatedAt: new Date() })
      .where(and(eq(checkouts.reference, reference), ne(checkouts.status, "paid")))
      .returning({ id: checkouts.id });
    return rows.length > 0;
  }

  const data = await readFallback();
  let transitioned = false;
  data.checkouts = data.checkouts.map(item => {
    if (item.reference !== reference || item.status === "paid") return item;
    transitioned = true;
    return { ...item, status: "paid", providerPayload: mergedPayload ?? item.providerPayload, updatedAt: new Date().toISOString() };
  });
  if (transitioned) await writeFallback(data);
  return transitioned;
}

/**
 * Marca um checkout pago como tendo recebido a confirmação ao cliente
 * (`confirmationSent: true` no payload, sem tocar no status). Idempotência da
 * confirmação + visibilidade no admin. Não usa updateCheckoutStatus porque essa
 * recusa escrever em linhas já "paid".
 */
export async function markConfirmationSent(reference: string): Promise<void> {
  const current = await findCheckout(reference);
  if (!current) return;
  const merged = mergeProviderPayload(current.providerPayload, { confirmationSent: true });

  if (db) {
    try {
      // Escrita atómica de uma só chave: corre em paralelo com markCapiPurchase.
      await db
        .update(checkouts)
        .set({ providerPayload: sql`coalesce(${checkouts.providerPayload}, '{}'::jsonb) || '{"confirmationSent":true}'::jsonb`, updatedAt: new Date() })
        .where(eq(checkouts.reference, reference));
    } catch (error) {
      logError("Storage", "Failed to mark confirmationSent", error);
    }
    return;
  }

  const data = await readFallback();
  data.checkouts = data.checkouts.map(item =>
    item.reference === reference
      ? { ...item, providerPayload: merged, updatedAt: new Date().toISOString() }
      : item
  );
  await writeFallback(data);
}

/** Estado do Purchase enviado à Meta (CAPI), em `providerPayload._capi`. */
export type CapiPurchaseMark = {
  purchase: "sent" | "failed";
  /** Hora real do pagamento: as repetições enviam esta hora, não a da repetição. */
  paidAt: string;
  attempts: number;
  lastAt: string;
};

/**
 * Grava `_capi` num checkout PAGO. Escrita atómica de uma só chave (jsonb `||`): corre em paralelo com
 * `markConfirmationSent` no fim do pagamento, e um ler-juntar-escrever apagaria a chave do outro.
 */
export async function markCapiPurchase(reference: string, mark: CapiPurchaseMark): Promise<void> {
  if (db) {
    try {
      await db
        .update(checkouts)
        .set({
          providerPayload: sql`coalesce(${checkouts.providerPayload}, '{}'::jsonb) || jsonb_build_object('_capi', ${JSON.stringify(mark)}::jsonb)`,
          updatedAt: new Date()
        })
        .where(and(eq(checkouts.reference, reference), eq(checkouts.status, "paid")));
    } catch (error) {
      logError("Storage", "Failed to mark CAPI purchase", error);
    }
    return;
  }

  const data = await readFallback();
  data.checkouts = data.checkouts.map(item => {
    if (item.reference !== reference || item.status !== "paid") return item;
    const base = item.providerPayload && typeof item.providerPayload === "object" ? (item.providerPayload as Record<string, unknown>) : {};
    return { ...item, providerPayload: { ...base, _capi: mark }, updatedAt: new Date().toISOString() };
  });
  await writeFallback(data);
}

/** Checkouts pagos cujo Purchase à Meta falhou e que ainda podem ser repetidos (a Meta aceita até 7 dias). */
export async function listCapiPurchaseRetries(sinceMs: number, maxAttempts: number, limit: number): Promise<CheckoutRecord[]> {
  if (!db) return [];
  const cutoff = new Date(Date.now() - sinceMs);
  try {
    const rows = await db
      .select()
      .from(checkouts)
      .where(and(
        eq(checkouts.status, "paid"),
        gt(checkouts.createdAt, cutoff),
        sql`(${checkouts.providerPayload} -> '_capi' ->> 'purchase') = 'failed'`,
        sql`coalesce((${checkouts.providerPayload} -> '_capi' ->> 'attempts')::int, 0) < ${maxAttempts}`
      ))
      .orderBy(desc(checkouts.createdAt))
      .limit(limit);

    return rows.map(row => ({
      reference: row.reference,
      name: row.name,
      phone: row.phone,
      entity: row.entity,
      paymentReference: row.paymentReference,
      amount: row.amount,
      status: row.status,
      providerPayload: row.providerPayload,
      affiliateToken: row.affiliateToken ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString()
    }));
  } catch (error) {
    logError("Storage", "Failed to query CAPI retries", error);
    return [];
  }
}

/**
 * Dá o grupo VIP a um checkout JÁ PAGO (cobrança avulsa do grupo paga depois). `vipBump` é uma chave de
 * direito que `mergeProviderPayload` protege, por isso a escrita é directa e só aqui, só para `paid`.
 * Idempotente. Devolve true se o checkout fica com `vipBump:true`.
 */
export async function grantVipAccess(reference: string): Promise<boolean> {
  const current = await findCheckout(reference);
  if (!current || current.status !== "paid") return false;
  const base = current.providerPayload && typeof current.providerPayload === "object" ? (current.providerPayload as Record<string, unknown>) : {};
  if (base.vipBump === true) return true;
  const next = { ...base, vipBump: true, vipGrantedAt: new Date().toISOString() };

  if (db) {
    try {
      await db
        .update(checkouts)
        .set({ providerPayload: next, updatedAt: new Date() })
        .where(and(eq(checkouts.reference, reference), eq(checkouts.status, "paid")));
      return true;
    } catch (error) {
      logError("Storage", "Failed to grant VIP access", error);
      return false;
    }
  }

  const data = await readFallback();
  data.checkouts = data.checkouts.map(item =>
    item.reference === reference ? { ...item, providerPayload: next, updatedAt: new Date().toISOString() } : item
  );
  await writeFallback(data);
  return true;
}

/**
 * Checkouts PAGOS nas últimas `sinceMs` que ainda não têm `confirmationSent` —
 * clientes que pagaram mas podem não ter recebido a confirmação. Usado pelo cron
 * para reenviar (entrega resiliente) e pelo admin para visibilidade.
 */
export async function getPaidCheckoutsNeedingConfirmation(sinceMs: number, limit = 50): Promise<CheckoutRecord[]> {
  if (!db) return [];
  const cutoff = new Date(Date.now() - sinceMs);
  try {
    const rows = await db
      .select()
      .from(checkouts)
      .where(and(
        eq(checkouts.status, "paid"),
        gt(checkouts.createdAt, cutoff),
        sql`(${checkouts.providerPayload} ->> 'confirmationSent') IS DISTINCT FROM 'true'`
      ))
      .orderBy(desc(checkouts.createdAt))
      .limit(limit);

    return rows.map(row => ({
      reference: row.reference,
      name: row.name,
      phone: row.phone,
      entity: row.entity,
      paymentReference: row.paymentReference,
      amount: row.amount,
      status: row.status,
      providerPayload: row.providerPayload,
      affiliateToken: row.affiliateToken ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString()
    }));
  } catch (error) {
    logError("Storage", "Failed to query checkouts needing confirmation", error);
    return [];
  }
}

/**
 * Última compra paga deste número (recuperar acesso). Aceita o número com e sem o 244,
 * porque checkouts antigos podem ter ficado gravados sem indicativo.
 */
export async function findLatestPaidCheckoutByPhone(phone: string): Promise<CheckoutRecord | null> {
  const normalized = normalizePhone(phone);
  const variants = Array.from(new Set([normalized, normalized.replace(/^244/, "")])).filter(Boolean);
  if (!db) {
    const data = await readFallback();
    const found = data.checkouts
      .filter(c => c.status === "paid" && variants.includes(normalizePhone(c.phone)))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return found[0] ?? null;
  }
  try {
    const rows = await db
      .select()
      .from(checkouts)
      .where(and(eq(checkouts.status, "paid"), inArray(checkouts.phone, variants)))
      .orderBy(desc(checkouts.createdAt))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      reference: row.reference,
      name: row.name,
      phone: row.phone,
      entity: row.entity,
      paymentReference: row.paymentReference,
      amount: row.amount,
      status: row.status,
      providerPayload: row.providerPayload,
      affiliateToken: row.affiliateToken ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString()
    };
  } catch (error) {
    logError("Storage", "Failed to find paid checkout by phone", error);
    return null;
  }
}

export type PaginatedResult<T> = {
  data: T[];
  total: number;
  page: number;
  totalPages: number;
};

export async function getLeads(page = 1, limit = 20): Promise<PaginatedResult<LeadPayload & { id: number; createdAt: string }>> {
  const offset = (page - 1) * limit;

  if (db) {
    const [rows, [{ count }]] = await Promise.all([
      db.select().from(leads).orderBy(desc(leads.createdAt)).limit(limit).offset(offset),
      db.select({ count: sql<number>`count(*)::int` }).from(leads)
    ]);
    return {
      data: rows.map(r => ({
        name: r.name,
        phone: r.phone,
        email: r.email,
        province: r.province,
        source: r.source,
        quizProfile: r.quizProfile,
        status: r.status,
        notes: r.notes,
        journey: r.journey as LeadPayload["journey"],
        id: r.id,
        createdAt: r.createdAt.toISOString()
      })),
      total: count,
      page,
      totalPages: Math.ceil(count / limit)
    };
  }

  const raw = await readFallback();
  const all = [...raw.leads].reverse();
  const slice = all.slice(offset, offset + limit);
  return {
    data: slice.map((l, i) => ({ ...l, id: i, createdAt: (l as unknown as { createdAt: string }).createdAt ?? new Date().toISOString() })),
    total: all.length,
    page,
    totalPages: Math.ceil(all.length / limit)
  };
}

export async function getCheckouts(page = 1, limit = 20): Promise<PaginatedResult<CheckoutRecord>> {
  const offset = (page - 1) * limit;

  if (db) {
    const [rows, [{ count }]] = await Promise.all([
      db.select().from(checkouts).orderBy(desc(checkouts.createdAt)).limit(limit).offset(offset),
      db.select({ count: sql<number>`count(*)::int` }).from(checkouts)
    ]);
    return {
      data: rows.map(r => ({
        reference: r.reference,
        name: r.name,
        phone: r.phone,
        entity: r.entity,
        paymentReference: r.paymentReference,
        amount: r.amount,
        status: r.status,
        providerPayload: r.providerPayload,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString()
      })),
      total: count,
      page,
      totalPages: Math.ceil(count / limit)
    };
  }

  const raw = await readFallback();
  const all = raw.checkouts;
  const slice = all.slice(offset, offset + limit);
  return {
    data: slice,
    total: all.length,
    page,
    totalPages: Math.ceil(all.length / limit)
  };
}

export async function insertCommunicationLog(record: {
  reference?: string | null;
  leadId?: number | null;
  phone: string;
  type: CommunicationLog["type"];
  channel: CommunicationLog["channel"];
  status: CommunicationLog["status"];
  trigger: CommunicationLog["trigger"];
  messageText?: string | null;
  failureReason?: string | null;
}): Promise<void> {
  // Fail-safe: nunca deixar o logging quebrar um fluxo de pagamento
  // (ex: tabela ainda não migrada em produção).
  try {
    if (db) {
      await db.insert(communicationLogs).values({
        reference: record.reference ?? null,
        leadId: record.leadId ?? null,
        phone: normalizePhone(record.phone),
        type: record.type,
        channel: record.channel,
        status: record.status,
        trigger: record.trigger,
        messageText: record.messageText ?? null,
        failureReason: record.failureReason ?? null
      });
      return;
    }

    const data = await readFallback();
    const logs = data.communicationLogs ?? [];
    logs.push({
      id: logs.length ? Math.max(...logs.map(l => l.id)) + 1 : 1,
      reference: record.reference ?? null,
      leadId: record.leadId ?? null,
      phone: normalizePhone(record.phone),
      type: record.type,
      channel: record.channel,
      status: record.status,
      trigger: record.trigger,
      messageText: record.messageText ?? null,
      failureReason: record.failureReason ?? null,
      createdAt: new Date().toISOString()
    });
    data.communicationLogs = logs;
    await writeFallback(data);
  } catch (err) {
    logError("CommLog", "Falha ao gravar log de comunicação", err);
  }
}

export async function insertFunnelEvent(e: {
  event: FunnelEventName;
  reference?: string | null;
  phone?: string | null;
  meta?: unknown;
}): Promise<void> {
  try {
    const phone = e.phone ? normalizePhone(e.phone) : null;
    if (db) {
      await db.insert(funnelEvents).values({
        reference: e.reference ?? null,
        phone,
        event: e.event,
        meta: e.meta ?? null
      });
      return;
    }

    const data = await readFallback();
    const events = data.funnelEvents ?? [];
    events.push({
      id: events.length ? Math.max(...events.map(x => x.id)) + 1 : 1,
      reference: e.reference ?? null,
      phone,
      event: e.event,
      meta: e.meta ?? null,
      createdAt: new Date().toISOString()
    });
    data.funnelEvents = events;
    await writeFallback(data);
  } catch (err) {
    logError("FunnelEvent", "Falha ao gravar evento de funil", err);
  }
}

/**
 * Grava um evento e falha alto se não conseguir. Para os códigos de acesso: um envio ou uma
 * tentativa que não fica registada não pode contar como permitida (os limites vivem aqui).
 */
export async function insertFunnelEventStrict(e: {
  event: FunnelEventName;
  reference?: string | null;
  phone?: string | null;
  meta?: unknown;
}): Promise<void> {
  const phone = e.phone ? normalizePhone(e.phone) : null;
  if (db) {
    await db.insert(funnelEvents).values({ reference: e.reference ?? null, phone, event: e.event, meta: e.meta ?? null });
    return;
  }
  const data = await readFallback();
  const events = data.funnelEvents ?? [];
  events.push({
    id: events.length ? Math.max(...events.map(x => x.id)) + 1 : 1,
    reference: e.reference ?? null,
    phone,
    event: e.event,
    meta: e.meta ?? null,
    createdAt: new Date().toISOString()
  });
  data.funnelEvents = events;
  await writeFallback(data);
}

/** Eventos de um tipo desde um instante (opcionalmente de um número), do mais recente para o mais antigo. Lança em erro. */
export async function listFunnelEvents(q: {
  event: FunnelEventName;
  phone?: string;
  since: Date;
  limit?: number;
}): Promise<FunnelEventRecord[]> {
  const limit = q.limit ?? 50;
  const phone = q.phone ? normalizePhone(q.phone) : undefined;
  if (db) {
    const conds = [eq(funnelEvents.event, q.event), gte(funnelEvents.createdAt, q.since)];
    if (phone) conds.push(eq(funnelEvents.phone, phone));
    const rows = await db.select().from(funnelEvents).where(and(...conds)).orderBy(desc(funnelEvents.createdAt)).limit(limit);
    return rows.map(r => ({
      id: r.id,
      reference: r.reference,
      phone: r.phone,
      event: r.event as FunnelEventName,
      meta: r.meta,
      createdAt: r.createdAt.toISOString()
    }));
  }
  const data = await readFallback();
  return (data.funnelEvents ?? [])
    .filter(x => x.event === q.event && (!phone || x.phone === phone) && Date.parse(x.createdAt) >= q.since.getTime())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export async function hasFunnelEvent(q: { event: FunnelEventName; reference?: string; sinceMs?: number }): Promise<boolean> {
  try {
    const since = q.sinceMs !== undefined ? new Date(Date.now() - q.sinceMs) : null;
    if (db) {
      const conds = [eq(funnelEvents.event, q.event)];
      if (q.reference) conds.push(eq(funnelEvents.reference, q.reference));
      if (since) conds.push(gte(funnelEvents.createdAt, since));
      const rows = await db.select({ id: funnelEvents.id }).from(funnelEvents).where(and(...conds)).limit(1);
      return rows.length > 0;
    }

    const data = await readFallback();
    return (data.funnelEvents ?? []).some(x =>
      x.event === q.event &&
      (!q.reference || x.reference === q.reference) &&
      (!since || new Date(x.createdAt).getTime() >= since.getTime())
    );
  } catch (err) {
    logError("FunnelEvent", "Falha ao consultar evento de funil", err);
    return false;
  }
}

export type OptOutStatus = "opted_out" | "not_opted_out" | "unknown";

/** "unknown" quando a consulta falha: cada caller decide (recuperação bloqueia; confirmação de compra envia). */
export async function getOptOutStatus(phone: string): Promise<OptOutStatus> {
  try {
    const p = normalizePhone(phone);
    if (db) {
      const rows = await db.select({ phone: messagingOptouts.phone }).from(messagingOptouts).where(eq(messagingOptouts.phone, p)).limit(1);
      return rows.length > 0 ? "opted_out" : "not_opted_out";
    }
    const data = await readFallback();
    return (data.optOuts ?? []).some(o => o.phone === p) ? "opted_out" : "not_opted_out";
  } catch (err) {
    logError("OptOut", "Falha ao consultar opt-out", err);
    return "unknown";
  }
}

/** Fail-closed: em erro trata o número como bloqueado. */
export async function isPhoneOptedOut(phone: string): Promise<boolean> {
  return (await getOptOutStatus(phone)) !== "not_opted_out";
}

/** Devolve true se o opt-out ficou gravado, false se a gravação falhou. */
export async function addOptOut(phone: string, reason?: string): Promise<boolean> {
  try {
    const p = normalizePhone(phone);
    if (db) {
      await db.insert(messagingOptouts).values({ phone: p, reason: reason ?? null }).onConflictDoNothing();
      return true;
    }
    const data = await readFallback();
    const list = data.optOuts ?? [];
    if (!list.some(o => o.phone === p)) {
      list.push({ phone: p, reason: reason ?? null, createdAt: new Date().toISOString() });
    }
    data.optOuts = list;
    await writeFallback(data);
    return true;
  } catch (err) {
    logError("OptOut", "Falha ao gravar opt-out", err);
    return false;
  }
}

/** Devolve true se o opt-out ficou removido, false se a remoção falhou. */
export async function removeOptOut(phone: string): Promise<boolean> {
  try {
    const p = normalizePhone(phone);
    if (db) {
      await db.delete(messagingOptouts).where(inArray(messagingOptouts.phone, phoneVariants(p)));
      return true;
    }
    const variants = phoneVariants(p);
    const data = await readFallback();
    data.optOuts = (data.optOuts ?? []).filter(o => !variants.includes(o.phone));
    await writeFallback(data);
    return true;
  } catch (err) {
    logError("OptOut", "Falha ao remover opt-out", err);
    return false;
  }
}

export async function listOptOuts(): Promise<OptOutRecord[]> {
  try {
    if (db) {
      const rows = await db.select().from(messagingOptouts).orderBy(desc(messagingOptouts.createdAt));
      return rows.map(r => ({ phone: r.phone, reason: r.reason ?? null, createdAt: r.createdAt.toISOString() }));
    }
    const data = await readFallback();
    return [...(data.optOuts ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    logError("OptOut", "Falha ao listar opt-outs", err);
    return [];
  }
}

// Linhas antigas podem ter o número sem prefixo 244.
function phoneVariants(p: string): string[] {
  return p.startsWith("244") ? [p, p.slice(3)] : [p];
}

const RECOVERY_TYPES: CommunicationLog["type"][] = ["recovery_10m", "recovery_2h"];
const RECOVERY_STATUSES: CommunicationLog["status"][] = ["queued", "sent"];

export async function countRecoveryMessagesSince(phone: string, since: Date): Promise<number> {
  try {
    const p = normalizePhone(phone);
    if (db) {
      const rows = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(communicationLogs)
        .where(and(
          inArray(communicationLogs.phone, phoneVariants(p)),
          inArray(communicationLogs.type, RECOVERY_TYPES),
          inArray(communicationLogs.status, RECOVERY_STATUSES),
          gte(communicationLogs.createdAt, since)
        ));
      return Number(rows[0]?.n ?? 0);
    }
    const data = await readFallback();
    return (data.communicationLogs ?? []).filter(l =>
      normalizePhone(l.phone) === p &&
      RECOVERY_TYPES.includes(l.type) &&
      RECOVERY_STATUSES.includes(l.status) &&
      new Date(l.createdAt).getTime() >= since.getTime()
    ).length;
  } catch (err) {
    logError("CommLog", "Falha ao contar mensagens de recuperação (fail-closed: limite atingido)", err);
    return Number.MAX_SAFE_INTEGER;
  }
}

export async function hasPaidCheckoutSince(phone: string, since: Date): Promise<boolean> {
  try {
    const p = normalizePhone(phone);
    if (db) {
      const rows = await db
        .select({ id: checkouts.id })
        .from(checkouts)
        .where(and(inArray(checkouts.phone, phoneVariants(p)), eq(checkouts.status, "paid"), gte(checkouts.updatedAt, since)))
        .limit(1);
      return rows.length > 0;
    }
    const data = await readFallback();
    return data.checkouts.some(c =>
      c.status === "paid" &&
      normalizePhone(c.phone) === p &&
      new Date(c.updatedAt).getTime() >= since.getTime()
    );
  } catch (err) {
    logError("Checkout", "Falha ao consultar pagamento recente (fail-closed: tratado como pago)", err);
    return true;
  }
}

/**
 * Checkouts com um dos `statuses`, criados desde `since`, do mais recente para o mais antigo.
 * Usado pelo cron (reconciliação, recuperação, alerta humano). Em erro devolve [] — nada é enviado.
 */
export async function listCheckoutsSince(q: { since: Date; statuses: CheckoutStatus[]; limit: number }): Promise<CheckoutRecord[]> {
  try {
    if (db) {
      const rows = await db
        .select()
        .from(checkouts)
        .where(and(inArray(checkouts.status, q.statuses), gte(checkouts.createdAt, q.since)))
        .orderBy(desc(checkouts.createdAt))
        .limit(q.limit);
      return rows.map(row => ({
        reference: row.reference,
        name: row.name,
        phone: row.phone,
        entity: row.entity,
        paymentReference: row.paymentReference,
        amount: row.amount,
        status: row.status,
        providerPayload: row.providerPayload,
        affiliateToken: row.affiliateToken ?? null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString()
      }));
    }

    const data = await readFallback();
    return data.checkouts
      .filter(c => q.statuses.includes(c.status) && new Date(c.createdAt).getTime() >= q.since.getTime())
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, q.limit);
  } catch (err) {
    logError("Checkout", "Falha ao listar checkouts recentes (nenhuma acção nesta execução)", err);
    return [];
  }
}

function isModalPayload(p: unknown): p is { flow: "modal"; product?: unknown; orderBump?: unknown; vipBump?: unknown; modalUrl?: unknown } {
  return !!p && typeof p === "object" && (p as { flow?: unknown }).flow === "modal";
}

/**
 * Checkout modal `pending` mais recente do mesmo telefone/produto/bump, criado há menos de `sinceMs`,
 * com `modalUrl` guardado (permite reutilizar a cobrança em vez de criar outra).
 * Em erro devolve null: no pior caso cria-se uma segunda cobrança, o que é seguro.
 */
export async function findRecentPendingModalCheckout(q: {
  phone: string;
  product: string;
  orderBump: boolean;
  /** Sem valor = não pediu o grupo VIP (compara com `vipBump` gravado, que falta nos checkouts antigos). */
  vipBump?: boolean;
  sinceMs: number;
}): Promise<CheckoutRecord | null> {
  try {
    const p = normalizePhone(q.phone);
    const variants = phoneVariants(p);
    const since = new Date(Date.now() - q.sinceMs);
    const matches = (c: CheckoutRecord) => {
      const payload = c.providerPayload;
      return (
        c.status === "pending" &&
        isModalPayload(payload) &&
        // Um pending de outro catálogo (p.ex. v1 de antes do deploy) daria os entregáveis errados.
        catalogOf(payload) === CURRENT_CATALOG &&
        payload.product === q.product &&
        payload.orderBump === q.orderBump &&
        (payload.vipBump === true) === (q.vipBump === true) &&
        typeof payload.modalUrl === "string" &&
        payload.modalUrl.length > 0
      );
    };

    if (db) {
      const rows = await db
        .select()
        .from(checkouts)
        .where(and(inArray(checkouts.phone, variants), eq(checkouts.status, "pending"), gte(checkouts.createdAt, since)))
        .orderBy(desc(checkouts.createdAt))
        .limit(20);
      for (const row of rows) {
        const rec: CheckoutRecord = {
          reference: row.reference,
          name: row.name,
          phone: row.phone,
          entity: row.entity,
          paymentReference: row.paymentReference,
          amount: row.amount,
          status: row.status,
          providerPayload: row.providerPayload,
          affiliateToken: row.affiliateToken ?? null,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString()
        };
        if (matches(rec)) return rec;
      }
      return null;
    }

    const data = await readFallback();
    const found = data.checkouts
      .filter(c => variants.includes(c.phone) && new Date(c.createdAt).getTime() >= since.getTime() && matches(c))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return found[0] ?? null;
  } catch (err) {
    logError("Checkout", "Falha ao procurar checkout modal pendente (cria nova cobrança)", err);
    return null;
  }
}

export async function getCommunicationLogs(filter: { reference?: string; phone?: string; limit?: number }): Promise<CommunicationLog[]> {
  const limit = filter.limit ?? 50;
  try {
    if (db) {
      const cond = filter.reference
        ? eq(communicationLogs.reference, filter.reference)
        : filter.phone
          ? eq(communicationLogs.phone, filter.phone)
          : undefined;
      const rows = cond
        ? await db.select().from(communicationLogs).where(cond).orderBy(desc(communicationLogs.createdAt)).limit(limit)
        : await db.select().from(communicationLogs).orderBy(desc(communicationLogs.createdAt)).limit(limit);
      return rows.map(r => ({
        id: r.id,
        reference: r.reference,
        leadId: r.leadId,
        phone: r.phone,
        type: r.type as CommunicationLog["type"],
        channel: r.channel as CommunicationLog["channel"],
        status: r.status as CommunicationLog["status"],
        trigger: r.trigger as CommunicationLog["trigger"],
        messageText: r.messageText,
        failureReason: r.failureReason,
        createdAt: r.createdAt.toISOString()
      }));
    }

    const data = await readFallback();
    let logs = data.communicationLogs ?? [];
    if (filter.reference) logs = logs.filter(l => l.reference === filter.reference);
    else if (filter.phone) logs = logs.filter(l => l.phone === filter.phone);
    return logs.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  } catch (err) {
    logError("CommLog", "Falha ao ler logs de comunicação", err);
    return [];
  }
}

/**
 * Compra por pagar (`pending` ou `failed`) mais recente deste número, criada desde `since`.
 * Aceita o número com e sem o 244. Em erro devolve null (o admin mostra "sem compra por pagar").
 */
export async function findLatestOpenCheckoutByPhone(phone: string, since: Date): Promise<CheckoutRecord | null> {
  const variants = phoneVariants(normalizePhone(phone));
  try {
    if (db) {
      const rows = await db
        .select()
        .from(checkouts)
        .where(and(inArray(checkouts.status, ["pending", "failed"]), inArray(checkouts.phone, variants), gte(checkouts.createdAt, since)))
        .orderBy(desc(checkouts.createdAt))
        .limit(1);
      const row = rows[0];
      if (!row) return null;
      return {
        reference: row.reference,
        name: row.name,
        phone: row.phone,
        entity: row.entity,
        paymentReference: row.paymentReference,
        amount: row.amount,
        status: row.status,
        providerPayload: row.providerPayload,
        affiliateToken: row.affiliateToken ?? null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString()
      };
    }
    const data = await readFallback();
    const found = data.checkouts
      .filter(c => (c.status === "pending" || c.status === "failed") && variants.includes(normalizePhone(c.phone)) && new Date(c.createdAt).getTime() >= since.getTime())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return found[0] ?? null;
  } catch (err) {
    logError("Checkout", "Falha ao procurar compra por pagar do número", err);
    return null;
  }
}

/** Registos de comunicação desde `since` (opcionalmente de um tipo), do mais recente para o mais antigo. Em erro devolve []. */
export async function listCommunicationLogsSince(q: { since: Date; type?: CommunicationLog["type"]; limit?: number }): Promise<CommunicationLog[]> {
  const limit = q.limit ?? 500;
  try {
    if (db) {
      const cond = q.type
        ? and(gte(communicationLogs.createdAt, q.since), eq(communicationLogs.type, q.type))
        : gte(communicationLogs.createdAt, q.since);
      const rows = await db.select().from(communicationLogs).where(cond).orderBy(desc(communicationLogs.createdAt)).limit(limit);
      return rows.map(r => ({
        id: r.id,
        reference: r.reference,
        leadId: r.leadId,
        phone: r.phone,
        type: r.type as CommunicationLog["type"],
        channel: r.channel as CommunicationLog["channel"],
        status: r.status as CommunicationLog["status"],
        trigger: r.trigger as CommunicationLog["trigger"],
        messageText: r.messageText,
        failureReason: r.failureReason,
        createdAt: r.createdAt.toISOString()
      }));
    }
    const data = await readFallback();
    return (data.communicationLogs ?? [])
      .filter(l => new Date(l.createdAt).getTime() >= q.since.getTime() && (!q.type || l.type === q.type))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  } catch (err) {
    logError("CommLog", "Falha ao listar logs de comunicação recentes", err);
    return [];
  }
}

export async function getSettings(): Promise<Settings> {
  let result: Settings;

  if (db) {
    try {
      const rows = await db.select().from(settings);
      const map = Object.fromEntries(rows.map(r => [r.key, r.value]));
      result = {
        priceOriginal: map.priceOriginal ? Number(map.priceOriginal) : SETTINGS_DEFAULTS.priceOriginal,
        pricePromo: map.pricePromo ? Number(map.pricePromo) : SETTINGS_DEFAULTS.pricePromo,
        priceQuiz: map.priceQuiz ? Number(map.priceQuiz) : SETTINGS_DEFAULTS.priceQuiz,
        priceOrderBump: map.priceOrderBump ? Number(map.priceOrderBump) : SETTINGS_DEFAULTS.priceOrderBump,
        priceVipBump: map.priceVipBump ? Number(map.priceVipBump) : SETTINGS_DEFAULTS.priceVipBump
      };
    } catch (err) {
      // Resiliência (ISR/runtime): falha transitória da BD não rebenta a página.
      console.error("[getSettings] fallback para defaults:", err instanceof Error ? err.message : err);
      result = { ...SETTINGS_DEFAULTS };
    }
  } else {
    const data = await readFallback();
    result = { ...SETTINGS_DEFAULTS, ...(data.settings ?? {}) };
  }

  return result;
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  if (db) {
    for (const [key, value] of Object.entries(patch)) {
      await db
        .insert(settings)
        .values({ key, value: String(value) })
        .onConflictDoUpdate({ target: settings.key, set: { value: String(value) } });
    }
  } else {
    const data = await readFallback();
    data.settings = { ...SETTINGS_DEFAULTS, ...(data.settings ?? {}), ...patch };
    await writeFallback(data);
  }
}

export async function clearAllLeads(): Promise<number> {
  if (db) {
    const rows = await db.delete(leads).returning({ id: leads.id });
    return rows.length;
  }
  const data = await readFallback();
  const count = data.leads.length;
  data.leads = [];
  await writeFallback(data);
  return count;
}

export async function clearAllCheckouts(): Promise<number> {
  if (db) {
    const rows = await db.delete(checkouts).returning({ id: checkouts.id });
    return rows.length;
  }
  const data = await readFallback();
  const count = data.checkouts.length;
  data.checkouts = [];
  await writeFallback(data);
  return count;
}

// ── Lead helpers ─────────────────────────────────────────────────────────────

export async function updateLeadStatus(id: number, status: LeadStatus) {
  if (!db) return;
  await db.update(leads).set({ status }).where(eq(leads.id, id));
}

export async function updateLeadNotes(id: number, notes: string) {
  if (!db) return;
  await db.update(leads).set({ notes }).where(eq(leads.id, id));
}

export async function getLeadIdByPhone(phone: string): Promise<number | null> {
  if (!db) return null;
  const result = await db
    .select({ id: leads.id })
    .from(leads)
    .where(eq(leads.phone, phone))
    .orderBy(desc(leads.createdAt))
    .limit(1);
  return result[0]?.id ?? null;
}

export async function updateLeadQuizProfile(id: number, profile: string) {
  if (!db) return;
  await db.update(leads).set({ quizProfile: profile }).where(eq(leads.id, id));
}

export async function getLeadCount(): Promise<number> {
  if (!db) return 0;
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(leads);
  return count;
}

export async function getRecentLeads(limit = 10) {
  if (!db) return [];
  const rows = await db.select().from(leads).orderBy(desc(leads.createdAt)).limit(limit);
  return rows.map(r => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    email: r.email,
    province: r.province,
    source: r.source,
    quizProfile: r.quizProfile,
    status: r.status,
    notes: r.notes,
    journey: r.journey,
    createdAt: r.createdAt.toISOString()
  }));
}

// ── Quiz submissions ──────────────────────────────────────────────────────────

export async function insertQuizSubmission(payload: QuizSubmissionInsert) {
  if (!db) return;
  await db.insert(quizSubmissions).values(payload);
}

export async function getQuizSubmissions(): Promise<QuizSubmissionRecord[]> {
  if (!db) return [];
  const rows = await db.select().from(quizSubmissions).orderBy(desc(quizSubmissions.createdAt));
  return rows.map(r => ({
    id: r.id,
    leadId: r.leadId,
    phone: r.phone,
    answers: r.answers as Record<string, string>,
    scores: r.scores as Record<string, number>,
    profile: r.profile,
    profileTitle: r.profileTitle,
    createdAt: r.createdAt.toISOString()
  }));
}

export async function getQuizSubmissionByPhone(phone: string): Promise<QuizSubmissionRecord | null> {
  if (!db) return null;
  const rows = await db
    .select()
    .from(quizSubmissions)
    .where(eq(quizSubmissions.phone, phone))
    .orderBy(desc(quizSubmissions.createdAt))
    .limit(1);
  if (!rows[0]) return null;
  const r = rows[0];
  return {
    id: r.id,
    leadId: r.leadId,
    phone: r.phone,
    answers: r.answers as Record<string, string>,
    scores: r.scores as Record<string, number>,
    profile: r.profile,
    profileTitle: r.profileTitle,
    createdAt: r.createdAt.toISOString()
  };
}

export async function getQuizSubmissionCount(): Promise<number> {
  if (!db) return 0;
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(quizSubmissions);
  return count;
}

export async function getProfileDistribution(): Promise<{ profile: string; count: number }[]> {
  if (!db) return [];
  const rows = await db
    .select({ profile: quizSubmissions.profile, count: sql<number>`count(*)::int` })
    .from(quizSubmissions)
    .groupBy(quizSubmissions.profile)
    .orderBy(desc(sql`count(*)`));
  return rows as { profile: string; count: number }[];
}

// ── Analytics ─────────────────────────────────────────────────────────────────

export async function getDailyStats(days = 7): Promise<{ date: string; leads: number; checkouts: number; paid: number }[]> {
  if (!db) return [];
  const result = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const start = new Date(now);
    start.setDate(start.getDate() - i);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);

    const [leadsRow, checkoutsRow, paidRow] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(leads).where(
        sql`${leads.createdAt} >= ${start} AND ${leads.createdAt} < ${end}`
      ),
      db.select({ count: sql<number>`count(*)::int` }).from(checkouts).where(
        sql`${checkouts.createdAt} >= ${start} AND ${checkouts.createdAt} < ${end}`
      ),
      db.select({ count: sql<number>`count(*)::int` }).from(checkouts).where(
        sql`${checkouts.createdAt} >= ${start} AND ${checkouts.createdAt} < ${end} AND ${checkouts.status} = 'paid'`
      ),
    ]);

    result.push({
      date: start.toISOString().slice(0, 10),
      leads: leadsRow[0]?.count ?? 0,
      checkouts: checkoutsRow[0]?.count ?? 0,
      paid: paidRow[0]?.count ?? 0,
    });
  }
  return result;
}

export async function getRevenue(): Promise<number> {
  if (!db) return 0;
  const [{ total }] = await db
    .select({ total: sql<number>`coalesce(sum(amount), 0)::int` })
    .from(checkouts)
    .where(eq(checkouts.status, "paid"));
  return total ?? 0;
}

export async function getSourceDistribution(): Promise<{ source: string; count: number }[]> {
  if (!db) return [];
  const rows = await db
    .select({ source: leads.source, count: sql<number>`count(*)::int` })
    .from(leads)
    .groupBy(leads.source)
    .orderBy(desc(sql`count(*)`));
  return rows as { source: string; count: number }[];
}

export async function getStatusDistribution(): Promise<{ status: string; count: number }[]> {
  if (!db) return [];
  const rows = await db
    .select({ status: leads.status, count: sql<number>`count(*)::int` })
    .from(leads)
    .groupBy(leads.status)
    .orderBy(desc(sql`count(*)`));
  return rows as { status: string; count: number }[];
}

export async function getProvinceDistribution(): Promise<{ province: string; count: number }[]> {
  if (!db) return [];
  const rows = await db
    .select({ province: leads.province, count: sql<number>`count(*)::int` })
    .from(leads)
    .where(sql`${leads.province} IS NOT NULL AND ${leads.province} != ''`)
    .groupBy(leads.province)
    .orderBy(desc(sql`count(*)`))
    .limit(5);
  return (rows as { province: string | null; count: number }[]).filter(r => r.province !== null) as { province: string; count: number }[];
}

export async function getProfileConversion(): Promise<{ profile: string; leads: number; conversions: number; rate: number }[]> {
  if (!db) return [];

  // Get all quiz submissions grouped by profile (dominant pillar)
  const submissions = await db
    .select({ profile: quizSubmissions.profile, phone: quizSubmissions.phone })
    .from(quizSubmissions);

  if (submissions.length === 0) return [];

  // Build a map of phone -> dominant pillar (first part of "clareza-acao" format)
  const phoneToProfile = new Map<string, string>();
  for (const s of submissions) {
    if (!phoneToProfile.has(s.phone)) {
      const dominant = s.profile.split("-")[0] ?? s.profile;
      phoneToProfile.set(s.phone, dominant);
    }
  }

  // Get leads that have converted (status = comprou or upsell)
  const convertedLeads = await db
    .select({ phone: leads.phone })
    .from(leads)
    .where(sql`${leads.status} IN ('comprou', 'upsell')`);

  const convertedPhones = new Set(convertedLeads.map(l => l.phone));

  // Aggregate by profile
  const profileMap = new Map<string, { leads: number; conversions: number }>();

  for (const [phone, profile] of phoneToProfile.entries()) {
    const existing = profileMap.get(profile) ?? { leads: 0, conversions: 0 };
    existing.leads += 1;
    if (convertedPhones.has(phone)) existing.conversions += 1;
    profileMap.set(profile, existing);
  }

  return Array.from(profileMap.entries())
    .map(([profile, data]) => ({
      profile,
      leads: data.leads,
      conversions: data.conversions,
      rate: data.leads > 0 ? Math.round((data.conversions / data.leads) * 100) : 0
    }))
    .sort((a, b) => b.leads - a.leads);
}

// ── Funnel content ────────────────────────────────────────────────────────────

export const DEFAULT_WHATSAPP_GROUP_LINK = "https://chat.whatsapp.com/HSj9B9xATDLEv48u6Kugas";

export const FUNNEL_CONTENT_DEFAULTS: Record<string, Record<string, string>> = {
  // ── Funil novo (pageTypes novos, para não herdar textos antigos da BD) ──
  gancho: {
    badge_text: "Para quem ganha e não vê o dinheiro ficar",
    headline: "Ganhas dinheiro todos os meses… e no fim não sobra nada?",
    subtitle: "Ouve esta mensagem curta e descobre, em poucos minutos, para onde o teu dinheiro costuma fugir.",
    cta_text: "Ouvir a mensagem",
    cta_hint: "3 min · com som",
    trust_badge_1: "Gratuito",
    trust_badge_2: "Sem compromisso",
  },
  mensagem: {
    headline: "Antes de continuares, ouve isto com atenção",
    cta_text: "Descobrir a minha fuga de dinheiro →",
    cta_second: "42",
    video_720: "/vsl/vsl-720.mp4",
    video_480: "/vsl/vsl-480.mp4",
    poster: "/vsl/poster.jpg",
  },
  contacto: {
    step_label: "Diagnóstico pronto",
    headline: "Para onde enviamos o teu resultado?",
    subtitle: "Diz-nos o teu nome e o teu WhatsApp e mostramos-te já a tua fuga principal.",
    cta_text: "Ver o meu resultado",
    privacy_text: "Sem spam. Só o teu diagnóstico.",
  },
  resultado_v2: {
    eyebrow: "a tua fuga principal é",
    offer_headline: "Riqueza Oculta: o método definitivo para parar de perder o dinheiro que já ganhas e pô-lo a render, em 30 dias, com o salário que tens hoje.",
    offer_subheading: "Um método simples, em 3 partes, pensado para quem ganha todos os meses e quer finalmente ver o dinheiro ficar.",
    bullet_1: "Parte 1: Ver para onde o dinheiro foge",
    bullet_2: "Parte 2: Prender o dinheiro",
    bullet_3: "Parte 3: Multiplicá-lo",
    bullet_4: "Acesso imediato depois do pagamento",
    bullet_5: "As Fichas do Método para aplicares passo a passo",
    guarantee_text: "Se não gostares, devolvemos o valor pago, sem perguntas.",
    cta_text: "Quero fechar a minha fuga →",
    closing_text: "A tua fuga já tem nome. Falta só decidires fechá-la.",
  },
  produto: {
    main_name: "Riqueza Oculta: O Método",
    bump_title: "Junta o 1M em Uma Semana",
    bump_subtitle: "Acelera: lança uma renda extra em 7 dias.",
    benefit_1: "Acesso imediato ao método Riqueza Oculta",
  },
  payment: {
    support_label: "Precisas de ajuda para pagar? Tem alguma dúvida?",
    support_cta: "Falar com a equipa no WhatsApp",
    support_context: "Atendimento humano imediato",
    benefit_1: "Acesso imediato ao método Riqueza Oculta",
    benefit_2: "Pagamento seguro por Multicaixa (Express ou Referência)",
    benefit_3: "Garantia de 7 dias sem risco",
    quick_reply_1: "É seguro pagar aqui?",
    quick_reply_2: "O que recebo exactamente?",
    quick_reply_3: "Como pago no ATM?",
    quick_reply_4: "{preço} é muito caro?",
    vip_cta: "Aceder ao Grupo VIP →",
    vip_context_payment: "Ainda estás a confirmar o pagamento. O grupo fica disponível após confirmação.",
    vip_context_confirmed: "Pagamento confirmado! Entra na comunidade.",
    testimonial_1_name: "Maria Santos",
    testimonial_1_text: "Fiz o simulador por curiosidade e em 3 semanas mudei 2 hábitos que estavam a sabotar as minhas finanças.",
    testimonial_1_stars: "5",
    testimonial_2_name: "Carlos Mendes",
    testimonial_2_text: "O guia mostrou-me que o problema era a minha forma de pensar. Recomendo a toda a gente.",
    testimonial_2_stars: "5",
    testimonial_3_name: "João Ferreira",
    testimonial_3_text: "Conteúdo directo ao ponto. Sem teorias, só estratégias que funcionam mesmo.",
    testimonial_3_stars: "5",
    countdown_text: "A tua reserva expira em:",
    order_bump_title: "Juntar o 1M em Uma Semana",
    order_bump_subtitle: "Acelera: lança uma renda extra em 7 dias.",
    order_bump_label: "Oferta Única",
  },
};

export async function getFunnelContentMap(pageType: string): Promise<Record<string, string>> {
  const defaults = FUNNEL_CONTENT_DEFAULTS[pageType] ?? {};
  if (!db) return defaults;
  try {
    const rows = await getFunnelContent(pageType);
    const dbMap: Record<string, string> = {};
    for (const row of rows) {
      if (row.content != null) dbMap[row.sectionKey] = row.content;
    }
    return { ...defaults, ...dbMap };
  } catch (err) {
    // Resiliência para ISR: uma falha transitória da BD no build/revalidate não
    // deve rebentar a página — servimos os defaults.
    console.error(`[getFunnelContentMap] fallback para defaults (${pageType}):`, err instanceof Error ? err.message : err);
    return defaults;
  }
}

export async function seedDefaultFunnelContent(): Promise<void> {
  if (!db) return;
  for (const [pageType, fields] of Object.entries(FUNNEL_CONTENT_DEFAULTS)) {
    for (const [sectionKey, content] of Object.entries(fields)) {
      await db
        .insert(funnelContent)
        .values({ pageType, sectionKey, content, updatedAt: new Date() } as FunnelContentInsert)
        .onConflictDoNothing();
    }
  }
}

export async function getWhatsAppGroupLink(): Promise<string> {
  if (!db) return DEFAULT_WHATSAPP_GROUP_LINK;
  const rows = await db.select().from(settings).where(eq(settings.key, "whatsapp_group_link"));
  return rows[0]?.value ?? DEFAULT_WHATSAPP_GROUP_LINK;
}

export async function getPaymentFlowSettings(): Promise<{ paymentFlow: "modal" | "legacy"; humanCloseEnabled: boolean }> {
  // O modal PayKB é o fluxo por omissão (os métodos escolhem-se dentro do modal). O legado só volta
  // se o admin o escolher explicitamente (interruptor de recuo). Em erro: modal, alerta humano desligado.
  // Sem a chave PayKB em produção o modal não cobra: nesse caso fica no legado (modalAvailable).
  const flow = (f: "modal" | "legacy") => modalAvailable(f, { isProd, hasKey: !!env.PAYKB_SECRET_KEY });
  const defaults = { paymentFlow: flow("modal"), humanCloseEnabled: false };
  if (!db) return defaults;
  try {
    const rows = await db.select().from(settings).where(inArray(settings.key, ["payment_flow", "human_close_enabled"]));
    const map = Object.fromEntries(rows.map(r => [r.key, r.value]));
    return {
      paymentFlow: flow(map.payment_flow === "legacy" ? "legacy" : "modal"),
      humanCloseEnabled: map.human_close_enabled === "true",
    };
  } catch (err) {
    logError("Settings", "Falha ao ler fluxo de pagamento (fallback: modal / alerta humano desligado)", err);
    return defaults;
  }
}

export async function upsertSetting(key: string, value: string): Promise<void> {
  if (!db) return;
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } });
}

export async function getFunnelContent(pageType?: string): Promise<FunnelContentRecord[]> {
  if (!db) return [];
  const rows = pageType
    ? await db.select().from(funnelContent).where(eq(funnelContent.pageType, pageType))
    : await db.select().from(funnelContent);
  return rows.map(r => ({
    id: r.id,
    pageType: r.pageType,
    sectionKey: r.sectionKey,
    content: r.content,
    metadata: r.metadata,
    updatedAt: r.updatedAt.toISOString()
  }));
}

export async function upsertFunnelContent(pageType: string, sectionKey: string, content: string, metadata?: unknown) {
  if (!db) return;
  await db
    .insert(funnelContent)
    .values({ pageType, sectionKey, content, metadata, updatedAt: new Date() } as FunnelContentInsert)
    .onConflictDoUpdate({
      target: [funnelContent.pageType, funnelContent.sectionKey],
      set: { content, metadata, updatedAt: new Date() }
    });
}

// ── Member content ────────────────────────────────────────────────────────────

export async function getMemberContent(): Promise<MemberContentRecord[]> {
  if (!db) return [];
  const rows = await db
    .select()
    .from(memberContent)
    .orderBy(asc(memberContent.module), asc(memberContent.ordem));
  return rows.map(r => ({
    id: r.id,
    module: r.module,
    title: r.title,
    description: r.description,
    type: r.type,
    fileUrl: r.fileUrl,
    videoUrl: r.videoUrl,
    ordem: r.ordem,
    isActive: r.isActive,
    createdAt: r.createdAt.toISOString()
  }));
}

export async function insertMemberContent(payload: MemberContentInsert) {
  if (!db) return null;
  const rows = await db.insert(memberContent).values(payload).returning({ id: memberContent.id });
  return rows[0]?.id ?? null;
}

export async function updateMemberContent(id: number, patch: Partial<MemberContentInsert>) {
  if (!db) return;
  await db.update(memberContent).set(patch).where(eq(memberContent.id, id));
}

export async function deleteMemberContent(id: number) {
  if (!db) return;
  await db.delete(memberContent).where(eq(memberContent.id, id));
}

// ── Affiliates ─────────────────────────────────────────────────────────────────

export function generateAffiliateToken(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let result = "ROA-";
  for (let i = 0; i < 8; i++) result += chars[Math.floor(Math.random() * chars.length)];
  return result;
}

function rowToAffiliate(row: typeof affiliates.$inferSelect): AffiliateRecord {
  return {
    id: row.id,
    token: row.token,
    name: row.name,
    phone: row.phone,
    email: row.email,
    iban: row.iban,
    status: row.status as AffiliateStatus,
    commissionRate: row.commissionRate,
    totalClicks: row.totalClicks,
    totalSales: row.totalSales,
    totalEarnings: row.totalEarnings,
    currentBalance: row.currentBalance,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function insertAffiliate(payload: AffiliateInsert): Promise<AffiliateRecord | null> {
  if (!db) return null;
  const rows = await db.insert(affiliates).values(payload).returning();
  return rows[0] ? rowToAffiliate(rows[0]) : null;
}

export async function findAffiliateByToken(token: string): Promise<AffiliateRecord | null> {
  if (!db) return null;
  const rows = await db.select().from(affiliates).where(eq(affiliates.token, token)).limit(1);
  return rows[0] ? rowToAffiliate(rows[0]) : null;
}

export async function findAffiliateByPhone(phone: string): Promise<AffiliateRecord | null> {
  if (!db) return null;
  const rows = await db.select().from(affiliates).where(eq(affiliates.phone, phone)).limit(1);
  return rows[0] ? rowToAffiliate(rows[0]) : null;
}

export async function getAffiliates(page = 1, limit = 50): Promise<AffiliateRecord[]> {
  if (!db) return [];
  const offset = (page - 1) * limit;
  const rows = await db.select().from(affiliates).orderBy(desc(affiliates.createdAt)).limit(limit).offset(offset);
  return rows.map(rowToAffiliate);
}

export async function getPagedAffiliates(page = 1, limit = 20): Promise<PaginatedResult<AffiliateRecord>> {
  const offset = (page - 1) * limit;
  if (!db) {
    return { data: [], total: 0, page: 1, totalPages: 1 };
  }
  const [rows, [{ count }]] = await Promise.all([
    db.select().from(affiliates).orderBy(desc(affiliates.createdAt)).limit(limit).offset(offset),
    db.select({ count: sql<number>`count(*)::int` }).from(affiliates)
  ]);
  return {
    data: rows.map(rowToAffiliate),
    total: count,
    page,
    totalPages: Math.ceil(count / limit)
  };
}


export async function updateAffiliate(id: number, patch: Partial<AffiliateInsert>) {
  if (!db) return;
  await db.update(affiliates).set(patch).where(eq(affiliates.id, id));
}

export async function recordAffiliateClick(token: string) {
  if (!db) return;
  await db
    .update(affiliates)
    .set({ totalClicks: sql`${affiliates.totalClicks} + 1` })
    .where(eq(affiliates.token, token));
}

export async function recordAffiliateSale(checkoutReference: string) {
  if (!db) return;
  // Get checkout to find the affiliateToken
  const checkout = await findCheckout(checkoutReference);
  if (!checkout?.affiliateToken) return;

  const affiliate = await findAffiliateByToken(checkout.affiliateToken);
  if (!affiliate || affiliate.status !== "active") return;

  const commission = Math.floor(checkout.amount * affiliate.commissionRate / 100);
  await db
    .update(affiliates)
    .set({
      totalSales: sql`${affiliates.totalSales} + 1`,
      totalEarnings: sql`${affiliates.totalEarnings} + ${commission}`,
      currentBalance: sql`${affiliates.currentBalance} + ${commission}`,
    })
    .where(eq(affiliates.id, affiliate.id));
}

// ── Payout Requests ────────────────────────────────────────────────────────────

function rowToPayout(row: typeof payoutRequests.$inferSelect): PayoutRequestRecord {
  return {
    id: row.id,
    affiliateId: row.affiliateId,
    amount: row.amount,
    status: row.status as PayoutStatus,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function insertPayoutRequest(affiliateId: number, amount: number): Promise<PayoutRequestRecord | null> {
  if (!db) return null;
  const rows = await db.insert(payoutRequests).values({ affiliateId, amount } as PayoutRequestInsert).returning();
  return rows[0] ? rowToPayout(rows[0]) : null;
}

export async function getPayoutRequestsByAffiliate(affiliateId: number): Promise<PayoutRequestRecord[]> {
  if (!db) return [];
  const rows = await db.select().from(payoutRequests).where(eq(payoutRequests.affiliateId, affiliateId)).orderBy(desc(payoutRequests.createdAt));
  return rows.map(rowToPayout);
}

export async function getPayoutRequests(status?: PayoutStatus): Promise<PayoutRequestRecord[]> {
  if (!db) return [];
  const query = db.select().from(payoutRequests).orderBy(desc(payoutRequests.createdAt));
  if (status) {
    const rows = await db.select().from(payoutRequests).where(eq(payoutRequests.status, status)).orderBy(desc(payoutRequests.createdAt));
    return rows.map(rowToPayout);
  }
  const rows = await query;
  return rows.map(rowToPayout);
}

export async function updatePayoutRequest(id: number, status: PayoutStatus, notes?: string) {
  if (!db) return;
  await db.update(payoutRequests).set({ status, notes: notes ?? null, updatedAt: new Date() }).where(eq(payoutRequests.id, id));
}


const LUANDA_OFFSET_MS = 3_600_000; // UTC+1, sem horário de verão
const WEEK_MS = 7 * 86_400_000;

/** Início (instante UTC) da semana de Luanda (segunda 00:00) que contém `t`. */
function luandaWeekStartMs(t: number): number {
  const local = new Date(t + LUANDA_OFFSET_MS);
  const sinceMonday = (local.getUTCDay() + 6) % 7;
  return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - sinceMonday) - LUANDA_OFFSET_MS;
}

export type PaymentFunnelWeek = { weekStart: string; tried: number; paid: number; rate: number; recoveredPaid: number };

/** Últimas `weeks` semanas (Luanda, segunda a domingo), da mais antiga à corrente (parcial). Semanas sem dados vêm a zero. */
export async function getPaymentFunnelStats(weeks: number): Promise<PaymentFunnelWeek[]> {
  const n = Math.max(1, Math.floor(weeks));
  const currentStart = luandaWeekStartMs(Date.now());
  const firstStart = currentStart - (n - 1) * WEEK_MS;
  const since = new Date(firstStart);

  let rows: { phone: string; status: string; createdAt: string }[];
  let recoveredAt: string[];
  if (db) {
    const cs = await db
      .select({ phone: checkouts.phone, status: checkouts.status, createdAt: checkouts.createdAt })
      .from(checkouts)
      .where(gte(checkouts.createdAt, since));
    rows = cs.map(c => ({ phone: c.phone, status: c.status, createdAt: c.createdAt.toISOString() }));
    const es = await db
      .select({ createdAt: funnelEvents.createdAt })
      .from(funnelEvents)
      .where(and(eq(funnelEvents.event, "recovery_paid"), gte(funnelEvents.createdAt, since)));
    recoveredAt = es.map(e => e.createdAt.toISOString());
  } else {
    const data = await readFallback();
    rows = data.checkouts;
    recoveredAt = (data.funnelEvents ?? []).filter(e => e.event === "recovery_paid").map(e => e.createdAt);
  }

  const buckets = Array.from({ length: n }, (_, i) => ({
    start: firstStart + i * WEEK_MS,
    tried: new Set<string>(),
    paid: new Set<string>(),
    recoveredPaid: 0
  }));
  const bucketOf = (iso: string) => {
    const idx = Math.floor((new Date(iso).getTime() - firstStart) / WEEK_MS);
    return idx >= 0 && idx < n ? buckets[idx] : null;
  };

  for (const c of rows) {
    const b = bucketOf(c.createdAt);
    if (!b) continue;
    const phone = normalizePhone(c.phone);
    b.tried.add(phone);
    if (c.status === "paid") b.paid.add(phone);
  }
  for (const at of recoveredAt) {
    const b = bucketOf(at);
    if (b) b.recoveredPaid += 1;
  }

  return buckets.map(b => ({
    weekStart: new Date(b.start + LUANDA_OFFSET_MS).toISOString().slice(0, 10),
    tried: b.tried.size,
    paid: b.paid.size,
    rate: b.tried.size ? b.paid.size / b.tried.size : 0,
    recoveredPaid: b.recoveredPaid
  }));
}

export const FUNNEL_STEPS = [
  "hook_view", "vsl_play", "vsl_50", "vsl_cta_click", "quiz_start", "quiz_complete", "lead_submit", "result_view", "preview_view", "offer_view", "offer_click"
] as const;

export type FunnelStepCount = { event: string; visitors: number };

/** Visitantes distintos (`meta.visitorId`) por etapa do funil novo, desde `now - days`, pela ordem de FUNNEL_STEPS. Em erro devolve []. */
export async function getFunnelStepCounts(days: 7 | 30): Promise<FunnelStepCount[]> {
  const sinceMs = Date.now() - days * 86_400_000;
  const counts = new Map<string, number>();
  try {
    if (db) {
      const since = new Date(sinceMs);
      const rows = await db
        .select({
          event: funnelEvents.event,
          visitors: sql<number>`count(distinct ${funnelEvents.meta}->>'visitorId')::int`
        })
        .from(funnelEvents)
        .where(and(inArray(funnelEvents.event, [...FUNNEL_STEPS]), gte(funnelEvents.createdAt, since)))
        .groupBy(funnelEvents.event);
      for (const r of rows) counts.set(r.event, Number(r.visitors));
    } else {
      const data = await readFallback();
      const seen = new Map<string, Set<string>>();
      for (const e of data.funnelEvents ?? []) {
        if (!(FUNNEL_STEPS as readonly string[]).includes(e.event)) continue;
        if (new Date(e.createdAt).getTime() < sinceMs) continue;
        const vid = (e.meta as { visitorId?: unknown } | null | undefined)?.visitorId;
        if (typeof vid !== "string" || !vid) continue;
        if (!seen.has(e.event)) seen.set(e.event, new Set());
        seen.get(e.event)!.add(vid);
      }
      for (const [k, v] of seen) counts.set(k, v.size);
    }
  } catch (err) {
    logError("FunnelSteps", "Falha ao contar etapas do funil (devolve [])", err);
    return [];
  }
  return FUNNEL_STEPS.map(event => ({ event, visitors: counts.get(event) ?? 0 }));
}
