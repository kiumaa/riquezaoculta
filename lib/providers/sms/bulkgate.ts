import { env } from "@/lib/env";
import { safeFirstName } from "@/lib/messaging/names";
import { normalizePhone } from "@/lib/phone";
import { productNames } from "@/lib/catalog";
import { colonSafe, pickPhrase } from "@/lib/messaging/product-phrase";

/** Nome por defeito: o dos checkouts antigos (sem `catalog`), para quem ainda não o passa. */
const DEFAULT_PRODUCT_NAME = productNames("v1").main;

/** As SMS são ASCII sem acentos: o nome do produto perde os diacríticos. */
function smsName(productName: string): string {
  return productName.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** Nome nas SMS de referência, que já têm ":" a seguir: "1M em Uma Semana" (v1) ou "de Riqueza Oculta (O Metodo)". */
function smsRef(productName: string): string {
  return pickPhrase(productName, smsShortName(productName), `de ${colonSafe(smsName(productName))}`);
}

/** As SMS de referência sempre disseram "1M em Uma Semana" (sem "Guia"): preserva-o para o nome v1. */
function smsShortName(productName: string): string {
  return smsName(productName).replace(/^Guia /, "");
}

const BULKGATE_URL = "https://portal.bulkgate.com/api/1.0/simple/transactional";

async function sendSms(phone: string, text: string) {
  if (!env.BULKGATE_APP_ID || !env.BULKGATE_APP_TOKEN) {
    return { success: false, reason: "BulkGate credentials missing" };
  }

  const payload = {
    application_id: env.BULKGATE_APP_ID,
    application_token: env.BULKGATE_APP_TOKEN,
    number: normalizePhone(phone),
    text
  };

  const res = await fetch(BULKGATE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    // Timeout próprio: o cron e as rotas têm 30 s no total.
    signal: AbortSignal.timeout(8_000)
  });

  const data = await res.json();

  if (!res.ok) {
    const reason = data?.error ?? data?.data?.error ?? JSON.stringify(data);
    return { success: false, reason };
  }

  return { success: true, data };
}

export async function sendAccessSms(phone: string, accessCode: string) {
  return sendSms(phone, `Riqueza Oculta: o teu codigo de acesso e ${accessCode}. Vale 10 minutos. Nao o partilhes.`);
}

/** SMS de confirmação com o link de acesso completo (?ref=) — fallback quando o WhatsApp falha. */
// O nome vem do formulário: só o primeiro nome filtrado (anti-phishing); se não passar, sem nome.
export async function sendOrderConfirmationSms(phone: string, name: string, accessUrl: string, productName: string = DEFAULT_PRODUCT_NAME) {
  const firstName = safeFirstName(name);
  const greeting = firstName ? `${firstName}! ` : "";
  return sendSms(phone, `${greeting}Pagamento confirmado. Descarrega ${pickPhrase(productName, "o teu ", "")}${smsName(productName)} aqui: ${accessUrl}`);
}

export async function sendRecoveryMessage(phone: string, name: string, offerUrl: string, productName: string = DEFAULT_PRODUCT_NAME) {
  const firstName = name.split(" ")[0];
  const text = `${firstName} o teu acesso ${pickPhrase(productName, "ao ", "a ")}${smsName(productName)} continua reservado. Completa a compra agora e garante o teu lugar em: ${offerUrl}\nEsperamos por ti!`;
  return sendSms(phone, text);
}

export async function sendPaymentReferenceSms(
  phone: string,
  name: string,
  entity: string | undefined,
  reference: string,
  amount: number,
  productName: string = DEFAULT_PRODUCT_NAME
) {
  const firstName = name.split(" ")[0];
  const entityPart = entity ? `Entidade ${entity} | ` : "";
  const text = `${firstName} a tua referencia ${smsRef(productName)}: ${entityPart}Ref ${reference} | Valor ${amount} Kz. Paga no ATM ou Internet Banking.`;
  return sendSms(phone, text).catch(() => ({ success: false, reason: "SMS failed silently" }));
}

export async function sendReferenceReminderSms(
  phone: string,
  name: string,
  entity: string,
  reference: string,
  amount: number,
  reminderType: "1h" | "6h",
  productName: string = DEFAULT_PRODUCT_NAME
) {
  const firstName = name.split(" ")[0];
  
  if (reminderType === "1h") {
    const text = `${firstName} ainda nao pagaste. A tua ref ${smsRef(productName)}: Entidade ${entity} | Ref ${reference} | ${amount} Kz. Paga no ATM ou Internet Banking. Tens ate amanha.`;
    return sendSms(phone, text).catch(() => ({ success: false, reason: "SMS failed silently" }));
  } else {
    const text = `${firstName} ultima chamada - a tua ref expira em breve: Entidade ${entity} | Ref ${reference} | ${amount} Kz. Paga agora.`;
    return sendSms(phone, text).catch(() => ({ success: false, reason: "SMS failed silently" }));
  }
}
