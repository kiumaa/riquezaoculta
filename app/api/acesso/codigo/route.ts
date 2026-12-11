import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requestAccessCode } from "@/lib/access-recovery";
import { clientIp } from "@/lib/client-ip";
import { logError } from "@/lib/logger";
import { consumeRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const schema = z.object({ phone: z.string().min(7).max(24) });
const TOO_MANY = "Muitos pedidos para este número. Espera um pouco e tenta outra vez.";

/** Passo 1: pede um código. A resposta é igual haja ou não compra com este número. */
export async function POST(req: NextRequest) {
  if (!consumeRateLimit(`acesso-codigo:${clientIp(req)}`, 10, 10 * 60_000).allowed) {
    return NextResponse.json({ error: TOO_MANY }, { status: 429 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Escreve um número válido." }, { status: 400 });

  try {
    const outcome = await requestAccessCode(parsed.data.phone);
    if (outcome === "invalid_phone") return NextResponse.json({ error: "Escreve um número válido." }, { status: 400 });
    if (outcome === "rate_limited") return NextResponse.json({ error: TOO_MANY }, { status: 429 });
    if (outcome === "unavailable") return NextResponse.json({ error: "De momento não é possível. Fala connosco no WhatsApp." }, { status: 503 });
    console.info("[acesso/codigo]", outcome);
    return NextResponse.json({ ok: true });
  } catch (err) {
    logError("AccessCode", "Falha ao pedir código de acesso", err);
    return NextResponse.json({ error: "Não foi possível enviar agora. Tenta outra vez." }, { status: 500 });
  }
}
