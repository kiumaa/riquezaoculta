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
