import { SignJWT, jwtVerify } from "jose";
import { getTokenSecret } from "@/lib/recovery/jwt-secret";

// Audience própria: um token de sessão admin (mesmo JWT_SECRET) nunca é aceite aqui, nem vice-versa.
const AUDIENCE = "ro-resume";

export async function signResumeToken(ref: string): Promise<string> {
  const secret = getTokenSecret();
  if (!secret) throw new Error("JWT_SECRET em falta em produção — resume token indisponível");
  return new SignJWT({ ref })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secret);
}

export async function verifyResumeToken(token: string): Promise<string | null> {
  const secret = getTokenSecret();
  if (!secret) return null;
  try {
    const { payload } = await jwtVerify(token, secret, { audience: AUDIENCE, algorithms: ["HS256"] });
    return typeof payload.ref === "string" && payload.ref ? payload.ref : null;
  } catch {
    return null;
  }
}
