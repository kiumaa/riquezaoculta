import { env, isProd } from "@/lib/env";
import { logError } from "@/lib/logger";

// ── PayKB v1 · Checkout modal oficial da KB Agency ───────────────────────────
//   POST /api/v1/charge            (checkout_type: "modal")
//   GET  /api/v1/status/{reference}
// Auth: Authorization: Bearer <PAYKB_SECRET_KEY>. O header nunca é registado nos logs.
const PAYKB_BASE = "https://pay.kbagency.me/api/v1";

export type PaykbStatus = "paid" | "failed" | "pending";

function appUrl() {
  return (env.NEXT_PUBLIC_APP_URL || "https://riquezaoculta.vercel.app").replace(/\/+$/, "");
}

const PAID = new Set(["paid", "success", "succeeded", "completed", "confirmed"]);
const FAILED = new Set(["failed", "expired", "cancelled", "canceled", "rejected"]);

function asRecord(v: unknown): Record<string, unknown> | undefined {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
}

function parseAmount(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

// Lê status / paid / is_paid / amount, na raiz ou dentro de `data`.
export function normalizePaykbStatus(raw: unknown): { status: PaykbStatus; amount: number | null } {
  const root = asRecord(raw) ?? {};
  const layers = [root, asRecord(root.data)].filter((l): l is Record<string, unknown> => !!l);

  let status: PaykbStatus = "pending";
  for (const l of layers) {
    const s = typeof l.status === "string" ? l.status.toLowerCase() : "";
    if (l.paid === true || l.is_paid === true || PAID.has(s)) {
      status = "paid";
      break;
    }
    if (FAILED.has(s)) status = "failed";
  }

  let amount: number | null = null;
  for (const l of layers) {
    amount = parseAmount(l.amount);
    if (amount !== null) break;
  }

  return { status, amount };
}

async function readJson(res: Response, label: string): Promise<{ data: unknown; text: string }> {
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${label} failed: ${res.status} ${text.slice(0, 300)}`);
  }
  try {
    return { data: JSON.parse(text), text };
  } catch {
    throw new Error(`${label} non-JSON: ${text.slice(0, 150)}`);
  }
}

// Tempo máximo de cada tentativa de criar a cobrança (ms). A primeira é mais folgada porque a PayKB
// cria a sessão no motor WiPay; a segunda só repete a mesma chave de idempotência.
const CREATE_ATTEMPTS_MS = [14_000, 10_000];

/** Repete só falhas de tempo/rede e erros 5xx/429; um 4xx (pedido recusado) repetido daria o mesmo. */
function isRetryable(error: unknown): boolean {
  if (!(error instanceof Error)) return true;
  if (error.name === "AbortError" || error.name === "TimeoutError" || error.name === "TypeError") return true;
  const status = /failed: (\d{3})/.exec(error.message)?.[1];
  if (status) return status === "429" || status.startsWith("5");
  return false;
}

export type ModalChargeInput = {
  amount: number;
  reference: string;
  description: string;
};

export type ModalChargeOutput = {
  mode: "live" | "simulated";
  modalUrl: string;
  raw: unknown;
};

export async function createModalCharge(input: ModalChargeInput): Promise<ModalChargeOutput> {
  const key = env.PAYKB_SECRET_KEY;

  if (!key) {
    // Em produção, NUNCA fingir sucesso: sem chave não há cobrança real.
    if (isProd) {
      throw new Error("PAYKB_SECRET_KEY em falta em produção — pagamento modal indisponível");
    }
    return {
      mode: "simulated",
      modalUrl: `/checkout/simulado?ref=${encodeURIComponent(input.reference)}`,
      raw: { reason: "PAYKB_SECRET_KEY missing" }
    };
  }

  const returnUrl = `${appUrl()}/checkout/pagamento?success=true&ref=${encodeURIComponent(input.reference)}`;
  const body = JSON.stringify({
    amount: input.amount,
    currency: "AOA",
    reference: input.reference,
    checkout_type: "modal",
    description: input.description,
    // O checkout só trata o regresso com success=true (verifica o estado; nunca confia no redirect).
    // A doc PayKB v1 chama-lhe `redirect_url`; `return_url` fica por compatibilidade com o que já está em produção.
    redirect_url: returnUrl,
    return_url: returnUrl,
    webhook_url: `${appUrl()}/api/webhooks/kbagency`
  });

  // Duas tentativas com a MESMA Idempotency-Key (= reference): se a primeira criou a cobrança mas a
  // resposta demorou, a segunda devolve a mesma cobrança em vez de criar outra. Em produção a criação
  // chegou a passar os 12 s antigos (AbortError em ~9% das cobranças). Soma 24 s: cabe nos 30 s da rota.
  let lastError: unknown;
  for (let attempt = 0; attempt < CREATE_ATTEMPTS_MS.length; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), CREATE_ATTEMPTS_MS[attempt]);
    try {
      const res = await fetch(`${PAYKB_BASE}/charge`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          Accept: "application/json",
          "Idempotency-Key": input.reference
        },
        body,
        signal: controller.signal
      });

      const { data, text } = await readJson(res, "PayKB charge");
      const rec = asRecord(data) ?? {};
      const nested = asRecord(rec.data) ?? {};
      const url = [rec.modal_url, rec.iframe_url, rec.checkout_url, nested.modal_url, nested.iframe_url, nested.checkout_url]
        .find((v): v is string => typeof v === "string" && v.length > 0);
      if (!url) {
        throw new Error(`PayKB charge unexpected response: ${text.slice(0, 300)}`);
      }

      return { mode: "live", modalUrl: url, raw: data };
    } catch (error) {
      lastError = error;
      const retry = attempt < CREATE_ATTEMPTS_MS.length - 1 && isRetryable(error);
      logError(
        "Payment",
        `Failed to create PayKB modal charge for ${input.reference} (tentativa ${attempt + 1}/${CREATE_ATTEMPTS_MS.length}${retry ? ", a repetir" : ""})`,
        error
      );
      if (!retry) throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError;
}

const STATUS_TIMEOUT_MS = 12_000;

/** `timeoutMs` (por defeito 12 s): o cron usa menos para caber no orçamento de 30 s. */
export async function getPaykbStatus(reference: string, opts: { timeoutMs?: number } = {}): Promise<{
  mode: "live" | "simulated";
  status: PaykbStatus;
  amount: number | null;
  raw: unknown;
}> {
  const key = env.PAYKB_SECRET_KEY;

  if (!key) {
    return { mode: "simulated", status: "pending", amount: null, raw: { reason: "PAYKB_SECRET_KEY missing" } };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), opts.timeoutMs ?? STATUS_TIMEOUT_MS);

  try {
    const res = await fetch(`${PAYKB_BASE}/status/${encodeURIComponent(reference)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      signal: controller.signal
    });
    const { data } = await readJson(res, "PayKB status");
    return { mode: "live", ...normalizePaykbStatus(data), raw: data };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    logError("Payment", `Failed to check PayKB status for ${reference}`, error);
    return { mode: "live", status: "pending", amount: null, raw: { error: msg } };
  } finally {
    clearTimeout(timeout);
  }
}
