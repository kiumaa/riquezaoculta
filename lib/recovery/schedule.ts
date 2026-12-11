import type { CheckoutRecord } from "@/lib/types";

export type RecoveryStep = "m10" | "h2";

const MIN = 60_000;
const HOUR = 60 * MIN;
// Luanda = UTC+1, sem horário de verão.
const LUANDA_OFFSET_MS = HOUR;
const QUIET_FROM_HOUR = 23;
const QUIET_UNTIL_HOUR = 7;

const M10_AFTER = 10 * MIN;
const M10_UNTIL = 12 * HOUR;
const H2_AFTER = 120 * MIN;
const H2_UNTIL = 24 * HOUR;
const H2_MIN_GAP_AFTER_M10 = 90 * MIN;

/** Das 23h00 às 07h00, hora de Luanda. */
export function isQuietHours(now: Date): boolean {
  const hour = new Date(now.getTime() + LUANDA_OFFSET_MS).getUTCHours();
  return hour >= QUIET_FROM_HOUR || hour < QUIET_UNTIL_HOUR;
}

/**
 * Passo de recuperação devido agora, ou null. Nas horas de silêncio devolve sempre null:
 * uma mensagem devida durante a noite sai na primeira execução depois das 07h00.
 */
export function pickRecoveryStep(c: { createdAt: Date; now: Date; sentM10At?: Date; sentH2At?: Date }): RecoveryStep | null {
  if (isQuietHours(c.now)) return null;
  const age = c.now.getTime() - c.createdAt.getTime();

  if (!c.sentM10At) {
    return age >= M10_AFTER && age < M10_UNTIL ? "m10" : null;
  }

  if (
    !c.sentH2At &&
    age >= H2_AFTER &&
    age < H2_UNTIL &&
    c.now.getTime() - c.sentM10At.getTime() >= H2_MIN_GAP_AFTER_M10
  ) {
    return "h2";
  }
  return null;
}

type RecoveryMarks = { m10?: unknown; h2?: unknown };

/** Marcas `providerPayload.recovery` cruas do checkout. */
export function recoveryMarks(c: CheckoutRecord): RecoveryMarks {
  const p = c.providerPayload;
  const r = p && typeof p === "object" ? (p as { recovery?: unknown }).recovery : undefined;
  return r && typeof r === "object" ? (r as RecoveryMarks) : {};
}

/** undefined = não enviado; null = marca presente mas ilegível (estado duvidoso → não enviar). */
function parseMark(v: unknown): Date | undefined | null {
  if (v === undefined || v === null) return undefined;
  const d = typeof v === "string" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

/** Datas de envio m10/h2 do checkout, ou null se alguma marca (ou a data de criação) for ilegível. */
export function recoveryState(c: CheckoutRecord): { createdAt: Date; sentM10At?: Date; sentH2At?: Date } | null {
  const marks = recoveryMarks(c);
  const sentM10At = parseMark(marks.m10);
  const sentH2At = parseMark(marks.h2);
  const createdAt = new Date(c.createdAt);
  if (sentM10At === null || sentH2At === null || Number.isNaN(createdAt.getTime())) return null;
  return { createdAt, sentM10At, sentH2At };
}

/** Passo de recuperação devido agora para este checkout (null se nenhum ou estado ilegível). */
export function dueRecoveryStep(c: CheckoutRecord, now: Date): RecoveryStep | null {
  const state = recoveryState(c);
  return state ? pickRecoveryStep({ ...state, now }) : null;
}
