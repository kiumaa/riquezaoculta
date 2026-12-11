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
export const MAX_REQUESTS_GLOBAL_HOUR = 300;
export const MAX_ATTEMPTS_PER_CODE = 5;
const HOUR = 60 * 60_000;

export type RequestOutcome = "invalid_phone" | "rate_limited" | "unavailable" | "not_found" | "sent" | "send_failed";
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

export async function requestAccessCode(rawPhone: string, now = Date.now(), makeCode = generateCode): Promise<RequestOutcome> {
  if (!isValidPhone(rawPhone)) return "invalid_phone";
  const phone = normalizePhone(rawPhone);
  const secret = getTokenSecret();
  if (!secret) return "unavailable";

  // Limites antes de procurar a compra: a resposta não depende de haver compra.
  const hourAgo = new Date(now - HOUR);
  const [mine, all] = await Promise.all([
    listFunnelEvents({ event: "access_code_request", phone, since: hourAgo, limit: MAX_REQUESTS_PER_PHONE_HOUR }),
    listFunnelEvents({ event: "access_code_request", since: hourAgo, limit: MAX_REQUESTS_GLOBAL_HOUR })
  ]);
  if (mine.length >= MAX_REQUESTS_PER_PHONE_HOUR || all.length >= MAX_REQUESTS_GLOBAL_HOUR) return "rate_limited";
  await insertFunnelEventStrict({ event: "access_code_request", phone });

  const checkout = await findLatestPaidCheckoutByPhone(phone);
  if (!checkout) return "not_found";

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
  const [used, fails] = await Promise.all([
    listFunnelEvents({ event: "access_code_used", phone, since: issuedAt, limit: 1 }),
    listFunnelEvents({ event: "access_code_fail", phone, since: issuedAt, limit: MAX_ATTEMPTS_PER_CODE })
  ]);
  if (used.length) return { status: "expired" };
  if (fails.length >= MAX_ATTEMPTS_PER_CODE) return { status: "locked" };

  const expected = Buffer.from(meta.hash, "hex");
  const given = Buffer.from(hashCode(code, meta.nonce, secret), "hex");
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    await insertFunnelEventStrict({ event: "access_code_fail", phone });
    return { status: "wrong", attemptsLeft: Math.max(0, MAX_ATTEMPTS_PER_CODE - fails.length - 1) };
  }

  await insertFunnelEventStrict({ event: "access_code_used", phone, reference: latest.reference });
  return { status: "ok", reference: latest.reference };
}
