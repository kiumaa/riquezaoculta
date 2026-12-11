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

/** O botão aparece no segundo configurado ou quando o vídeo está bloqueado há 8 s. */
export function shouldShowCta(current: number, ctaSecond: number, stalledMs: number): boolean {
  return current >= ctaSecond || stalledMs >= STALL_LIMIT_MS;
}
