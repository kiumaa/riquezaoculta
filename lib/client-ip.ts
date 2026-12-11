import type { NextRequest } from "next/server";

/** IP do cliente pelo cabeçalho que a Vercel escreve (o primeiro X-Forwarded-For é controlado pelo cliente). */
export function clientIp(req: NextRequest): string {
  return req.headers.get("x-real-ip") || req.headers.get("x-vercel-forwarded-for") || "local";
}
