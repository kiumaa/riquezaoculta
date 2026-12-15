import { env } from "@/lib/env";
import { logError } from "@/lib/logger";
import { normalizePhone } from "@/lib/phone";
import { sendWhatsAppMessage } from "@/lib/whatsapp";

/**
 * Canal WhatsApp trocável, por esta ordem:
 *  1. Central de WhatsApp do Kiúma (`WHATSAPP_CENTRAL_KEY`): fila e ritmo próprios, `POST /mensagens`.
 *     Serve confirmações de compra e códigos de acesso (avisos de quem está à espera). Não serve a
 *     recuperação de carrinhos: a doc da Central reserva `/mensagens` a esse tipo de avisos e pede
 *     consentimento para o resto, por isso `isBaileysConfigured()` fica falso e a recuperação não sai.
 *  2. Baileys (serviço do Kiúma, com fila e ritmo próprios) quando `BAILEYS_API_URL` está configurado;
 *  3. senão o OpenWA actual.
 *
 * Com o Baileys configurado mas a falhar NÃO há fallback para o OpenWA: um timeout pode ter
 * ficado na fila do Baileys, e enviar também pelo OpenWA daria mensagem dupla. A repetição
 * pelo Baileys é idempotente (o serviço ignora um `dedupeKey` repetido).
 *
 * Nunca regista a chave nem o texto da mensagem — só a dedupeKey (`<ref>:<passo>`) e o canal.
 */

export type ChannelName = "central" | "baileys" | "openwa";
export type SendResult = { ok: boolean; channel: ChannelName; queued: boolean; error?: string };

const TIMEOUT_MS = 5000;
// A doc da Central recomenda 10 s; a confirmação corre em segundo plano, por isso cabe.
const CENTRAL_TIMEOUT_MS = 8000;
const CENTRAL_DEFAULT_URL = "https://suporte.srv1579312.hstgr.cloud/api/v1";

export function centralConfig(): { base: string; key: string } | null {
  const key = env.WHATSAPP_CENTRAL_KEY;
  if (!key) return null;
  return { base: (env.WHATSAPP_CENTRAL_URL || CENTRAL_DEFAULT_URL).replace(/\/+$/, ""), key };
}

/** O `id` da Central impede o mesmo envio duas vezes em 7 dias: usa a dedupeKey (até 120 caracteres). */
function centralId(dedupeKey: string): string {
  return dedupeKey.replace(/[^A-Za-z0-9._:-]/g, "-").slice(0, 120);
}

/** Recuperação tardia não deve chegar depois de o cliente ter pago; a confirmação mantém as 24 h da Central. */
function centralExpiryMinutes(dedupeKey: string): number | undefined {
  if (dedupeKey.endsWith(":m10")) return 30;
  if (dedupeKey.endsWith(":h2")) return 60;
  // Follow-up manual: se ficar à espera de quota, não deve chegar no dia seguinte já fora de contexto.
  if (dedupeKey.startsWith("followup:")) return 720;
  return undefined;
}

function baileysBase(): string | null {
  const url = env.BAILEYS_API_URL;
  return url ? url.replace(/\/+$/, "") : null;
}

/** Recuperação só sai pelo Baileys (fila + ritmo anti-banimento); sem ele não há envios de recuperação. */
export function isBaileysConfigured(): boolean {
  return baileysBase() !== null && centralConfig() === null;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.name === "TimeoutError" ? "timeout" : error.message.slice(0, 200);
  return "erro de rede";
}

async function sendViaCentral(
  central: { base: string; key: string },
  m: { phone: string; text: string; dedupeKey: string }
): Promise<SendResult> {
  try {
    const res = await fetch(`${central.base}/mensagens`, {
      method: "POST",
      headers: { Authorization: `Bearer ${central.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        telefone: normalizePhone(m.phone),
        texto: m.text,
        id: centralId(m.dedupeKey),
        expira_em_min: centralExpiryMinutes(m.dedupeKey)
      }),
      signal: AbortSignal.timeout(CENTRAL_TIMEOUT_MS)
    });
    if (res.status === 200 || res.status === 202) {
      // Limite diário de contactos novos atingido: a Central guarda a mensagem para amanhã. Conta como
      // falha para o SMS de reserva levar o acesso já.
      const ok = (await res.json().catch(() => null)) as { estado?: unknown } | null;
      if (ok?.estado === "sem_quota") {
        logError("RecoveryChannel", `Central sem quota para ${m.dedupeKey}`, "sem_quota");
        return { ok: false, channel: "central", queued: false, error: "sem_quota" };
      }
      return { ok: true, channel: "central", queued: true };
    }
    // O `codigo` da Central (ex.: telefone_invalido, nao_contactar, demasiados_pedidos) ajuda no admin.
    const body = (await res.json().catch(() => null)) as { codigo?: unknown } | null;
    const codigo = typeof body?.codigo === "string" ? ` ${body.codigo.slice(0, 40)}` : "";
    const error = `HTTP ${res.status}${codigo}`;
    logError("RecoveryChannel", `Central recusou ${m.dedupeKey} (central)`, error);
    return { ok: false, channel: "central", queued: false, error };
  } catch (e) {
    const error = errorMessage(e);
    logError("RecoveryChannel", `Falha ao enviar ${m.dedupeKey} (central)`, error);
    return { ok: false, channel: "central", queued: false, error };
  }
}

export async function sendMessage(m: { phone: string; text: string; dedupeKey: string }): Promise<SendResult> {
  const central = centralConfig();
  if (central) return sendViaCentral(central, m);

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
  const central = centralConfig();
  if (central) {
    try {
      const res = await fetch(`${central.base}/estado`, {
        headers: { Accept: "application/json", Authorization: `Bearer ${central.key}` },
        signal: AbortSignal.timeout(CENTRAL_TIMEOUT_MS)
      });
      if (!res.ok) return { connected: false };
      const data = (await res.json().catch(() => null)) as { numero_ligado?: unknown } | null;
      return { connected: data?.numero_ligado === true };
    } catch {
      return { connected: false };
    }
  }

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
