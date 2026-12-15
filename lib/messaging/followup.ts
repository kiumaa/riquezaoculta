import type { CheckoutStatus } from "@/lib/types";
import { safeFirstName } from "@/lib/messaging/names";

/**
 * Follow-up manual por WhatsApp, enviado do admin pela Central (`POST /mensagens`).
 *
 * A doc da Central reserva as mensagens diretas a avisos que a pessoa espera: mensagens não pedidas
 * levam o WhatsApp a bloquear o número. Por isso as regras são apertadas:
 *  - só compras por pagar (`pending` ou `failed`) e de quem não pagou entretanto;
 *  - nunca a quem pediu para não receber;
 *  - no máximo um follow-up por número por dia (de Luanda);
 *  - sem a caixa de consentimento marcada, um único follow-up em 30 dias.
 */

export const FOLLOWUP_TEXT_MIN = 10;
export const FOLLOWUP_TEXT_MAX = 1000;
/** Janela em que se procuram follow-ups anteriores (a regra "só um" sem consentimento). */
export const FOLLOWUP_HISTORY_DAYS = 30;
/** Compras mais antigas do que isto já não recebem follow-up: o link de retoma vale 7 dias. */
export const FOLLOWUP_MAX_AGE_DAYS = 7;

export type FollowupBlockCode = "estado" | "pago" | "bloqueado" | "optout_desconhecido" | "hoje" | "sem_consentimento" | "antiga";
export type FollowupBlock = { code: FollowupBlockCode; message: string };

/** Dia de calendário em Luanda (UTC+1, sem hora de verão), como AAAA-MM-DD. */
export function luandaDay(t: Date): string {
  return new Date(t.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** A pessoa marcou a caixa de consentimento do WhatsApp neste checkout. */
export function hasWhatsappConsent(providerPayload: unknown): boolean {
  if (!providerPayload || typeof providerPayload !== "object") return false;
  const c = (providerPayload as { whatsappConsent?: unknown }).whatsappConsent;
  return !!c && typeof c === "object" && (c as { aceitou?: unknown }).aceitou === true;
}

/** Porque não se pode enviar agora, ou null se pode. `previous` são os follow-ups já enviados a este número. */
export function followupBlock(i: {
  status: CheckoutStatus;
  createdAt: Date;
  paid: boolean;
  optOut: "opted_out" | "not_opted_out" | "unknown";
  consent: boolean;
  previous: Date[];
  now: Date;
}): FollowupBlock | null {
  if (i.status !== "pending" && i.status !== "failed") {
    return { code: "estado", message: "Esta compra já não está por pagar." };
  }
  if (i.paid) return { code: "pago", message: "Esta pessoa já pagou." };
  if (i.now.getTime() - i.createdAt.getTime() > FOLLOWUP_MAX_AGE_DAYS * 24 * 60 * 60 * 1000) {
    return { code: "antiga", message: `Compra com mais de ${FOLLOWUP_MAX_AGE_DAYS} dias: o link de retoma já não vale.` };
  }
  if (i.optOut === "opted_out") return { code: "bloqueado", message: "Pediu para não receber mensagens." };
  if (i.optOut === "unknown") {
    return { code: "optout_desconhecido", message: "Não foi possível confirmar se pediu para não receber. Tenta de novo." };
  }
  const today = luandaDay(i.now);
  if (i.previous.some(d => luandaDay(d) === today)) {
    return { code: "hoje", message: "Já recebeu um follow-up hoje. Tenta amanhã." };
  }
  if (!i.consent && i.previous.length > 0) {
    return { code: "sem_consentimento", message: "Não aceitou mensagens no WhatsApp e já recebeu o seu follow-up." };
  }
  return null;
}

/** Texto proposto. O admin pode editá-lo antes de enviar. */
export function followupText(name: string, productName: string, link: string): string {
  const first = safeFirstName(name);
  const greeting = first ? `Olá ${first}` : "Olá";
  return (
    `${greeting}, aqui é da equipa Riqueza Oculta. Vi que o pagamento do ${productName} ficou a meio. ` +
    `Se deu algum problema ou tens alguma dúvida, responde a esta mensagem. Para terminar, toca aqui: ${link}`
  );
}

export type FollowupSendState = "na_fila" | "sem_quota" | "nao_contactar" | "erro";

/** Traduz o resultado do canal (ver `sendMessage`) numa frase para o admin. */
export function describeFollowupResult(r: { ok: boolean; error?: string }): { state: FollowupSendState; message: string } {
  if (r.ok) return { state: "na_fila", message: "Enviado para a fila da Central. Sai nos próximos minutos." };
  const e = r.error ?? "";
  if (e === "sem_quota") {
    return {
      state: "sem_quota",
      message: "Os contactos novos de hoje acabaram. A Central guarda a mensagem e envia quando houver quota (até 12 h)."
    };
  }
  if (e.includes("nao_contactar")) {
    return { state: "nao_contactar", message: "A Central diz que este número não tem WhatsApp ou não pode ser contactado." };
  }
  if (e.includes("telefone_invalido")) return { state: "erro", message: "O número não é válido." };
  if (e.includes("sem_numero")) return { state: "erro", message: "A Central não tem nenhum número de WhatsApp ligado." };
  if (e.startsWith("HTTP 429")) return { state: "erro", message: "Demasiados pedidos à Central. Tenta daqui a um minuto." };
  return { state: "erro", message: `A Central não aceitou o envio (${e || "sem resposta"}).` };
}
