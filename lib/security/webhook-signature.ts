import crypto from "crypto";

// PayKB / KB Agency assinam o corpo bruto com HMAC-SHA256 em hex, no header
// X-KB-Signature ou X-PayKB-Signature, por vezes com o prefixo "sha256=".
// Ref: https://pay.kbagency.me/docs → Webhooks → Validação de Assinatura.
export function verifyWebhookSignature(
  rawBody: string,
  secret: string,
  receivedSignature: string | null
): boolean {
  if (!receivedSignature || !secret) return false;

  const received = receivedSignature
    .trim()
    .replace(/^sha256=/i, "")
    .toLowerCase();

  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");

  const a = Buffer.from(expected);
  const b = Buffer.from(received);

  if (a.length !== b.length) return false;

  return crypto.timingSafeEqual(a, b);
}

// Aceita a assinatura se corresponder a qualquer um dos secrets (ignora vazios).
export function verifyWithAnySecret(
  rawBody: string,
  secrets: (string | undefined)[],
  receivedSignature: string | null
): boolean {
  let valid = false;
  for (const secret of secrets) {
    if (secret && verifyWebhookSignature(rawBody, secret, receivedSignature)) valid = true;
  }
  return valid;
}
