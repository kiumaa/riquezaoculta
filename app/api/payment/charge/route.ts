import { NextRequest, NextResponse } from "next/server";
import { chargeBodySchema, createOrReuseModalCharge } from "@/lib/payment/charge-service";
import { consumeRateLimit } from "@/lib/rate-limit";
import { logError, logInfo } from "@/lib/logger";

// A PayKB (KB Agency) exige IP sul-africano: rota fixada à região cpt1 (Cape Town).
export const preferredRegion = "cpt1";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || undefined;

  const rate = consumeRateLimit(`payment-charge:${ip ?? "local"}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Demasiadas tentativas. Espera um minuto." }, { status: 429 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }

  const parsed = chargeBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  try {
    const result = await createOrReuseModalCharge(parsed.data, {
      ip,
      userAgent: req.headers.get("user-agent") ?? undefined
    });
    logInfo("PaymentCharge", "Cobrança modal pronta", { reference: result.reference, reused: result.reused });
    return NextResponse.json({ reference: result.reference, modalUrl: result.modalUrl });
  } catch (error) {
    logError("PaymentCharge", "Falha ao iniciar cobrança modal", error instanceof Error ? error.message : "erro");
    return NextResponse.json({ error: "Não foi possível iniciar o pagamento. Tenta outra vez." }, { status: 502 });
  }
}
