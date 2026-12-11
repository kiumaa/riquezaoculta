import { env } from "@/lib/env";
import { safeFirstName } from "@/lib/messaging/names";
import { normalizePhone } from "@/lib/phone";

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
  return sendSms(phone, `Teu codigo de acesso: ${accessCode}. Usa em ${env.NEXT_PUBLIC_APP_URL}/acesso`);
}

/** SMS de confirmação com o link de acesso completo (?ref=) — fallback quando o WhatsApp falha. */
// O nome vem do formulário: só o primeiro nome filtrado (anti-phishing); se não passar, sem nome.
export async function sendOrderConfirmationSms(phone: string, name: string, accessUrl: string) {
  const firstName = safeFirstName(name);
  const greeting = firstName ? `${firstName}! ` : "";
  return sendSms(phone, `${greeting}Pagamento confirmado. Descarrega o teu Guia 1M em Uma Semana aqui: ${accessUrl}`);
}

export async function sendRecoveryMessage(phone: string, name: string, offerUrl: string) {
  const firstName = name.split(" ")[0];
  const text = `${firstName} o teu acesso ao Guia 1M em Uma Semana continua reservado. Completa a compra agora e garante o teu lugar em: ${offerUrl}\nEsperamos por ti!`;
  return sendSms(phone, text);
}

export async function sendPaymentReferenceSms(
  phone: string,
  name: string,
  entity: string | undefined,
  reference: string,
  amount: number
) {
  const firstName = name.split(" ")[0];
  const entityPart = entity ? `Entidade ${entity} | ` : "";
  const text = `${firstName} a tua referencia 1M em Uma Semana: ${entityPart}Ref ${reference} | Valor ${amount} Kz. Paga no ATM ou Internet Banking.`;
  return sendSms(phone, text).catch(() => ({ success: false, reason: "SMS failed silently" }));
}

export async function sendReferenceReminderSms(
  phone: string,
  name: string,
  entity: string,
  reference: string,
  amount: number,
  reminderType: "1h" | "6h"
) {
  const firstName = name.split(" ")[0];
  
  if (reminderType === "1h") {
    const text = `${firstName} ainda nao pagaste. A tua ref 1M em Uma Semana: Entidade ${entity} | Ref ${reference} | ${amount} Kz. Paga no ATM ou Internet Banking. Tens ate amanha.`;
    return sendSms(phone, text).catch(() => ({ success: false, reason: "SMS failed silently" }));
  } else {
    const text = `${firstName} ultima chamada - a tua ref expira em breve: Entidade ${entity} | Ref ${reference} | ${amount} Kz. Paga agora.`;
    return sendSms(phone, text).catch(() => ({ success: false, reason: "SMS failed silently" }));
  }
}
