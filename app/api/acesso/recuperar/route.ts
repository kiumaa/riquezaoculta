import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { recoverAccess } from "@/lib/access-recovery";
import { logError } from "@/lib/logger";
import { consumeRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const schema = z.object({ phone: z.string().min(7).max(24) });

/**
 * "Já compraste? Recupera o teu acesso": reenvia o link para o número da compra.
 * A resposta é sempre a mesma (haja ou não compra), para não revelar quem comprou.
 */
export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!consumeRateLimit(`acesso-recuperar:${ip}`, 5, 10 * 60_000).allowed) {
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
    const outcome = await recoverAccess(parsed.data.phone);
    if (outcome === "invalid_phone") return NextResponse.json({ error: "Escreve um número válido." }, { status: 400 });
    console.info("[acesso/recuperar]", outcome);
  } catch (err) {
    logError("AccessRecovery", "Falha ao recuperar acesso", err);
  }
  return NextResponse.json({ ok: true });
}
