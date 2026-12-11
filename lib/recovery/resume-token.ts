import { SignJWT, jwtVerify } from "jose";

// Audience própria: um token de sessão admin (mesmo JWT_SECRET) nunca é aceite aqui, nem vice-versa.
const AUDIENCE = "ro-resume";

function getSecret(): Uint8Array | null {
  const secret = process.env.JWT_SECRET;
  if (secret) return new TextEncoder().encode(secret);
  // Em produção nunca há segredo de fallback.
  if (process.env.NODE_ENV === "production") return null;
  return new TextEncoder().encode("fallback-secret-for-dev-only");
}

export async function signResumeToken(ref: string): Promise<string> {
  const secret = getSecret();
  if (!secret) throw new Error("JWT_SECRET em falta em produção — resume token indisponível");
  return new SignJWT({ ref })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secret);
}

export async function verifyResumeToken(token: string): Promise<string | null> {
  const secret = getSecret();
  if (!secret) return null;
  try {
    const { payload } = await jwtVerify(token, secret, { audience: AUDIENCE, algorithms: ["HS256"] });
    return typeof payload.ref === "string" && payload.ref ? payload.ref : null;
  } catch {
    return null;
  }
}
