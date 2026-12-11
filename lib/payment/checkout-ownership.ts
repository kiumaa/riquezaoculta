import { SignJWT, jwtVerify } from "jose";
import { getTokenSecret } from "@/lib/recovery/jwt-secret";

export const CHECKOUT_COOKIE = "ro_checkout";
const AUDIENCE = "ro-checkout";
const MAX_REFS = 5;

/** Cookie assinado com as references criadas por este browser (prova de posse para reutilização). */
export async function signOwnedRefs(refs: string[]): Promise<string> {
  const secret = getTokenSecret();
  if (!secret) throw new Error("JWT_SECRET em falta em produção — cookie de checkout indisponível");
  return new SignJWT({ refs: refs.slice(-MAX_REFS) })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("2h")
    .sign(secret);
}

export async function readOwnedRefs(token: string | undefined): Promise<string[]> {
  const secret = getTokenSecret();
  if (!token || !secret) return [];
  try {
    const { payload } = await jwtVerify(token, secret, { audience: AUDIENCE, algorithms: ["HS256"] });
    return Array.isArray(payload.refs) ? payload.refs.filter((r): r is string => typeof r === "string") : [];
  } catch {
    return [];
  }
}
