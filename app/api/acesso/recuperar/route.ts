import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { findAccessByPhone } from "@/lib/access-recovery";
import { logError } from "@/lib/logger";
import { consumeRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const schema = z.object({ phone: z.string().min(7).max(24) });

/** IP do cliente pelo cabeçalho que a Vercel escreve (não pelo primeiro X-Forwarded-For, que o cliente controla). */
function clientIp(req: NextRequest): string {
  return req.headers.get("x-real-ip") || req.headers.get("x-vercel-forwarded-for") || "local";
}

/** "Já compraste? Recupera o teu acesso": número com compra paga → referência que abre a entrega. */
export async function POST(req: NextRequest) {
  if (!consumeRateLimit(`acesso-recuperar:${clientIp(req)}`, 8, 10 * 60_000).allowed) {
    return NextResponse.json({ error: "Muitas tentativas. Espera uns minutos e tenta outra vez." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Escreve um número válido." }, { status: 400 });

  try {
    const result = await findAccessByPhone(parsed.data.phone);
    if (result.status === "invalid_phone") return NextResponse.json({ error: "Escreve um número válido." }, { status: 400 });
    if (result.status === "found") return NextResponse.json({ found: true, reference: result.reference });
    return NextResponse.json({ found: false });
  } catch (err) {
    logError("AccessRecovery", "Falha ao procurar a compra pelo número", err);
    return NextResponse.json({ error: "Não foi possível verificar agora. Tenta outra vez." }, { status: 500 });
  }
}
