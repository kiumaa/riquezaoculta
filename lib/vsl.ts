export type VslMilestone = "vsl_25" | "vsl_50" | "vsl_75" | "vsl_complete";

const SLOW_TYPES = new Set(["slow-2g", "2g", "3g"]);
const MILESTONES: ReadonlyArray<readonly [VslMilestone, number]> = [
  ["vsl_25", 0.25],
  ["vsl_50", 0.5],
  ["vsl_75", 0.75],
  ["vsl_complete", 0.95]
];

export const STALL_LIMIT_MS = 8000;

/** SD em redes lentas ou com poupança de dados; HD no resto (incluindo sem `navigator.connection`, como no iOS Safari). */
export function pickVideoSource(
  conn: { effectiveType?: string; saveData?: boolean } | undefined,
  sources: { hd: string; sd: string }
): string {
  if (!conn) return sources.hd;
  if (conn.saveData === true) return sources.sd;
  if (conn.effectiveType && SLOW_TYPES.has(conn.effectiveType)) return sources.sd;
  return sources.hd;
}

/** Marcos de progresso atingidos e ainda não enviados. */
export function progressMilestones(current: number, duration: number, alreadySent: Set<string>): VslMilestone[] {
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(current)) return [];
  const ratio = current / duration;
  return MILESTONES.filter(([name, at]) => ratio >= at && !alreadySent.has(name)).map(([name]) => name);
}

/**
 * Marcos a enviar no fim do vídeo: só os que o tempo REALMENTE visto atingiu.
 * Quem salta para o fim não conta como tendo visto 50% (nem 25/75/completo).
 */
export function endedMilestones(watched: number, duration: number, alreadySent: Set<string>): VslMilestone[] {
  return progressMilestones(watched, duration, alreadySent);
}

/** O botão aparece no segundo configurado ou quando o vídeo está bloqueado há 8 s. */
export function shouldShowCta(current: number, ctaSecond: number, stalledMs: number): boolean {
  return current >= ctaSecond || stalledMs >= STALL_LIMIT_MS;
}

/** Maior salto de `currentTime` entre dois `timeupdate` que ainda conta como visionamento contínuo. */
export const MAX_WATCH_STEP_S = 1.5;

/** Acumula tempo realmente visto: saltos (seek) e retrocessos não contam. */
export function advanceWatched(watched: number, lastT: number, t: number): { watched: number; lastT: number } {
  const d = t - lastT;
  return { watched: d >= 0 && d <= MAX_WATCH_STEP_S ? watched + d : watched, lastT: t };
}

/** Segundo efetivo do botão: nunca depois do fim do vídeo (duração conhecida). */
export function effectiveCtaSecond(ctaSecond: number, duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return ctaSecond;
  return Math.min(ctaSecond, Math.max(duration - 1, 0));
}

/**
 * Sem controlos não há como saltar, mas o sistema (notificação de média, teclado) pode tentar.
 * Devolve o segundo para onde o vídeo volta, ou `null` quando o salto é só a reprodução normal.
 */
export function seekRevertTarget(lastT: number, t: number): number | null {
  return Math.abs(t - lastT) > MAX_WATCH_STEP_S ? lastT : null;
}
