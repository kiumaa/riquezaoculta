import { NextRequest, NextResponse } from "next/server";
import { chargeBodySchema, createOrReuseModalCharge, createVipAddonCharge, vipAddonBodySchema } from "@/lib/payment/charge-service";
import { CHECKOUT_COOKIE, readOwnedRefs, signOwnedRefs } from "@/lib/payment/checkout-ownership";
import { PAY_FLOW_COOKIE, resolveRequestPaymentFlow } from "@/lib/payment/flow";
import { isAdmin } from "@/lib/admin-auth";
import { getPaymentFlowSettings } from "@/lib/storage";
import { isProd } from "@/lib/env";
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

  // Interruptor de recuo: no fluxo legado esta rota não cobra (o cookie de teste só vale para admin).
  const { paymentFlow } = await getPaymentFlowSettings();
  const flow = await resolveRequestPaymentFlow(paymentFlow, req.cookies.get(PAY_FLOW_COOKIE)?.value, isAdmin);
  if (flow !== "modal") {
    return NextResponse.json({ error: "Pagamento indisponível. Recarrega a página." }, { status: 403 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }

  // Grupo VIP comprado depois, no /acesso: corpo próprio (só a reference do checkout principal).
  if (json && typeof json === "object" && "vipFor" in json) return handleVipAddon(req, json, ip);

  const parsed = chargeBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  try {
    const ownedRefs = await readOwnedRefs(req.cookies.get(CHECKOUT_COOKIE)?.value);
    const result = await createOrReuseModalCharge(parsed.data, {
      ip,
      userAgent: req.headers.get("user-agent") ?? undefined,
      ownedRefs
    });
    if (result.paidReference !== undefined) {
      // Já pago neste browser: o cliente vai para /acesso em vez de abrir outro modal.
      logInfo("PaymentCharge", "Produto já pago por este browser — sem nova cobrança", { reference: result.paidReference });
      return NextResponse.json({ paidReference: result.paidReference });
    }
    logInfo("PaymentCharge", "Cobrança modal pronta", { reference: result.reference, reused: result.reused });
    const res = NextResponse.json({ reference: result.reference, modalUrl: result.modalUrl });
    try {
      res.cookies.set(CHECKOUT_COOKIE, await signOwnedRefs([...ownedRefs.filter(r => r !== result.reference), result.reference]), {
        httpOnly: true,
        sameSite: "lax",
        secure: isProd,
        path: "/",
        maxAge: 7200
      });
    } catch (error) {
      logError("PaymentCharge", "Falha ao assinar cookie de checkout (a cobrança segue)", error instanceof Error ? error.message : "erro");
    }
    return res;
  } catch (error) {
    logError("PaymentCharge", "Falha ao iniciar cobrança modal", error instanceof Error ? error.message : "erro");
    return NextResponse.json({ error: "Não foi possível iniciar o pagamento. Tenta outra vez." }, { status: 502 });
  }
}

async function handleVipAddon(req: NextRequest, json: unknown, ip: string | undefined) {
  const parsed = vipAddonBodySchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  try {
    const result = await createVipAddonCharge(parsed.data, { ip, userAgent: req.headers.get("user-agent") ?? undefined });
    if ("unavailable" in result) {
      const status = result.unavailable === "not_found" ? 404 : 409;
      return NextResponse.json({ error: "O Grupo VIP não está disponível para este acesso.", reason: result.unavailable }, { status });
    }
    logInfo("PaymentCharge", "Cobrança do grupo VIP pronta", { reference: result.reference, reused: result.reused });
    const res = NextResponse.json({ reference: result.reference, modalUrl: result.modalUrl });
    try {
      const ownedRefs = await readOwnedRefs(req.cookies.get(CHECKOUT_COOKIE)?.value);
      res.cookies.set(CHECKOUT_COOKIE, await signOwnedRefs([...ownedRefs.filter(r => r !== result.reference), result.reference]), {
        httpOnly: true,
        sameSite: "lax",
        secure: isProd,
        path: "/",
        maxAge: 7200
      });
    } catch (error) {
      logError("PaymentCharge", "Falha ao assinar cookie de checkout (a cobrança segue)", error instanceof Error ? error.message : "erro");
    }
    return res;
  } catch (error) {
    logError("PaymentCharge", "Falha ao iniciar cobrança do grupo VIP", error instanceof Error ? error.message : "erro");
    return NextResponse.json({ error: "Não foi possível iniciar o pagamento. Tenta outra vez." }, { status: 502 });
  }
}
