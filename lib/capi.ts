import { env } from "@/lib/env";
import { resolveProductType } from "@/lib/product";
import crypto from "crypto";

// Timeout próprio: o Purchase corre dentro do orçamento de 30 s das rotas e do cron.
const CAPI_TIMEOUT_MS = 8_000;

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
async function logCapiResponse(eventName: string, res: Response): Promise<void> {
  const data = await res.json();
  if (!res.ok || data?.error) {
    console.error(`[CAPI] Evento ${eventName} recusado pelo Facebook:`, data);
    return;
  }
  console.log(`[CAPI] Evento ${eventName} enviado para o Facebook:`, data);
}

export async function sendFBConversionLead(
  name: string,
  phone: string,
  eventSourceUrl?: string,
  eventId?: string,
  match?: MetaMatch
) {
  const pixelId = env.FACEBOOK_PIXEL_ID;
  const accessToken = env.FACEBOOK_ACCESS_TOKEN;
  if (!pixelId || !accessToken) {
    console.log("[CAPI] Evento Lead ignorado por falta de configuracao do Facebook Pixel/Access Token.");
    return;
  }

  const cleanPhone = getCleanPhone(phone);
  const cleanName = getCleanFirstName(name);

  const payload = {
    data: [{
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
    }]
  };

  try {
    const res = await fetch(
      `https://graph.facebook.com/v19.0/${pixelId}/events?access_token=${accessToken}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(CAPI_TIMEOUT_MS)
      }
    );
    await logCapiResponse("Lead", res);
  } catch (err) {
    console.error("[CAPI] Erro ao enviar evento Lead para o Facebook:", err);
  }
}

export async function sendFBConversionPurchase(
  name: string,
  phone: string,
  amount: number,
  reference: string,
  eventSourceUrl?: string,
  match?: MetaMatch,
  /** Identificador de conteúdo próprio (p.ex. a cobrança avulsa do grupo VIP); por defeito deduz-se pelo valor. */
  contentId?: string
) {
  const pixelId = env.FACEBOOK_PIXEL_ID;
  const accessToken = env.FACEBOOK_ACCESS_TOKEN;
  if (!pixelId || !accessToken) {
    console.log("[CAPI] Evento Purchase ignorado por falta de configuracao do Facebook Pixel/Access Token.");
    return;
  }

  const cleanPhone = getCleanPhone(phone);
  const cleanName = getCleanFirstName(name);

  const productType = await resolveProductType(undefined, amount);

  const payload = {
    data: [{
      event_name: "Purchase",
      event_time: Math.floor(Date.now() / 1000),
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
    }]
  };

  try {
    const res = await fetch(
      `https://graph.facebook.com/v19.0/${pixelId}/events?access_token=${accessToken}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(CAPI_TIMEOUT_MS)
      }
    );
    await logCapiResponse("Purchase", res);
  } catch (err) {
    console.error("[CAPI] Erro ao enviar evento Purchase para o Facebook:", err);
  }
}
