import { env } from "@/lib/env";
import { logError } from "@/lib/logger";
import { normalizePhone } from "@/lib/phone";
import { sendWhatsAppMessage } from "@/lib/whatsapp";

/**
 * Canal WhatsApp trocável: Baileys (serviço do Kiúma, com fila e ritmo próprios) quando
 * `BAILEYS_API_URL` está configurado; senão o OpenWA actual.
 *
 * Com o Baileys configurado mas a falhar NÃO há fallback para o OpenWA: um timeout pode ter
 * ficado na fila do Baileys, e enviar também pelo OpenWA daria mensagem dupla. A repetição
 * pelo Baileys é idempotente (o serviço ignora um `dedupeKey` repetido).
 *
 * Nunca regista a chave nem o texto da mensagem — só a dedupeKey (`<ref>:<passo>`) e o canal.
 */

export type ChannelName = "baileys" | "openwa";
export type SendResult = { ok: boolean; channel: ChannelName; queued: boolean; error?: string };

const TIMEOUT_MS = 5000;

function baileysBase(): string | null {
  const url = env.BAILEYS_API_URL;
  return url ? url.replace(/\/+$/, "") : null;
}

/** Recuperação só sai pelo Baileys (fila + ritmo anti-banimento); sem ele não há envios de recuperação. */
export function isBaileysConfigured(): boolean {
  return baileysBase() !== null;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.name === "TimeoutError" ? "timeout" : error.message.slice(0, 200);
  return "erro de rede";
}

export async function sendMessage(m: { phone: string; text: string; dedupeKey: string }): Promise<SendResult> {
  const base = baileysBase();

  if (!base) {
    const r = await sendWhatsAppMessage(m.phone, m.text);
    return r.ok
      ? { ok: true, channel: "openwa", queued: false }
      : { ok: false, channel: "openwa", queued: false, error: r.reason ?? "OpenWA falhou" };
  }

  const key = env.BAILEYS_API_KEY;
  if (!key) {
    logError("RecoveryChannel", `BAILEYS_API_KEY em falta — ${m.dedupeKey} não enviado (baileys)`);
    return { ok: false, channel: "baileys", queued: false, error: "BAILEYS_API_KEY em falta" };
  }

  try {
    const res = await fetch(`${base}/send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ to: normalizePhone(m.phone), text: m.text, dedupeKey: m.dedupeKey }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (res.status === 200 || res.status === 202) {
      return { ok: true, channel: "baileys", queued: true };
    }
    const error = `HTTP ${res.status}`;
    logError("RecoveryChannel", `Baileys recusou ${m.dedupeKey} (baileys)`, error);
    return { ok: false, channel: "baileys", queued: false, error };
  } catch (e) {
    const error = errorMessage(e);
    logError("RecoveryChannel", `Falha ao enviar ${m.dedupeKey} (baileys)`, error);
    return { ok: false, channel: "baileys", queued: false, error };
  }
}

/**
 * `null` só sem Baileys configurado. Com Baileys é fail-closed: `true` apenas se o serviço
 * responde 2xx com `connected: true`; qualquer outra coisa (erro, corpo inválido) → `false`.
 */
export async function channelHealth(): Promise<{ connected: boolean | null }> {
  const base = baileysBase();
  if (!base) return { connected: null };

  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (env.BAILEYS_API_KEY) headers.Authorization = `Bearer ${env.BAILEYS_API_KEY}`;
    const res = await fetch(`${base}/health`, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return { connected: false };
    const data = (await res.json().catch(() => null)) as { connected?: unknown } | null;
    return { connected: data?.connected === true };
  } catch {
    return { connected: false };
  }
}
