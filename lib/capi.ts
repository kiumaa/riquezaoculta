import { env } from "@/lib/env";
import { normalizePhone } from "@/lib/phone";
import { resolveProductType } from "@/lib/product";
import crypto from "crypto";

// Timeout próprio: o Purchase corre dentro do orçamento de 30 s das rotas e do cron.
const CAPI_TIMEOUT_MS = 8_000;
// Versão por defeito da Graph API; META_GRAPH_VERSION muda-a sem deploy de código.
const DEFAULT_GRAPH_VERSION = "v25.0";

/** "sent" = a Meta aceitou; "failed" = recusou ou não respondeu (vale repetir); "skipped" = sem configuração. */
export type CapiOutcome = "sent" | "failed" | "skipped";

export function graphVersion(): string {
  const v = env.META_GRAPH_VERSION?.trim();
  return v && /^v\d+\.\d+$/.test(v) ? v : DEFAULT_GRAPH_VERSION;
}

/** Telefones de teste (META_TEST_PHONES): as compras deles vão para "Testar eventos", não para as campanhas. */
export function isMetaTestPhone(phone: string): boolean {
  const list = (env.META_TEST_PHONES ?? "")
    .split(",")
    .map(p => p.trim())
    .filter(Boolean)
    .map(normalizePhone);
  return list.length > 0 && list.includes(normalizePhone(phone));
}

function testCodeFor(phone: string): string | undefined {
  const code = env.META_TEST_EVENT_CODE?.trim();
  return code && isMetaTestPhone(phone) ? code : undefined;
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
}

function getCleanPhone(phone: string): string {
  // Apenas dígitos
  return phone.replace(/\D/g, "");
}

function getCleanFirstName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts[0] || "";
}

// ─── Advanced matching (Event Match Quality) ─────────────────────────────────
export type MetaMatch = {
  fbp?: string;
  fbc?: string;
  clientIpAddress?: string;
  clientUserAgent?: string;
};

/** Lê os parâmetros de correspondência guardados em checkout.providerPayload._mq. */
export function extractMetaMatch(providerPayload: unknown): MetaMatch | undefined {
  if (providerPayload && typeof providerPayload === "object" && "_mq" in providerPayload) {
    const mq = (providerPayload as { _mq?: unknown })._mq;
    if (mq && typeof mq === "object") return mq as MetaMatch;
  }
  return undefined;
}

/** Constrói o user_data do CAPI: identificadores hasheados + sinais de correspondência (não hasheados). */
function buildUserData(cleanPhone: string, cleanName: string, match?: MetaMatch) {
  const ud: Record<string, unknown> = {
    ph: [sha256(cleanPhone)],
    fn: [sha256(cleanName)],
    external_id: [sha256(cleanPhone)],
  };
  if (match?.fbp) ud.fbp = match.fbp;
  if (match?.fbc) ud.fbc = match.fbc;
  if (match?.clientIpAddress) ud.client_ip_address = match.clientIpAddress;
  if (match?.clientUserAgent) ud.client_user_agent = match.clientUserAgent;
  return ud;
}

/** A Meta responde com `error` (e não com uma excepção) quando recusa o evento, p.ex. token sem acesso ao pixel. */
async function logCapiResponse(eventName: string, res: Response): Promise<boolean> {
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.error || !(Number(data.events_received) >= 1)) {
    console.error(`[CAPI] Evento ${eventName} recusado pelo Facebook:`, data ?? `HTTP ${res.status}`);
    return false;
  }
  console.log(`[CAPI] Evento ${eventName} enviado para o Facebook:`, data);
  return true;
}

/**
 * Envia um evento. A chave vai no cabeçalho, nunca no endereço (os endereços acabam em registos).
 * Só o telefone de teste leva o código de teste: as vendas reais nunca ficam marcadas como teste.
 */
async function postEvent(eventName: string, event: Record<string, unknown>, phone: string): Promise<CapiOutcome> {
  const pixelId = env.FACEBOOK_PIXEL_ID;
  const accessToken = env.FACEBOOK_ACCESS_TOKEN;
  if (!pixelId || !accessToken) {
    console.log(`[CAPI] Evento ${eventName} ignorado por falta de configuracao do Facebook Pixel/Access Token.`);
    return "skipped";
  }
  const testCode = testCodeFor(phone);
  try {
    const res = await fetch(`https://graph.facebook.com/${graphVersion()}/${pixelId}/events`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ data: [event], ...(testCode ? { test_event_code: testCode } : {}) }),
      signal: AbortSignal.timeout(CAPI_TIMEOUT_MS)
    });
    return (await logCapiResponse(eventName, res)) ? "sent" : "failed";
  } catch (err) {
    console.error(`[CAPI] Erro ao enviar evento ${eventName} para o Facebook:`, err instanceof Error ? err.name : "erro");
    return "failed";
  }
}

export async function sendFBConversionLead(
  name: string,
  phone: string,
  eventSourceUrl?: string,
  eventId?: string,
  match?: MetaMatch
): Promise<CapiOutcome> {
  const cleanPhone = getCleanPhone(phone);
  const cleanName = getCleanFirstName(name);

  return postEvent("Lead", {
    event_name: "Lead",
    event_time: Math.floor(Date.now() / 1000),
    // event_id partilhado com o pixel client-side para o Meta deduplicar o Lead.
    event_id: eventId ?? `lead_${cleanPhone}_${Math.floor(Date.now() / 1000)}`,
    event_source_url: eventSourceUrl ?? "https://riquezaoculta.vercel.app/diagnostico",
    action_source: "website",
    user_data: buildUserData(cleanPhone, cleanName, match),
    custom_data: {
      value: 0.00,
      currency: "AOA"
    }
  }, cleanPhone);
}

/**
 * Purchase com o mesmo `event_id` do pixel (`purchase_<referência>`). `paidAt` = hora real do pagamento:
 * uma repetição pelo cron manda a hora original, não a hora da repetição.
 */
export async function sendFBConversionPurchase(
  name: string,
  phone: string,
  amount: number,
  reference: string,
  eventSourceUrl?: string,
  match?: MetaMatch,
  /** Identificador de conteúdo próprio (p.ex. a cobrança avulsa do grupo VIP); por defeito deduz-se pelo valor. */
  contentId?: string,
  paidAt?: Date
): Promise<CapiOutcome> {
  const cleanPhone = getCleanPhone(phone);
  const cleanName = getCleanFirstName(name);

  const productType = await resolveProductType(undefined, amount);
  const paidMs = paidAt?.getTime();
  const eventTime = Math.floor((paidMs && Number.isFinite(paidMs) && paidMs <= Date.now() ? paidMs : Date.now()) / 1000);

  return postEvent("Purchase", {
    event_name: "Purchase",
    event_time: eventTime,
    event_id: `purchase_${reference}`,
    event_source_url: eventSourceUrl ?? "https://riquezaoculta.vercel.app/checkout/pagamento",
    action_source: "website",
    user_data: buildUserData(cleanPhone, cleanName, match),
    custom_data: {
      value: amount,
      currency: "AOA",
      content_type: "product",
      contents: [
        {
          id: contentId ?? (productType === "quiz" ? "quiz_report" : "ebook_riqueza_oculta"),
          quantity: 1,
          item_price: amount
        }
      ]
    }
  }, cleanPhone);
}
