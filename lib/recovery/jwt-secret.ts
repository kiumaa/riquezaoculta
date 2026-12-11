// Segredo partilhado pelos tokens próprios (resume, checkout). Em produção nunca há fallback.
export function getTokenSecret(): Uint8Array | null {
  const secret = process.env.JWT_SECRET;
  if (secret) return new TextEncoder().encode(secret);
  if (process.env.NODE_ENV === "production") return null;
  return new TextEncoder().encode("fallback-secret-for-dev-only");
}
