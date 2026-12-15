import { logError } from "@/lib/logger";
import { centralConfig } from "@/lib/messaging/recovery-channel";
import { safeFirstName } from "@/lib/messaging/names";
import { normalizePhone } from "@/lib/phone";

/**
 * Avisos à Central de WhatsApp (`POST /eventos`). A Central decide o resto pelas automações do painel:
 * `compra_a_meio` começa a "Compra a meio" (só com `aceitou: true`), `comprou` pára-a.
 * Sem automação ligada no painel, o aviso fica registado e nada é enviado à pessoa.
 * Nunca regista o telefone nem a chave: só o evento, o `id` e o código de resposta.
 */

const TIMEOUT_MS = 8000;

export type CentralEvent = {
  evento: "compra_a_meio" | "comprou";
  telefone: string;
  nome?: string;
  /** Obrigatório (true) nos eventos que iniciam mensagens. */
  aceitou?: boolean;
  dados?: Record<string, string | number>;
  /** Protege contra repetições: o mesmo evento com o mesmo id em 7 dias não faz nada. */
  id: string;
};

/** true = a Central aceitou (2xx). Sem a Central configurada não faz nada e devolve false. */
export async function sendCentralEvent(e: CentralEvent): Promise<boolean> {
  const central = centralConfig();
  if (!central) return false;
  // O nome vem do formulário e vai numa mensagem do número da empresa: só letras, sem links nem números.
  const firstName = e.nome ? safeFirstName(e.nome) : "";
  try {
    const res = await fetch(`${central.base}/eventos`, {
      method: "POST",
      headers: { Authorization: `Bearer ${central.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        evento: e.evento,
        telefone: normalizePhone(e.telefone),
        ...(firstName ? { nome: firstName } : {}),
        ...(e.aceitou ? { aceitou: true } : {}),
        ...(e.dados ? { dados: e.dados } : {}),
        id: e.id.replace(/[^A-Za-z0-9._:-]/g, "-").slice(0, 120)
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (res.ok) return true;
    const body = (await res.json().catch(() => null)) as { codigo?: unknown } | null;
    const codigo = typeof body?.codigo === "string" ? ` ${body.codigo.slice(0, 40)}` : "";
    logError("CentralEvents", `Central recusou ${e.evento} ${e.id}`, `HTTP ${res.status}${codigo}`);
    return false;
  } catch (err) {
    const reason = err instanceof Error ? (err.name === "TimeoutError" ? "timeout" : err.message.slice(0, 200)) : "erro de rede";
    logError("CentralEvents", `Falha ao avisar ${e.evento} ${e.id}`, reason);
    return false;
  }
}
