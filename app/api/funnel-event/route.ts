import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { consumeRateLimit } from "@/lib/rate-limit";
import { logError } from "@/lib/logger";
import { sendHumanCloseAlert } from "@/lib/recovery/alerts";
import { findCheckout, insertFunnelEvent } from "@/lib/storage";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    event: z.enum([
      "checkout_view",
      "modal_open",
      "modal_close_unpaid",
      "modal_loaded",
      "modal_slow",
      "rescue_retry_click",
      "hook_view",
      "vsl_play",
      "vsl_25",
      "vsl_50",
      "vsl_75",
      "vsl_complete",
      "vsl_cta_click",
      "quiz_start",
      "quiz_complete",
      "lead_submit",
      "result_view",
      "preview_view",
      "preview_open",
      "offer_view",
      "offer_click"
    ]),
    reference: z.string().min(1).max(64).optional(),
    visitorId: z.string().regex(/^[a-z0-9-]{8,64}$/).optional()
  })
  .strict();

export async function POST(req: NextRequest) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
  if (!consumeRateLimit(`funnel-event:${ip}`, 60, 60_000).allowed) {
    return NextResponse.json({ error: "Demasiados pedidos." }, { status: 429 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const { event, reference, visitorId } = parsed.data;

  try {
    const checkout = reference ? await findCheckout(reference) : null;
    await insertFunnelEvent({
      event,
      reference: checkout ? checkout.reference : undefined,
      phone: checkout?.phone,
      meta: visitorId ? { visitorId } : undefined
    });

    // O helper confirma interruptor, fluxo modal, `pending` e dedupe (1 alerta por checkout).
    if (event === "modal_close_unpaid" && checkout) {
      await sendHumanCloseAlert(checkout);
    }
  } catch (error) {
    logError("FunnelEvent", "Falha ao processar evento de funil", error instanceof Error ? error.message : "erro");
  }

  return new NextResponse(null, { status: 204 });
}
