import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { sendAccessCode } from "@/lib/communication-service";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { getTokenSecret } from "@/lib/recovery/jwt-secret";
import { findLatestPaidCheckoutByPhone, insertFunnelEventStrict, listFunnelEvents } from "@/lib/storage";

/**
 * "Já compraste? Recupera o teu acesso" com código de 6 dígitos.
 * 1) a pessoa escreve o número; se tiver compra paga, chega-lhe um código por WhatsApp (ou SMS);
 * 2) escreve o código e a entrega abre na página.
 * Só quem tem o telemóvel da compra entra. Os limites vivem na tabela de eventos (partilhada
 * por todas as instâncias): o código guarda-se só como HMAC, nunca em claro.
 */
export const CODE_TTL_MS = 10 * 60_000;
export const MAX_REQUESTS_PER_PHONE_HOUR = 5;
/** Teto de códigos enviados por hora no site todo (custo de SMS). Só conta envios reais. */
export const MAX_CODES_GLOBAL_HOUR = 200;
export const MAX_ATTEMPTS_PER_CODE = 5;
const HOUR = 60 * 60_000;

export type RegisterOutcome = "invalid_phone" | "rate_limited" | "unavailable" | "accepted";
export type DeliverOutcome = "not_found" | "throttled" | "sent" | "send_failed";
export type VerifyOutcome =
  | { status: "invalid" }
  | { status: "unavailable" }
  | { status: "expired" }
  | { status: "locked" }
  | { status: "wrong"; attemptsLeft: number }
  | { status: "ok"; reference: string };

type CodeMeta = { nonce: string; hash: string };

function hashCode(code: string, nonce: string, secret: Uint8Array): string {
  return createHmac("sha256", secret).update(`${nonce}:${code}`).digest("hex");
}

export function generateCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/**
 * Passo 1a (antes de responder): valida e conta o pedido. Não toca na compra, por isso a
 * resposta e o tempo de resposta são iguais haja ou não compra com este número.
 * Regista primeiro e conta depois: pedidos em simultâneo não passam o limite.
 */
export async function registerCodeRequest(rawPhone: string, now = Date.now()): Promise<RegisterOutcome> {
  if (!isValidPhone(rawPhone)) return "invalid_phone";
  if (!getTokenSecret()) return "unavailable";
  const phone = normalizePhone(rawPhone);
  await insertFunnelEventStrict({ event: "access_code_request", phone });
  const mine = await listFunnelEvents({
    event: "access_code_request",
    phone,
    since: new Date(now - HOUR),
    limit: MAX_REQUESTS_PER_PHONE_HOUR + 1
  });
  return mine.length > MAX_REQUESTS_PER_PHONE_HOUR ? "rate_limited" : "accepted";
}

/** Passo 1b (depois de responder): se o número tiver compra paga, gera e envia o código. */
export async function deliverAccessCode(rawPhone: string, now = Date.now(), makeCode = generateCode): Promise<DeliverOutcome> {
  const phone = normalizePhone(rawPhone);
  const secret = getTokenSecret();
  const checkout = secret ? await findLatestPaidCheckoutByPhone(phone) : null;
  if (!secret || !checkout) return "not_found";

  const sentLastHour = await listFunnelEvents({ event: "access_code_sent", since: new Date(now - HOUR), limit: MAX_CODES_GLOBAL_HOUR });
  if (sentLastHour.length >= MAX_CODES_GLOBAL_HOUR) return "throttled";

  const code = makeCode();
  const nonce = randomBytes(16).toString("hex");
  const meta: CodeMeta = { nonce, hash: hashCode(code, nonce, secret) };
  // Regista antes de enviar: um código só existe se ficou contado.
  await insertFunnelEventStrict({ event: "access_code_sent", phone, reference: checkout.reference, meta });

  // Só em desenvolvimento (sem WhatsApp/SMS ligados), para se poder testar o fluxo.
  if (process.env.NODE_ENV === "development") console.info("[acesso/codigo] código de teste:", code);
  const ok = await sendAccessCode(checkout.phone, code, { reference: checkout.reference, trigger: "manual" });
  return ok ? "sent" : "send_failed";
}

/**
 * Passo 2: confere o código. A tentativa fica registada ANTES de comparar e só depois se
 * contam as tentativas, por isso pedidos em simultâneo nunca passam das 5 por código.
 */
export async function verifyAccessCode(rawPhone: string, rawCode: string, now = Date.now()): Promise<VerifyOutcome> {
  const code = rawCode.replace(/\D/g, "");
  if (!isValidPhone(rawPhone) || code.length !== 6) return { status: "invalid" };
  const phone = normalizePhone(rawPhone);
  const secret = getTokenSecret();
  if (!secret) return { status: "unavailable" };

  const [latest] = await listFunnelEvents({ event: "access_code_sent", phone, since: new Date(now - CODE_TTL_MS), limit: 1 });
  const meta = latest?.meta as Partial<CodeMeta> | undefined;
  if (!latest?.reference || !meta?.nonce || !meta.hash) return { status: "expired" };

  const issuedAt = new Date(latest.createdAt);
  const used = await listFunnelEvents({ event: "access_code_used", phone, since: issuedAt, limit: 1 });
  if (used.length) return { status: "expired" };

  await insertFunnelEventStrict({ event: "access_code_attempt", phone });
  const attempts = await listFunnelEvents({ event: "access_code_attempt", phone, since: issuedAt, limit: MAX_ATTEMPTS_PER_CODE + 1 });
  if (attempts.length > MAX_ATTEMPTS_PER_CODE) return { status: "locked" };

  const expected = Buffer.from(meta.hash, "hex");
  const given = Buffer.from(hashCode(code, meta.nonce, secret), "hex");
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { status: "wrong", attemptsLeft: MAX_ATTEMPTS_PER_CODE - attempts.length };
  }

  await insertFunnelEventStrict({ event: "access_code_used", phone, reference: latest.reference });
  return { status: "ok", reference: latest.reference };
}
