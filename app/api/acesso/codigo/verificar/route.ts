import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyAccessCode } from "@/lib/access-recovery";
import { clientIp } from "@/lib/client-ip";
import { logError } from "@/lib/logger";
import { consumeRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const schema = z.object({ phone: z.string().min(7).max(24), code: z.string().min(4).max(12) });

/** Passo 2: código certo → referência da compra, que abre a entrega no /acesso. */
export async function POST(req: NextRequest) {
  if (!consumeRateLimit(`acesso-verificar:${clientIp(req)}`, 20, 10 * 60_000).allowed) {
    return NextResponse.json({ error: "Muitas tentativas. Espera uns minutos." }, { status: 429 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Escreve o código de 6 dígitos." }, { status: 400 });

  try {
    const r = await verifyAccessCode(parsed.data.phone, parsed.data.code);
    switch (r.status) {
      case "ok":
        return NextResponse.json({ ok: true, reference: r.reference });
      case "wrong":
        return NextResponse.json(
          { error: r.attemptsLeft > 0 ? `Código errado. Tens mais ${r.attemptsLeft} ${r.attemptsLeft === 1 ? "tentativa" : "tentativas"}.` : "Código errado. Pede um código novo." },
          { status: 400 }
        );
      case "locked":
        return NextResponse.json({ error: "Demasiadas tentativas com este código. Pede um código novo." }, { status: 400 });
      case "expired":
        return NextResponse.json({ error: "Este código expirou ou já foi usado. Pede um código novo." }, { status: 400 });
      case "unavailable":
        return NextResponse.json({ error: "De momento não é possível. Fala connosco no WhatsApp." }, { status: 503 });
      default:
        return NextResponse.json({ error: "Escreve o código de 6 dígitos." }, { status: 400 });
    }
  } catch (err) {
    logError("AccessCode", "Falha ao verificar código de acesso", err);
    return NextResponse.json({ error: "Não foi possível verificar agora. Tenta outra vez." }, { status: 500 });
  }
}
