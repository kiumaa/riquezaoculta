/** Percentagem face à etapa anterior; "—" quando a anterior tem 0 visitantes. */
export function stepPercent(visitors: number, previous: number): string {
  if (previous <= 0) return "—";
  return `${Math.round((visitors / previous) * 100)}%`;
}
